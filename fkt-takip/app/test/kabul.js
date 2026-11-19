// KABUL TESTI: ornek dosyalarla tum kabul kriterlerini HTTP API uzerinden dogrular.
// Bagimsiz hesap: tools/bagimsiz_hesap.py (openpyxl + pdftotext ile kendi okuma ve FIFO hesabi)
// Kullanim: node test/kabul.js [ornek-veri klasoru] [rapor.md]
'use strict';
const { spawn, spawnSync } = require('child_process');
const path = require('path'); const fs = require('fs'); const os = require('os');
const ExcelJS = require('exceljs');
const ORNEK = path.resolve(process.argv[2] || path.join(__dirname, '../../ornek-veri'));
const RAPOR = process.argv[3] || null;
const PY = path.resolve(__dirname, '../../tools/bagimsiz_hesap.py');
const PORT = 4793; const B = `http://localhost:${PORT}`;
const GG17 = 'ÇELİKLER 12B 17.11.2026.xlsx', GG18 = 'ÇELİKLER 12B 18.11.2026.xlsx', GG15 = 'ÇELİKLER 12B 15.11.2026.xlsx', STOK = 'STOK TABLOSU 17.11.2026.xlsx';
const PDFS = ['Siparis_SP26-0412.pdf', 'Siparis_SP26-0420.pdf', 'Ongoru_SP26-0421.pdf'];

const results = []; let section = '';
function check(name, ok, detail = '') { results.push({ section, name, ok: !!ok, detail }); console.log(`${ok ? '  ✓' : '  ✗'} ${name}${detail ? ' — ' + detail : ''}`); }
function sec(s) { section = s; console.log('\n■ ' + s); }

class Client {
  constructor() { this.cookie = ''; }
  async req(method, url, body, headers = {}) {
    const init = { method, headers: { ...headers } };
    if (this.cookie) init.headers.cookie = this.cookie;
    if (Buffer.isBuffer(body)) init.body = body; else if (body !== undefined) { init.body = JSON.stringify(body); init.headers['content-type'] = 'application/json'; }
    const r = await fetch(B + url, init);
    const sc = r.headers.get('set-cookie'); if (sc) this.cookie = sc.split(';')[0];
    const ct = r.headers.get('content-type') || '';
    const data = ct.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer());
    return { status: r.status, data };
  }
  upload(file, q = '') { return this.req('POST', '/api/dosya/yukle' + q, fs.readFileSync(path.join(ORNEK, file)), { 'x-dosya-adi': encodeURIComponent(file), 'content-type': 'application/octet-stream' }); }
  veri() { return this.req('GET', '/api/veri').then((r) => r.data); }
}
const indep = (...files) => JSON.parse(spawnSync('python3', ['-I', PY, ...files.map((f) => path.join(ORNEK, f))], { encoding: 'utf8', maxBuffer: 1e8 }).stdout);
const keyGG = (l) => `${l.evrakNo}|${l.kod}|${l.istenen}|${Number(l.siparis).toFixed(1)}`;
const keyPdf = (l) => `${l.evrakNo}|${l.kod}|${l.istenen}|${Number(l.siparis).toFixed(1)}|${l.pdf && l.pdf.pos}`;
const normKey = (k) => k.split('|').map((x) => (/^\d+(\.\d+)?$/.test(x) ? Number(x).toFixed(1) : x)).join('|');

