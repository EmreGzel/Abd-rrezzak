'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const QRCode = require('qrcode');
const { Auth, ROLES, publicUser } = require('./auth');
const ops = require('./ops');
const { compute } = require('./engine');
const { FileProcessor } = require('./files');
const { Backup } = require('./backup');
const { buildWorkbook, auditWorkbook } = require('./export');
const { lanIPs, APP_ID } = require('./discovery');
const { OpError } = ops;

const PUBLIC = path.join(__dirname, '..', 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json' };
const VERSION = require('../package.json').version;

function createApp(ctx) {
  const { store, local, instance, log } = ctx;
  const auth = new Auth(store);
  const files = new FileProcessor(store);
  const backup = new Backup(store);
  const presence = new Map(); // token -> { user, screen, editing, lastSeen }
  const clients = new Set();   // SSE
  ctx.auth = auth; ctx.files = files; ctx.backup = backup;

  // ------------------------------------------------------------ SSE yayin
  function broadcast(event, data) {
    const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const c of clients) { try { c.res.write(msg); } catch { /* kopuk */ } }
  }
  let pendingRev = null;
  store.listeners.add((kind, rev) => { if (pendingRev) return; pendingRev = setTimeout(() => { pendingRev = null; broadcast('degisti', { rev: store.rev, kind }); }, 120); });
  function onlineList() {
    const now = Date.now(); const out = {};
    for (const [t, p] of presence) {
      if (now - p.lastSeen > 45000) { presence.delete(t); continue; }
      const k = p.user.id;
      if (!out[k] || out[k].lastSeen < p.lastSeen) out[k] = { userId: p.user.id, username: p.user.username, name: p.user.name, role: p.user.role, screen: p.screen, editing: p.editing, lastSeen: p.lastSeen, cihaz: p.cihaz };
    }
    return Object.values(out);
  }
  setInterval(() => broadcast('kisiler', onlineList()), 15000).unref();

  // ------------------------------------------------------------ yardimcilar
  const send = (res, status, obj, headers = {}) => {
    const body = JSON.stringify(obj);
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
    res.end(body);
  };
  const readBody = (req, limit = 30 * 1024 * 1024) => new Promise((resolve, reject) => {
    const chunks = []; let n = 0;
    req.on('data', (c) => { n += c.length; if (n > limit) { reject(new OpError('Dosya çok büyük', 413)); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
  const json = async (req) => { const b = await readBody(req, 2 * 1024 * 1024); if (!b.length) return {}; try { return JSON.parse(b.toString('utf8')); } catch { throw new OpError('Geçersiz istek gövdesi'); } };
  const cookies = (req) => Object.fromEntries((req.headers.cookie || '').split(';').map((c) => c.trim().split('=')).filter((a) => a[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))]));
  const tokenOf = (req) => cookies(req).fkt_oturum || (req.headers.authorization || '').replace(/^Bearer\s+/i, '') || null;
  const ipOf = (req) => (req.socket.remoteAddress || '').replace(/^::ffff:/, '');

  function snapshot(user) {
    const st = store.state;
    const C = compute(st);
    const lines = st.lines.map((l) => ({
      id: l.id, seq: l.seq, unvan: l.unvan, kod: l.kod, ad: l.ad, evrakNo: l.evrakNo, evrakTarihi: l.evrakTarihi, istenen: l.istenen, teslim: l.teslim,
      birim: l.birim, siparis: l.siparis, gelen: l.gelen, kalan: l.kalan, inGG: l.inGG, source: l.source, closed: l.closed, closeReason: l.closeReason,
      ongoru: l.ongoru, pdf: l.pdf, pendingManual: l.pendingManual, shippedManual: l.shippedManual, takip: l.takip, not: l.not, fieldMeta: l.fieldMeta,
      version: l.version, updatedBy: l.updatedBy, updatedByName: l.updatedByName, updatedAt: l.updatedAt, ggOrder: l.ggOrder, removedFromGG: l.removedFromGG, ...C.D[l.id],
    }));
    const s = st.settings;
    return {
      rev: store.rev, today: C.today, user: publicUser(user), lines, materials: C.materials, summary: C.summary, weekly: C.weekly, stock: C.stock,
      prodOrders: st.prodOrders, shipments: st.shipments, moves: st.moves.slice(-3000), moveCount: st.moves.length, files: st.files.slice(-500).reverse(),
      gg: st.gg, settings: { ...s }, online: onlineList(), scan: { last: files.lastScan, result: files.lastScanResult },
      local: user.role === 'yonetici' ? { ...local.data, veriKlasoruAktif: store.dataDir } : undefined,
    };
  }

  // ------------------------------------------------------------ rotalar
  const routes = [];
  const R = (method, pattern, role, handler) => {
    const keys = []; const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
    routes.push({ method, re, keys, role, handler });
  };

  // Herkese acik
  R('GET', '/api/ping', null, () => ({ app: APP_ID, instance, version: VERSION, at: new Date().toISOString() }));
  R('GET', '/api/durum', null, (req) => ({ app: APP_ID, version: VERSION, kurulumGerekli: auth.needsSetup(), kullanici: publicUser(auth.fromToken(tokenOf(req))) || null, firma: store.state.settings.firmaAdi }));
  R('POST', '/api/kurulum/yonetici', null, async (req, res) => {
    if (!auth.needsSetup()) throw new OpError('Kurulum zaten yapılmış', 403);
    const b = await json(req);
    auth.createUser(null, { ...b, role: 'yonetici' });
    const r = auth.login(b.username, b.password, ipOf(req), req.headers['user-agent']);
    res.setHeader('Set-Cookie', `fkt_oturum=${r.token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=604800`);
    return { user: r.user };
  });
  R('POST', '/api/giris', null, async (req, res) => {
    const b = await json(req);
    const r = auth.login(b.username, b.password, ipOf(req), req.headers['user-agent']);
    res.setHeader('Set-Cookie', `fkt_oturum=${r.token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=604800`);
    return { user: r.user, token: b.tokenIste ? r.token : undefined };
  });

  // Izleyici (okuma)
  R('POST', '/api/cikis', 'izleyici', (req, res, u) => { auth.logout(tokenOf(req), u); presence.delete(tokenOf(req)); res.setHeader('Set-Cookie', 'fkt_oturum=; Path=/; Max-Age=0'); return { ok: true }; });
  R('GET', '/api/ben', 'izleyici', (req, res, u) => ({ user: publicUser(u) }));
  R('POST', '/api/sifre', 'izleyici', async (req, res, u) => { const b = await json(req); auth.changeOwnPassword(u, b.eski, b.yeni); return { ok: true }; });
  R('GET', '/api/veri', 'izleyici', (req, res, u) => snapshot(u));
  R('POST', '/api/varlik', 'izleyici', async (req, res, u) => {
    const b = await json(req); const t = tokenOf(req);
    const prev = presence.get(t);
    const p = { user: u, screen: String(b.screen || ''), editing: b.editing || null, lastSeen: Date.now(), cihaz: /Mobi|Android|iPhone/i.test(req.headers['user-agent'] || '') ? 'telefon' : 'bilgisayar' };
    presence.set(t, p);
    if (!prev || prev.screen !== p.screen || JSON.stringify(prev.editing) !== JSON.stringify(p.editing)) broadcast('kisiler', onlineList());
    return { online: onlineList() };
  });
  R('GET', '/api/disari/excel', 'izleyici', async (req, res, u) => {
    const wb = await buildWorkbook(store.state);
    const buf = await wb.xlsx.writeBuffer();
    store.log(u, 'EXCEL ÇIKTISI', '', null, null);
    const name = `FKT_Siparis_Takip_${new Date().toISOString().slice(0, 10)}.xlsx`;
    res.writeHead(200, { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="${name}"` });
    res.end(Buffer.from(buf));
    return undefined;
  });
  const auditFilter = (q) => {
    let rows = store.audit;
    if (q.get('kullanici')) rows = rows.filter((r) => r.user === q.get('kullanici'));
    if (q.get('islem')) rows = rows.filter((r) => r.action === q.get('islem'));
    if (q.get('bas')) rows = rows.filter((r) => r.at.slice(0, 10) >= q.get('bas'));
    if (q.get('bit')) rows = rows.filter((r) => r.at.slice(0, 10) <= q.get('bit'));
    if (q.get('metin')) { const m = q.get('metin').toLocaleLowerCase('tr-TR'); rows = rows.filter((r) => JSON.stringify(r).toLocaleLowerCase('tr-TR').includes(m)); }
    return rows;
  };
  R('GET', '/api/islem-kaydi', 'izleyici', (req, res, u, q) => {
    const rows = auditFilter(q);
    return { toplam: rows.length, kayitlar: rows.slice(-1000).reverse(), islemler: [...new Set(store.audit.map((r) => r.action))].sort(), kullanicilar: [...new Set(store.audit.map((r) => r.user))].sort() };
  });
  R('GET', '/api/islem-kaydi/excel', 'izleyici', async (req, res, u, q) => {
    const wb = await auditWorkbook(auditFilter(q).slice().reverse());
    const buf = await wb.xlsx.writeBuffer();
    res.writeHead(200, { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="Islem_Kaydi_${new Date().toISOString().slice(0, 10)}.xlsx"` });
    res.end(Buffer.from(buf));
  });
  R('GET', '/api/baglanti', 'izleyici', async (req) => {
    const port = ctx.port;
    const urls = lanIPs().map((ip) => `http://${ip}:${port}`);
    const main = urls[0] || `http://localhost:${port}`;
    const qr = await QRCode.toString(main, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });
    return { urls, main, qr, rol: 'sunucu', veriKlasoru: store.dataDir };
  });

  // Kullanici (islem yapar)
  R('POST', '/api/satir/:id/alan', 'kullanici', async (req, res, u, q, p) => { const b = await json(req); return { line: ops.updateLineField(store, u, p.id, b.field, b.value, b.baseRev, b.force) }; });
  R('POST', '/api/satir/:id/kapat', 'kullanici', async (req, res, u, q, p) => { const b = await json(req); ops.setLineClosed(store, u, p.id, !!b.closed, b.reason); return { ok: true }; });
  R('POST', '/api/stok/hareket', 'kullanici', async (req, res, u) => ({ move: ops.manualStock(store, u, await json(req)) }));
  R('POST', '/api/sevkiyat', 'kullanici', async (req, res, u) => ({ shipment: ops.createShipment(store, u, await json(req)) }));
  R('POST', '/api/sevkiyat/:id/iptal', 'kullanici', (req, res, u, q, p) => ({ shipment: ops.cancelShipment(store, u, p.id) }));
  R('POST', '/api/sevkiyat/:id/basim', 'izleyici', (req, res, u, q, p) => { const s = store.state.shipments.find((x) => x.id === p.id); if (!s) throw new OpError('Bulunamadı', 404); s.basim = (s.basim || 0) + 1; store.log(u, 'ETİKET BASILDI', s.no, null, null, `${s.basim}. basım`); store.changed('veri'); return { ok: true }; });
  R('POST', '/api/emir', 'kullanici', async (req, res, u) => ({ order: ops.createProdOrder(store, u, await json(req)) }));
  R('POST', '/api/emir/:id/durum', 'kullanici', async (req, res, u, q, p) => { const b = await json(req); return { order: ops.setProdStatus(store, u, p.id, b.status, b.note) }; });
  R('POST', '/api/emir/:id/uretim', 'kullanici', async (req, res, u, q, p) => { const b = await json(req); return { order: ops.addProduction(store, u, p.id, b.qty, b.note) }; });
  R('POST', '/api/dosya/yukle', 'kullanici', async (req, res, u, q) => {
    const buf = await readBody(req);
    const name = decodeURIComponent(req.headers['x-dosya-adi'] || 'dosya');
    if (!/\.(xlsx|xlsm|pdf)$/i.test(name)) throw new OpError('Yalnızca .xlsx ve .pdf dosyaları');
    return { file: await files.process(buf, name, u, { type: q.get('tur') || 'auto', mode: q.get('mod') || undefined, force: q.get('zorla') === '1' }) };
  });
  R('POST', '/api/dosya/:id/isle', 'kullanici', async (req, res, u, q, p) => { const b = await json(req); return { file: await files.reprocess(p.id, u, b.mod) }; });
  R('POST', '/api/tara', 'kullanici', async (req, res, u) => files.scan(store.state.settings.izlenenKlasor, u));

  // Yonetici
  R('GET', '/api/kullanicilar', 'yonetici', () => {
    const sess = store.state.sessions; const on = onlineList();
    return { users: store.state.users.map((x) => ({ ...publicUser(x), oturum: Object.values(sess).filter((s) => s.userId === x.id).length, cevrimici: on.some((o) => o.userId === x.id) })), roller: ROLES };
  });
  R('POST', '/api/kullanicilar', 'yonetici', async (req, res, u) => ({ user: auth.createUser(u, await json(req)) }));
  R('PUT', '/api/kullanicilar/:id', 'yonetici', async (req, res, u, q, p) => ({ user: auth.updateUser(u, p.id, await json(req)) }));
  R('DELETE', '/api/kullanicilar/:id', 'yonetici', (req, res, u, q, p) => { auth.deleteUser(u, p.id); return { ok: true }; });
  R('POST', '/api/kullanicilar/:id/sifre', 'yonetici', async (req, res, u, q, p) => { const b = await json(req); auth.resetPassword(u, p.id, b.password); return { ok: true }; });
  R('POST', '/api/kullanicilar/:id/oturum-kapat', 'yonetici', (req, res, u, q, p) => {
    const n = auth.killSessions(p.id);
    for (const [t, pr] of presence) if (pr.user.id === p.id) presence.delete(t);
    const t = store.state.users.find((x) => x.id === p.id);
    store.log(u, 'OTURUM KAPATILDI', t ? t.username : p.id, null, null, `${n} oturum`); store.changed('oturum');
    broadcast('oturum-kapandi', { userId: p.id });
    return { kapatilan: n };
  });
  R('PUT', '/api/ayarlar', 'yonetici', async (req, res, u) => {
    const b = await json(req); const s = store.state.settings;
    const allowed = ['stokDusumKurali', 'izlenenKlasor', 'taramaDakika', 'gonderenAd', 'gonderenAdres', 'aliciAd', 'aliciAdres', 'firmaAdi', 'gunlukYedekSaat', 'yedekSakla', 'kurulumTamam'];
    const before = {}; const after = {};
    for (const k of allowed) if (b[k] !== undefined && b[k] !== s[k]) { before[k] = s[k]; s[k] = k === 'stokDusumKurali' || k === 'kurulumTamam' ? !!b[k] : k === 'taramaDakika' || k === 'yedekSakla' ? Math.max(1, +b[k] || 1) : String(b[k]).trim(); after[k] = s[k]; }
    if (b.izlenenKlasor !== undefined && s.izlenenKlasor && !fs.existsSync(s.izlenenKlasor)) throw new OpError(`Klasör bulunamadı: ${s.izlenenKlasor}`);
    if (Object.keys(after).length) { store.log(u, 'AYARLAR DEĞİŞTİ', '', before, after); store.changed('ayar'); ctx.restartWatcher && ctx.restartWatcher(); }
    return { settings: s };
  });
  R('PUT', '/api/yerel-ayarlar', 'yonetici', async (req, res, u) => {
    const b = await json(req); const before = { ...local.data };
    if (b.rol && ['otomatik', 'sunucu', 'istemci'].includes(b.rol)) local.data.rol = b.rol;
    if (b.sabitSunucu !== undefined) local.data.sabitSunucu = String(b.sabitSunucu).trim();
    if (b.port) local.data.port = Math.max(1024, Math.min(65535, +b.port || 4780));
    let tasindi = null;
    if (b.veriKlasoru && path.resolve(b.veriKlasoru) !== path.resolve(store.dataDir)) tasindi = ctx.switchDataDir(path.resolve(b.veriKlasoru), u);
    local.save();
    store.log(u, 'YEREL AYARLAR DEĞİŞTİ', '', { rol: before.rol, sabitSunucu: before.sabitSunucu, port: before.port, veriKlasoru: before.veriKlasoru }, { rol: local.data.rol, sabitSunucu: local.data.sabitSunucu, port: local.data.port, veriKlasoru: local.data.veriKlasoru });
    return { local: { ...local.data, veriKlasoruAktif: store.dataDir }, tasindi, yenidenBaslat: before.port !== local.data.port || before.rol !== local.data.rol };
  });
  R('GET', '/api/yedekler', 'yonetici', () => ({ yedekler: backup.list(), klasor: backup.dir }));
  R('POST', '/api/yedek/al', 'yonetici', (req, res, u) => ({ dosya: path.basename(backup.create('elle', u)) }));
  R('GET', '/api/yedek/indir', 'yonetici', (req, res, u) => {
    const buf = backup.buffer();
    store.log(u, 'YEDEK İNDİRİLDİ', '', null, null);
    res.writeHead(200, { 'Content-Type': 'application/gzip', 'Content-Disposition': `attachment; filename="FKT_Yedek_${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json.gz"` });
    res.end(buf);
  });
  R('POST', '/api/yedek/geri-yukle', 'yonetici', async (req, res, u) => ({ sonuc: backup.restore(await readBody(req, 200 * 1024 * 1024), u) }));
  R('POST', '/api/yedek/:ad/geri-yukle', 'yonetici', (req, res, u, q, p) => {
    const f = path.join(backup.dir, path.basename(decodeURIComponent(p.ad)));
    if (!fs.existsSync(f)) throw new OpError('Yedek bulunamadı', 404);
    return { sonuc: backup.restore(fs.readFileSync(f), u) };
  });
  R('POST', '/api/sifirla', 'yonetici', async (req, res, u) => {
    const r = backup.reset(u, await json(req));
    if (r.mod === 'hepsi') { presence.clear(); broadcast('oturum-kapandi', { all: true }); }
    return { sonuc: r };
  });

  // ------------------------------------------------------------ istek isleyici
  async function handle(req, res) {
    const url = new URL(req.url, 'http://x');
    const pth = decodeURIComponent(url.pathname);
    if (pth === '/api/olaylar') {
      const u = auth.fromToken(tokenOf(req));
      if (!u) { res.writeHead(401); return res.end(); }
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
      res.write(`event: merhaba\ndata: ${JSON.stringify({ rev: store.rev })}\n\n`);
      const c = { res, user: u }; clients.add(c);
      const ka = setInterval(() => { try { res.write(': canli\n\n'); } catch { /* */ } }, 25000);
      req.on('close', () => { clearInterval(ka); clients.delete(c); });
      return;
    }
    if (pth.startsWith('/api/')) {
      const rt = routes.find((r) => r.method === req.method && r.re.test(pth));
      if (!rt) return send(res, 404, { hata: 'Bulunamadı' });
      const m = pth.match(rt.re); const params = {}; rt.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
      let user = null;
      if (rt.role) {
        user = auth.fromToken(tokenOf(req));
        if (!user) return send(res, 401, { hata: 'Oturum açmanız gerekiyor' });
        if (!Auth.can(user, rt.role)) {
          store.log(user, 'YETKİSİZ DENEME', `${req.method} ${pth}`, null, null);
          return send(res, 403, { hata: `Bu işlem için yetkiniz yok (${ROLES[rt.role]} gerekli)` });
        }
      }
      try {
        const out = await rt.handler(req, res, user, url.searchParams, params);
        if (out !== undefined && !res.headersSent) send(res, 200, out);
        else if (!res.writableEnded && !res.headersSent) send(res, 200, { ok: true });
      } catch (e) {
        if (e instanceof OpError) return send(res, e.status, { hata: e.message, ...(e.extra || {}) });
        log && log('HATA ' + req.method + ' ' + pth + ': ' + (e.stack || e.message));
        send(res, 500, { hata: 'Sunucu hatası: ' + e.message });
      }
      return;
    }
    // statik
    let f = path.normalize(path.join(PUBLIC, pth === '/' ? 'index.html' : pth));
    if (!f.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(PUBLIC, 'index.html');
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    fs.createReadStream(f).pipe(res);
  }

  const server = http.createServer((req, res) => { handle(req, res).catch((e) => { log && log('HATA ' + e.stack); try { send(res, 500, { hata: e.message }); } catch { /* */ } }); });
  return { server, auth, files, backup, broadcast };
}

module.exports = { createApp };