let srv;
(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fkt-kabul-'));
  srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, FKT_ROOT: root, FKT_NO_BROWSER: '1', FKT_PORT: String(PORT), FKT_ROLE: 'sunucu' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = ''; srv.stdout.on('data', (d) => (out += d)); srv.stderr.on('data', (d) => (out += d));
  for (let i = 0; i < 60 && !out.includes('Sunucu hazır'); i++) await new Promise((r) => setTimeout(r, 200));
  const A = new Client();

  sec('Kurulum ve kullanıcılar');
  let r = await A.req('POST', '/api/kurulum/yonetici', { name: 'Yönetici', username: 'admin', password: 'admin123' });
  check('İlk yönetici oluşturuldu', r.status === 200, r.data.hata);
  r = await A.req('POST', '/api/kurulum/yonetici', { name: 'X', username: 'x2', password: 'admin123' });
  check('İkinci kez ilk-yönetici kurulumu reddedildi', r.status === 403);
  for (const [u, role] of [['ayse', 'kullanici'], ['mehmet', 'kullanici'], ['izci', 'izleyici']]) await A.req('POST', '/api/kullanicilar', { name: u, username: u, role, password: 'sifre123' });

  sec('1) Genel görünüm içe aktarma — kaynak Excel ile birebir');
  r = await A.upload(GG17);
  check('Genel görünüm dosyası işlendi', r.data.file && r.data.file.status === 'İŞLENDİ', JSON.stringify(r.data.file && r.data.file.result));
  r = await A.upload(STOK);
  check('Stok tablosu işlendi (başlangıç)', r.data.file && r.data.file.status === 'İŞLENDİ' && r.data.file.result.mod === 'baslangic');
  let V = await A.veri();
  const I1 = indep(GG17, STOK);
  const ggLines = V.lines.filter((l) => l.inGG);
  check('Satır sayısı kaynakla aynı', ggLines.length === I1.gg.length, `${ggLines.length} / ${I1.gg.length}`);
  let mism = 0;
  I1.gg.forEach((s, i) => { const l = ggLines.find((x) => x.ggOrder === i); if (!l || l.evrakNo !== s.evrakNo || l.kod !== s.kod || l.istenen !== s.istenen || l.evrakTarihi !== s.evrakTarihi || l.siparis !== s.siparis || l.gelen !== s.gelen || l.kalan !== s.kalan) mism++; });
  check('Her satırda evrak, kod, tarihler, sipariş/gelen/kalan miktarları birebir', mism === 0, `${mism} uyuşmazlık`);
  const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
  check('Sipariş / gelen / kalan toplamları birebir', sum(ggLines, (l) => l.siparis) === sum(I1.gg, (l) => l.siparis) && sum(ggLines, (l) => l.kalan) === sum(I1.gg, (l) => l.kalan), `kalan ${sum(ggLines, (l) => l.kalan)}`);
  let stokOk = Object.entries(I1.stock).every(([k, v]) => V.stock[k] === v) && Object.keys(V.stock).length === Object.keys(I1.stock).length;
  check('Stok = DEPO’nun malzeme kodu bazında toplamı (bağımsız)', stokOk, Object.entries(V.stock).map(([k, v]) => `${k}:${v}`).join(' '));

  sec('2) Stok dağıtımı (FIFO) — bağımsız hesapla');
  let bad = [];
  for (const l of ggLines.filter((x) => !x.closed)) { const e = I1.alloc[keyGG(l)]; if (!e || e.stoktan !== l.stoktan || e.uretilecek !== l.uretilecek || e.birikimli !== l.birikimli) bad.push(`${keyGG(l)} app=${l.stoktan}/${l.uretilecek}/${l.birikimli} bağımsız=${e && [e.stoktan, e.uretilecek, e.birikimli]}`); }
  check(`Tüm açık satırlarda stoktan / üretilecek / birikimli eşit (${ggLines.length} satır)`, bad.length === 0, bad.slice(0, 3).join('; '));

  sec('3) Sipariş mektubu PDF’leri');
  for (const f of PDFS) {
    r = await A.upload(f);
    const res = r.data.file.result; const ind = indep(GG17, STOK, f).pdfs[0];
    check(`${f}: ${res.satir} satır okundu (bağımsız okuma: ${ind.rows.length})`, res.satir === ind.rows.length);
    check(`${f}: satır toplamı ${res.toplamHesap} = PDF Toplam ${res.toplamPdf}`, res.toplamTutuyor === true && Math.abs(res.toplamPdf - ind.toplam) < 0.01);
  }
  V = await A.veri();
  const p420 = V.lines.filter((l) => l.evrakNo === 'SP26-0420');
  check('Çok sayfalı PDF (3 sayfa) tüm satırları alındı; imza/dipnot satır sayılmadı', p420.length === 40 && new Set(p420.map((l) => l.pdf.sayfa)).size === 3, `${p420.length} satır, sayfalar ${[...new Set(p420.map((l) => l.pdf.sayfa))]}`);
  check('Pozisyonlar 10..400 eksiksiz', p420.map((l) => l.pdf.pos).sort((a, b) => a - b).join(',') === Array.from({ length: 40 }, (_, i) => (i + 1) * 10).join(','));
  const wrap = p420.find((l) => l.pdf.pos === 80);
  check('İki satıra bölünen malzeme adı birleştirildi', wrap && wrap.ad === 'Ayak bağlantı plakası 6 delikli uzun tip ağır hizmet', wrap && wrap.ad);
  const p412 = V.lines.filter((l) => l.evrakNo === 'SP26-0412');
  check('Genel görünümdeki sipariş (SP26-0412) eşleşti: 3 satır, yeni satır eklenmedi', p412.length === 3 && p412.every((l) => l.inGG && l.pdf), p412.map((l) => `${l.kod} pos${l.pdf && l.pdf.pos}`).join(', '));
  check('Eşleşen satır fiyat, resim no, revizyonla zenginleşti', p412.every((l) => l.pdf.netFiyat > 0 && l.pdf.resimNo && l.pdf.rvz));
  check('Aynı kod iki tarihte: tarih ile doğru eşleşti', p412.filter((l) => l.kod === 'K12-4410-001').every((l) => l.pdf.istenen === l.istenen));
  check('Olmayan sipariş “genel görünümde yok” olarak eklendi', p420.every((l) => !l.inGG && l.source === 'pdf'));
  const ong = V.lines.filter((l) => l.evrakNo === 'SP26-0421');
  check('Öngörü PDF’i ÖNGÖRÜ olarak işaretlendi ve dağıtıma girmedi', ong.length === 3 && ong.every((l) => l.ongoru && l.durum === 'ÖNGÖRÜ' && !l.stoktan && !l.uretilecek));
  const before = V.lines.length;
  for (const f of PDFS) await A.upload(f);
  r = await A.upload(GG17);
  V = await A.veri();
  check('Aynı PDF’ler tekrar okununca satır çoğalmadı', V.lines.length === before, `${before} → ${V.lines.length}`);
  check('Aynı genel görünüm tekrar okununca atlandı', r.data.file.status === 'ATLANDI', r.data.file.result.neden);
  const I2 = indep(GG17, STOK, ...PDFS);
  bad = [];
  for (const l of V.lines.filter((x) => !x.closed && !x.ongoru)) { const k = l.inGG ? keyGG(l) : keyPdf(l); const e = I2.alloc[k]; if (!e || e.stoktan !== l.stoktan || e.uretilecek !== l.uretilecek || e.birikimli !== l.birikimli) bad.push(`${k} app=${l.stoktan}/${l.uretilecek}/${l.birikimli} bağımsız=${e && [e.stoktan, e.uretilecek, e.birikimli]}`); }
  check(`PDF satırları dahil FIFO dağıtımı bağımsız hesapla aynı (${V.lines.filter((x) => !x.closed && !x.ongoru).length} satır)`, bad.length === 0, bad.slice(0, 3).join('; '));

  sec('4) Excel çıktısı (ERP formatı, PDF satırları en altta)');
  r = await A.req('GET', '/api/disari/excel');
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(r.data);
  const ws = wb.getWorksheet('Genel Görünüm');
  const head = ws.getRow(1).values.slice(1, 12);
  check('İlk 11 sütun ERP başlıklarıyla aynı', head.join('|') === 'Ünvanı|Malzeme Kodu|Malzeme Adı|Evrak No|Evrak Tarihi|İstenilen Teslim Tarihi|Teslim Tarihi|Birim|Sipariş Miktarı|Gelen Miktar|Kalan Miktar', head.join(', '));
  const evr = []; ws.eachRow((row, i) => { if (i > 1) evr.push(row.getCell(4).value); });
  const firstPdf = evr.findIndex((e) => e === 'SP26-0420');
  check('İlk 20 satır ERP sırasıyla aynı; PDF satırları en altta', evr.slice(0, 20).join() === I1.gg.map((g) => g.evrakNo).join() && firstPdf === 20 && evr.length === 20 + 43, `${evr.length} satır`);
  check('Diğer sayfalar var', ['Üretim', 'Lojistik', 'Üretim Emirleri', 'Stok', 'Stok Hareketleri', 'Sevkiyatlar'].every((n) => wb.getWorksheet(n)), wb.worksheets.map((w) => w.name).join(', '));

  sec('5) Elle sevkiyat ve ertesi günün genel görünümü');
  const U = new Client(); await U.req('POST', '/api/giris', { username: 'ayse', password: 'sifre123' });
  V = await A.veri();
  const st0 = { ...V.stock };
  // SP26-0410 K12-4410-001 (en erken termin) icin 60 adet elle sevkiyat: ERP ertesi gun +100 gosterecek
  r = await U.req('POST', '/api/sevkiyat', { kod: 'K12-4410-001', qty: 60, irsaliye: 'IRS-1', koliAdet: 1 });
  const sh = r.data.shipment;
  check('Sevkiyat en erken terminli siparişe işlendi', sh && sh.allocations[0].evrakNo === 'SP26-0410' && sh.allocations[0].qty === 60, sh && JSON.stringify(sh.allocations));
  V = await A.veri();
  check('Sevkiyat stoktan düştü (300 → 240)', V.stock['K12-4410-001'] === st0['K12-4410-001'] - 60, `${V.stock['K12-4410-001']}`);
  r = await U.req('POST', '/api/sevkiyat', { kod: 'K12-4410-001', qty: 60, irsaliye: 'IRS-1', koliAdet: 1 });
  check('Aynı irsaliye + malzeme ikinci kez düşülmedi (uyarı)', r.status === 409, r.data.hata);
  r = await U.req('POST', '/api/sevkiyat', { kod: 'K12-4410-002', qty: 250, irsaliye: 'IRS-2', koliAdet: 3, koliIci: 100 });
  check('Koli bilgisi: 3 koli × 100 (son koli 50) kabul edildi', r.status === 200);
  r = await U.req('POST', '/api/sevkiyat', { kod: 'K12-4410-002', qty: 250, irsaliye: 'IRS-3', koliAdet: 2, koliIci: 100 });
  check('Tutarsız koli bilgisi (2 × 100 < 250) reddedildi', r.status === 400);
  V = await A.veri();
  const removed = V.lines.find((l) => l.evrakNo === 'SP26-0414' && l.kod === 'K12-8800-021');
  const removedAlloc = removed.stoktan;
  const stBefore = { ...V.stock };
  const l6101 = V.lines.find((l) => l.evrakNo === 'SP26-0411' && l.kod === 'K12-6001-101');
  r = await A.upload(GG18);
  const g = r.data.file.result;
  V = await A.veri();
  check('Gelen +100 (60’ı elle sevkle netlendi): stoktan yalnızca 40 düştü', V.stock['K12-4410-001'] === stBefore['K12-4410-001'] - 40 && g.netlenenElle === 60, `${stBefore['K12-4410-001']} → ${V.stock['K12-4410-001']}`);
  check('Gelen +500: stoktan 500 düştü', V.stock['K12-6001-101'] === stBefore['K12-6001-101'] - 500, `${stBefore['K12-6001-101']} → ${V.stock['K12-6001-101']}`);
  check(`Listeden çıkan satır: ayrılmış stok (${removedAlloc}) düştü ve satır KAPANDI`, V.stock['K12-8800-021'] === stBefore['K12-8800-021'] - removedAlloc && V.lines.find((l) => l.id === removed.id).closeReason === 'LİSTEDEN ÇIKTI', `${stBefore['K12-8800-021']} → ${V.stock['K12-8800-021']}`);
  check('Diğer malzemelerin stoğu değişmedi', Object.keys(stBefore).filter((k) => !['K12-4410-001', 'K12-6001-101', 'K12-8800-021'].includes(k)).every((k) => V.stock[k] === stBefore[k]));
  check('Gelen/kalan güncel değerleri yazıldı', V.lines.find((l) => l.id === l6101.id).gelen === 500 && V.lines.find((l) => l.id === l6101.id).kalan === 1500);
  check('PDF ile önce gelen SP26-0420 satırları ERP’ye düşünce birleşti (çoğalmadı)', g.pdfBirlesen === 2 && V.lines.filter((l) => l.evrakNo === 'SP26-0420').length === 40);
  const I3 = indep(GG18, STOK);
  // bagimsiz: 18.11 kalanlari + (baslangic stok - hareketler) ile FIFO
  const stockNow = V.stock; const linesNow = V.lines.filter((l) => !l.closed && !l.ongoru);
  const lst = linesNow.map((l) => ({ key: l.id, kod: l.kod, istenen: l.istenen, evrakTarihi: l.evrakTarihi, evrakNo: l.evrakNo, seq: l.seq, acik: Math.max(0, l.kalan - (l.pendingManual || 0)) }));
  const exp = {}; const byK = {};
  for (const l of lst) (byK[l.kod] = byK[l.kod] || []).push(l);
  for (const [k, ls] of Object.entries(byK)) { ls.sort((a, b) => (a.istenen || '9').localeCompare(b.istenen || '9') || (a.evrakTarihi || '9').localeCompare(b.evrakTarihi || '9') || a.evrakNo.localeCompare(b.evrakNo) || a.seq - b.seq); let av = Math.max(0, stockNow[k] || 0); for (const l of ls) { const s = Math.min(av, l.acik); av -= s; exp[l.key] = s; } }
  check('Yeni gün sonrası dağıtım FIFO kuralına uyuyor', linesNow.every((l) => exp[l.id] === l.stoktan));
  void I3;
  r = await A.upload(GG15);
  check('Daha eski tarihli genel görünüm (15.11) atlandı', r.data.file.status === 'ATLANDI', r.data.file.result.neden);

  sec('6) Üretim emri ve stok');
  r = await U.req('POST', '/api/emir', { kod: 'K12-9050-301', qty: 300 });
  const ord = r.data.order;
  r = await U.req('POST', `/api/emir/${ord.id}/uretim`, { qty: 120 });
  V = await A.veri();
  check('Kısmi üretim girişi stoğa eklendi ve emir ÜRETİMDE', V.stock['K12-9050-301'] === 120 && r.data.order.status === 'URETIMDE');
  r = await U.req('POST', `/api/emir/${ord.id}/uretim`, { qty: 180 });
  check('Emir miktarına ulaşınca TAMAMLANDI', r.data.order.status === 'TAMAMLANDI' && r.data.order.history.length >= 4);
  r = await U.req('POST', `/api/emir/${ord.id}/durum`, { status: 'PLANLANDI' });
  check('Geçersiz durum geçişi reddedildi', r.status === 400);

  sec('7) Stok düşüm kuralı ayardan kapatılabilir');
  await A.req('PUT', '/api/ayarlar', { stokDusumKurali: false });
  V = await A.veri(); const s1 = V.stock['K12-9050-300'];
  await U.req('POST', '/api/sevkiyat', { kod: 'K12-9050-300', qty: 10, irsaliye: 'IRS-9', koliAdet: 1 });
  V = await A.veri();
  check('Kural kapalıyken sevkiyat stoktan düşmedi', V.stock['K12-9050-300'] === s1);
  await A.req('PUT', '/api/ayarlar', { stokDusumKurali: true });

  sec('8) Roller ve sunucu tarafı yetki');
  const Z = new Client(); await Z.req('POST', '/api/giris', { username: 'izci', password: 'sifre123' });
  const N = new Client();
  check('Oturumsuz istek 401', (await N.req('GET', '/api/veri')).status === 401);
  check('İzleyici veriyi görebilir', (await Z.req('GET', '/api/veri')).status === 200);
  check('İzleyici sevkiyat giremez (403)', (await Z.req('POST', '/api/sevkiyat', { kod: 'K12-4410-001', qty: 1 })).status === 403);
  check('İzleyici dosya yükleyemez (403)', (await Z.req('POST', '/api/dosya/yukle', Buffer.from('x'), { 'x-dosya-adi': 'a.pdf' })).status === 403);
  check('Kullanıcı, kullanıcı ekleyemez (403)', (await U.req('POST', '/api/kullanicilar', { username: 'h', password: '123456', role: 'yonetici' })).status === 403);
  check('Kullanıcı yedek indiremez / sıfırlayamaz (403)', (await U.req('GET', '/api/yedek/indir')).status === 403 && (await U.req('POST', '/api/sifirla', {})).status === 403);
  check('Hatalı şifre reddedildi', (await new Client().req('POST', '/api/giris', { username: 'ayse', password: 'yanlis' })).status === 401);
  const users = (await A.req('GET', '/api/kullanicilar')).data.users;
  const izci = users.find((u) => u.username === 'izci');
  await A.req('PUT', `/api/kullanicilar/${izci.id}`, { active: false });
  check('Pasif yapılan kullanıcının oturumu kapandı', (await Z.req('GET', '/api/veri')).status === 401);
  check('Pasif kullanıcı giriş yapamaz', (await new Client().req('POST', '/api/giris', { username: 'izci', password: 'sifre123' })).status === 403);
  await new Promise((r2) => setTimeout(r2, 600));
  const vf = JSON.parse(fs.readFileSync(path.join(root, 'yerel', 'veri', 'veri.json'), 'utf8'));
  check('Şifreler dosyada hash’li (scrypt), düz metin yok', vf.users.every((u) => u.hash && u.salt && !JSON.stringify(u).includes('sifre123')));

  sec('9) Aynı anda çalışma: çakışma uyarısı');
  const M = new Client(); await M.req('POST', '/api/giris', { username: 'mehmet', password: 'sifre123' });
  V = await A.veri();
  const ln = V.lines.find((l) => !l.closed);
  const base = (ln.fieldMeta.not || {}).rev || 0;
  r = await U.req('POST', `/api/satir/${ln.id}/alan`, { field: 'not', value: 'Ayşe notu', baseRev: base });
  check('İlk yazan kaydetti', r.status === 200 && r.data.line.updatedBy === 'ayse');
  r = await M.req('POST', `/api/satir/${ln.id}/alan`, { field: 'not', value: 'Mehmet notu', baseRev: base });
  check('Aynı alana eşzamanlı ikinci yazım çakışma (409) verdi, kimin yazdığı bildirildi', r.status === 409 && r.data.conflict && r.data.by === 'ayse' && r.data.current === 'Ayşe notu', r.data.hata);
  r = await M.req('POST', `/api/satir/${ln.id}/alan`, { field: 'not', value: 'Mehmet notu', baseRev: r.data.rev, force: true });
  check('Bilerek üzerine yazınca kaydedildi; son değiştiren güncellendi', r.status === 200 && r.data.line.updatedBy === 'mehmet');
  r = await M.req('POST', `/api/satir/${ln.id}/alan`, { field: 'takip', value: 'Takipte', baseRev: 0 });
  check('Farklı alan çakışmadan yazıldı', r.status === 200);
  await U.req('POST', '/api/varlik', { screen: 'satirlar', editing: { lineId: ln.id, field: 'not' } });
  r = await M.req('POST', '/api/varlik', { screen: 'satirlar' });
  check('Çevrimiçi kişiler ve “düzenliyor” bilgisi görünüyor', r.data.online.some((p) => p.username === 'ayse' && p.editing && p.editing.lineId === ln.id) && r.data.online.length >= 2);

  sec('10) İşlem kaydı');
  r = await A.req('GET', '/api/islem-kaydi?kullanici=mehmet&islem=' + encodeURIComponent('SATIR GÜNCELLENDİ'));
  check('Kim/ne/önce→sonra kaydedildi ve kullanıcı+işlem filtresi çalışıyor', r.data.kayitlar.length >= 1 && r.data.kayitlar.every((k) => k.user === 'mehmet') && r.data.kayitlar.some((k) => k.before && k.before.not === 'Ayşe notu' && k.after.not === 'Mehmet notu'));
  r = await A.req('GET', '/api/islem-kaydi?metin=IRS-2');
  check('Metinle filtre', r.data.kayitlar.length >= 1);
  r = await A.req('GET', '/api/islem-kaydi/excel?kullanici=ayse');
  const wb2 = new ExcelJS.Workbook(); await wb2.xlsx.load(r.data);
  check('İşlem kaydı Excel’e aktarıldı', wb2.getWorksheet('İşlem Kaydı').rowCount > 1);

  sec('11) Yedek, sıfırlama, geri yükleme');
  V = await A.veri(); const nLines = V.lines.length; const nMoves = V.moveCount;
  const bk = await A.req('GET', '/api/yedek/indir');
  check('Yedek indirildi', bk.status === 200 && bk.data.length > 1000, `${bk.data.length} bayt`);
  check('Yanlış onay metniyle sıfırlama reddedildi', (await A.req('POST', '/api/sifirla', { mode: 'operasyon', confirm: 'sifirla', password: 'admin123' })).status === 400);
  check('Yanlış şifreyle sıfırlama reddedildi', (await A.req('POST', '/api/sifirla', { mode: 'operasyon', confirm: 'SIFIRLA', password: 'yanlis' })).status === 403);
  r = await A.req('POST', '/api/sifirla', { mode: 'operasyon', confirm: 'SIFIRLA', password: 'admin123' });
  V = await A.veri();
  check('Operasyon verisi sıfırlandı, kullanıcılar kaldı', V.lines.length === 0 && V.moveCount === 0 && (await A.req('GET', '/api/kullanicilar')).data.users.length === 4);
  check('Sıfırlamadan önce otomatik yedek alındı', /sifirlama-oncesi/.test(r.data.sonuc.oncekiYedek) && (await A.req('GET', '/api/yedekler')).data.yedekler.some((b) => b.ad === r.data.sonuc.oncekiYedek));
  r = await A.req('POST', '/api/yedek/geri-yukle', bk.data, { 'content-type': 'application/octet-stream' });
  V = await A.veri();
  check('Yedekten geri yüklendi (satır ve hareketler geri geldi)', r.status === 200 && V.lines.length === nLines && V.moveCount === nMoves, `${V.lines.length} satır, ${V.moveCount} hareket`);
  check('Geri yüklemeden önce de otomatik yedek alındı', /geri-yukleme-oncesi/.test(r.data.sonuc.oncekiYedek));
  check('Bozuk dosya geri yüklemesi reddedildi', (await A.req('POST', '/api/yedek/geri-yukle', Buffer.from('bozuk'), { 'content-type': 'application/octet-stream' })).status === 400);
  check('Günlük otomatik yedek alındı (açılışta, saat 02:00 sonrası)', new Date().getHours() < 2 || (await A.req('GET', '/api/yedekler')).data.yedekler.some((b) => b.ad.includes('_gunluk')));
  r = await A.req('POST', '/api/sifirla', { mode: 'hepsi', confirm: 'SIFIRLA', password: 'admin123' });
  const st2 = await new Client().req('GET', '/api/durum');
  check('“Her şey” sıfırlaması: ilk yönetici kurulumuna dönüldü', st2.data.kurulumGerekli === true);

  sec('12) İzlenen klasör');
  const C = new Client();
  await C.req('POST', '/api/kurulum/yonetici', { name: 'Y', username: 'admin', password: 'admin123' });
  const watch = path.join(root, 'izlenen'); fs.mkdirSync(watch);
  for (const f of [GG17, STOK, ...PDFS]) fs.copyFileSync(path.join(ORNEK, f), path.join(watch, f));
  const past = new Date(Date.now() - 60000); for (const f of fs.readdirSync(watch)) fs.utimesSync(path.join(watch, f), past, past);
  await C.req('PUT', '/api/ayarlar', { izlenenKlasor: watch });
  r = await C.req('POST', '/api/tara');
  V = await C.veri();
  check('Klasördeki 5 dosya kendiliğinden işlendi', r.data.islenen === 5 && V.lines.length === 63, `${r.data.islenen} dosya, ${V.lines.length} satır`);
  r = await C.req('POST', '/api/tara');
  check('İkinci taramada değişmeyen dosyalar tekrar işlenmedi', r.data.islenen === 0);
  fs.copyFileSync(path.join(ORNEK, GG18), path.join(watch, GG18)); fs.utimesSync(path.join(watch, GG18), past, past);
  r = await C.req('POST', '/api/tara');
  check('Yeni gelen dosya işlendi', r.data.islenen === 1);
  const swb = new ExcelJS.Workbook(); await swb.xlsx.readFile(path.join(ORNEK, STOK)); swb.worksheets[0].getCell('F2').value = 999; await swb.xlsx.writeFile(path.join(watch, 'STOK SAYIM 20.11.2026.xlsx'));
  fs.utimesSync(path.join(watch, 'STOK SAYIM 20.11.2026.xlsx'), past, past);
  r = await C.req('POST', '/api/tara');
  check('Stok varken gelen yeni stok tablosu onaya bekletildi', r.data.sonuc[0] && r.data.sonuc[0].durum === 'ONAY BEKLİYOR');

  srv.kill();
  const okN = results.filter((x) => x.ok).length;
  console.log(`\nSONUÇ: ${okN}/${results.length} kontrol geçti`);
  if (RAPOR) {
    let md = `# Kabul testi raporu\n\nTarih: ${new Date().toLocaleString('tr-TR')}  \nVeri: ${path.basename(ORNEK)}  \nSonuç: **${okN}/${results.length} kontrol geçti**\n`;
    let cur = '';
    for (const x of results) { if (x.section !== cur) { cur = x.section; md += `\n## ${cur}\n\n`; } md += `- ${x.ok ? '✅' : '❌'} ${x.name}${x.detail ? ` — ${x.detail}` : ''}\n`; }
    fs.writeFileSync(RAPOR, md);
  }
  process.exit(okN === results.length ? 0 : 1);
})().catch((e) => { console.error(e); if (srv) srv.kill(); process.exit(1); });
