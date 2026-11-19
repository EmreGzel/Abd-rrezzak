/* FKT Siparis Takip - arayuz (harici kutuphane yok, internetsiz calisir) */
'use strict';
const S = { data: null, user: null, status: null, route: '', tables: {}, deferred: false, es: null, conflictOpen: false };
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
const h = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 3 });
const n = (v) => (v == null || v === '' ? '' : nf.format(v));
const money = (v) => (v == null || v === '' ? '' : new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v));
const d = (iso) => (iso ? iso.slice(0, 10).split('-').reverse().join('.') : '');
const dt = (iso) => (iso ? new Date(iso).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' }) : '');
const can = (r) => S.user && ({ izleyici: 1, kullanici: 2, yonetici: 3 }[S.user.role] >= { izleyici: 1, kullanici: 2, yonetici: 3 }[r]);
const initials = (name) => String(name || '?').split(/\s+/).map((x) => x[0]).join('').slice(0, 2).toUpperCase();

// ------------------------------------------------------------------ API
async function api(method, url, body, opts = {}) {
  const init = { method, headers: {}, credentials: 'same-origin' };
  if (body instanceof Blob || body instanceof ArrayBuffer) { init.body = body; Object.assign(init.headers, opts.headers || {}); }
  else if (body !== undefined) { init.body = JSON.stringify(body); init.headers['Content-Type'] = 'application/json'; }
  const r = await fetch(url, init);
  let j = null;
  try { j = await r.json(); } catch { j = {}; }
  if (r.status === 401 && !opts.noAuthRedirect) { S.user = null; render(); throw Object.assign(new Error(j.hata || 'Oturum kapandı'), { status: 401 }); }
  if (!r.ok) throw Object.assign(new Error(j.hata || 'Hata ' + r.status), { status: r.status, data: j });
  return j;
}
function toast(msg, kind = '') {
  const t = document.createElement('div'); t.className = 'toast ' + kind; t.textContent = msg;
  $('#toasts').appendChild(t); setTimeout(() => t.remove(), kind === 'err' ? 7000 : 3500);
}
const fail = (e) => toast(e.message || String(e), 'err');

// ------------------------------------------------------------------ Durum rozetleri (renk + simge + metin)
const STATUS = {
  'GECİKTİ': ['s-late', '⚠'], '7 GÜN İÇİNDE': ['s-soon', '⏱'], 'BEKLİYOR': ['s-wait', '◷'], 'HAZIR': ['s-ready', '✓'], 'KAPANDI': ['s-closed', '■'], 'ÖNGÖRÜ': ['s-fc', '◇'],
  'VAR': ['s-ready', '●'], 'KISMİ': ['s-soon', '½'], 'YOK': ['s-late', '○'],
  'EMİRDE': ['s-ready', '⚙'], 'KISMEN EMİRDE': ['s-soon', '⚙'], 'PLANLANMAMIŞ': ['s-late', '!'],
  'PLANLANDI': ['s-wait', '◷'], 'URETIMDE': ['s-soon', '⚙'], 'TAMAMLANDI': ['s-ready', '✓'], 'IPTAL': ['s-closed', '✕'],
  'İŞLENDİ': ['s-ready', '✓'], 'ATLANDI': ['s-closed', '↷'], 'HATA': ['s-late', '✕'], 'ONAY BEKLİYOR': ['s-soon', '?'], 'GENEL GÖRÜNÜMDE YOK': ['s-nogg', '＋'],
};
const LABEL = { URETIMDE: 'ÜRETİMDE', IPTAL: 'İPTAL' };
function pill(s, title) { if (!s) return ''; const [c, ic] = STATUS[s] || ['s-closed', '•']; return `<span class="pill ${c}" ${title ? `title="${h(title)}"` : ''}><span class="ic" aria-hidden="true">${ic}</span>${h(LABEL[s] || s)}</span>`; }
function linePills(l) {
  let out = pill(l.durum, l.closed ? l.closeReason : l.kalanGun != null ? (l.kalanGun < 0 ? `${-l.kalanGun} gün gecikmiş` : `${l.kalanGun} gün kaldı`) : '');
  if (!l.inGG && !l.closed) out += ' ' + pill('GENEL GÖRÜNÜMDE YOK');
  return out;
}

// ------------------------------------------------------------------ Gezinme
const NAV = [
  ['Genel'], ['ozet', 'Özet', '▦'], ['satirlar', 'Tüm satırlar', '☰'], ['siparisler', 'Siparişler', '🗎'],
  ['Üretim'], ['uretim', 'Üretim · kalan iş', '⚙'], ['emirler', 'Üretim emirleri', '⚒'],
  ['Lojistik'], ['lojistik', 'Lojistik · stok kapanışı', '⛟'], ['sevkiyat', 'Sevkiyat & etiket', '⎙'], ['stok', 'Stok & hareketler', '▤'],
  ['Sistem'], ['dosyalar', 'Dosyalar', '⇪'], ['kayit', 'İşlem kaydı', '⌚'], ['yonetim', 'Yönetim', '⚿', 'yonetici'], ['hesap', 'Hesabım', '☺'],
];
const TITLES = Object.fromEntries(NAV.filter((x) => x.length > 1).map((x) => [x[0], x[1]]));
TITLES.kurulum = 'Kurulum sihirbazı';
function route() { const r = (location.hash || '#/ozet').slice(2).split('/'); return { name: r[0] || 'ozet', arg: r.slice(1).map(decodeURIComponent) }; }

// ------------------------------------------------------------------ Tablo
function tbl(id, cols, rows, o = {}) {
  const st = S.tables[id] = S.tables[id] || { q: '', sort: o.sort || null, dir: o.dir || 1, limit: o.limit || 200 };
  const txt = (c, r) => (c.t ? c.t(r) : r[c.k]);
  let rs = rows;
  if (st.q) {
    const q = st.q.toLocaleLowerCase('tr-TR').split(/\s+/).filter(Boolean);
    rs = rs.filter((r) => { const s = cols.map((c) => txt(c, r)).join(' ').toLocaleLowerCase('tr-TR'); return q.every((w) => s.includes(w)); });
  }
  if (st.sort) {
    const c = cols.find((x) => x.k === st.sort);
    if (c) rs = rs.slice().sort((a, b) => { const x = c.s ? c.s(a) : txt(c, a); const y = c.s ? c.s(b) : txt(c, b); return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x ?? '').localeCompare(String(y ?? ''), 'tr')) * st.dir; });
  }
  const total = rs.length; const shown = rs.slice(0, st.limit);
  const tools = o.noTools ? '' : `<div class="tbl-tools"><input class="inp tbl-q" id="q-${id}" data-tbl="${id}" placeholder="Ara (kod, evrak, ad…)" value="${h(st.q)}" aria-label="Tabloda ara">${o.tools || ''}<span class="muted small">${n(total)} satır</span></div>`;
  const head = cols.map((c) => `<th class="${c.num ? 'num' : ''} ${c.cls || ''}" data-sort="${c.k}" data-tbl="${id}" scope="col">${h(c.h)}${st.sort === c.k ? (st.dir > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('');
  const body = shown.map((r) => `<tr class="${o.rowCls ? o.rowCls(r) : ''}" ${o.rowAttr ? o.rowAttr(r) : ''}>${cols.map((c) => `<td class="${c.num ? 'num' : ''} ${c.cls || ''}" data-label="${h(c.h)}">${c.f ? c.f(r) : c.num ? n(r[c.k]) : h(r[c.k])}</td>`).join('')}</tr>`).join('');
  return `${tools}<div class="tbl-wrap"><table class="t cards"><thead><tr>${head}</tr></thead><tbody>${body || `<tr><td colspan="${cols.length}" class="muted">Kayıt yok</td></tr>`}</tbody></table>${total > shown.length ? `<div class="more"><button class="btn sm" data-act="more" data-tbl="${id}">Daha fazla göster (${n(total - shown.length)})</button></div>` : ''}</div>`;
}

// ------------------------------------------------------------------ Veri yukleme ve canli guncelleme
async function load() {
  S.data = await api('GET', '/api/veri');
  S.user = S.data.user;
}
let refreshTimer = null;
function scheduleRefresh() {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(async () => {
    try { await load(); } catch (e) { return; }
    if (isEditing()) { S.deferred = true; return; }
    renderScreen();
  }, 150);
}
function isEditing() { const a = document.activeElement; return a && $('#content') && $('#content').contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName) && !a.classList.contains('tbl-q'); }
document.addEventListener('focusout', () => setTimeout(() => { if (S.deferred && !isEditing()) { S.deferred = false; renderScreen(); } }, 50));
function connect() {
  if (S.es) S.es.close();
  const es = new EventSource('/api/olaylar');
  S.es = es;
  es.addEventListener('degisti', (e) => { const j = JSON.parse(e.data); if (!S.data || j.rev !== S.data.rev) scheduleRefresh(); });
  es.addEventListener('kisiler', (e) => { if (S.data) { S.data.online = JSON.parse(e.data); renderOnline(); markEditing(); } });
  es.addEventListener('oturum-kapandi', (e) => { const j = JSON.parse(e.data); if (j.all || (S.user && j.userId === S.user.id)) { toast('Oturumunuz yönetici tarafından kapatıldı', 'err'); S.user = null; es.close(); render(); } });
  es.onerror = () => { /* tarayici otomatik yeniden baglanir */ };
}
let presenceTimer = null;
let editingNow = null;
function heartbeat() {
  if (!S.user) return;
  api('POST', '/api/varlik', { screen: route().name, editing: editingNow }).then((j) => { if (S.data) { S.data.online = j.online; renderOnline(); } }).catch(() => {});
}
function startPresence() { clearInterval(presenceTimer); heartbeat(); presenceTimer = setInterval(heartbeat, 20000); }

// ------------------------------------------------------------------ Ana cizim
async function render() {
  const app = $('#app');
  if (!S.status) { try { S.status = await api('GET', '/api/durum', undefined, { noAuthRedirect: true }); } catch (e) { app.innerHTML = `<div class="login"><div class="errbox">Sunucuya ulaşılamıyor: ${h(e.message)}</div></div>`; return; } }
  if (S.status.kurulumGerekli) return renderFirstAdmin();
  if (!S.user) {
    if (S.status.kullanici && !S._triedAuto) { S._triedAuto = true; try { await load(); return render(); } catch { /* */ } }
    return renderLogin();
  }
  if (!S.data) { try { await load(); } catch (e) { return; } }
  if (!S.es || S.es.readyState === 2) connect();
  if (!presenceTimer) startPresence();
  if (S.user.role === 'yonetici' && !S.data.settings.kurulumTamam && route().name !== 'kurulum' && !S._wizardSkipped) { location.hash = '#/kurulum'; }
  app.innerHTML = `<div class="layout">
    <aside class="side" id="side"><div class="logo">FKT Sipariş Takip<small>${h(S.data.settings.firmaAdi || '')}</small></div><nav id="nav"></nav>
      <div class="me"><b>${h(S.user.name)}</b><br>${h(S.user.roleName)} · <a href="#" data-act="logout" style="color:#ffd166">Çıkış</a></div></aside>
    <div class="scrim" id="scrim" data-act="menu"></div>
    <div class="main"><div class="top"><button class="btn menu-btn" data-act="menu" aria-label="Menü">☰</button><h1 id="title"></h1>
      <div class="online" id="online" data-act="who" title="Çevrimiçi kişiler"></div>
      <button class="btn sm hide-m" data-act="excel" title="Excel çıktısı">⤓ Excel</button></div>
      <div class="content" id="content"></div></div></div>`;
  renderScreen();
}

function renderNav() {
  const r = route().name;
  $('#nav').innerHTML = NAV.map((x) => {
    if (x.length === 1) return `<div class="grp">${h(x[0])}</div>`;
    if (x[3] && !can(x[3])) return '';
    let badge = '';
    if (x[0] === 'uretim' && S.data.summary.planlanmamis) badge = ` <span class="pill s-late" style="margin-left:auto">${S.data.summary.planlanmamis}</span>`;
    if (x[0] === 'ozet' && S.data.summary.gecikmis) badge = ` <span class="pill s-late" style="margin-left:auto">${S.data.summary.gecikmis}</span>`;
    return `<a href="#/${x[0]}" class="${r === x[0] ? 'on' : ''}"><span aria-hidden="true">${x[2]}</span>${h(x[1])}${badge}</a>`;
  }).join('');
}
function renderOnline() {
  const el = $('#online'); if (!el || !S.data) return;
  const on = S.data.online || [];
  el.innerHTML = `<span class="dot" aria-hidden="true"></span>${on.length} çevrimiçi ${on.slice(0, 4).map((p) => `<span class="avatar" title="${h(p.name)} — ${h(TITLES[p.screen] || p.screen)}">${h(initials(p.name))}</span>`).join('')}`;
}
function markEditing() {
  $$('[data-editing-slot]').forEach((el) => { el.innerHTML = ''; });
  for (const p of (S.data && S.data.online) || []) {
    if (!p.editing || p.userId === S.user.id) continue;
    const el = $(`[data-editing-slot="${p.editing.lineId}"]`);
    if (el) el.innerHTML = `<span class="editing">✎ ${h(p.name)} düzenliyor</span>`;
  }
}

function renderScreen() {
  if (!$('#content')) return render();
  const r = route();
  renderNav(); renderOnline();
  $('#title').textContent = TITLES[r.name] || 'FKT Sipariş Takip';
  const fn = SCREENS[r.name] || SCREENS.ozet;
  const a = document.activeElement; const aid = a && a.id; const sel = a && a.selectionStart;
  try { $('#content').innerHTML = fn(r.arg) || ''; } catch (e) { $('#content').innerHTML = `<div class="errbox">Ekran çizilemedi: ${h(e.message)}</div>`; console.error(e); }
  if (aid) { const el = document.getElementById(aid); if (el) { el.focus(); try { el.setSelectionRange(sel, sel); } catch { /* */ } } }
  markEditing();
  if (SCREENS[r.name] && SCREENS[r.name].after) SCREENS[r.name].after(r.arg);
}

// ------------------------------------------------------------------ Giris / ilk yonetici
function renderLogin(msg) {
  $('#app').innerHTML = `<div class="login"><div class="card"><h1>FKT Sipariş Takip</h1><p class="muted small">${h(S.status.firma || '')}</p>
    <form id="lf" class="body" style="display:flex;flex-direction:column;gap:12px">
      <label class="f">Kullanıcı adı<input name="username" autocomplete="username" required autofocus></label>
      <label class="f">Şifre<input name="password" type="password" autocomplete="current-password" required></label>
      ${msg ? `<div class="errbox">${h(msg)}</div>` : ''}
      <button class="btn pri" type="submit">Giriş yap</button></form></div>
      <p class="muted small" style="text-align:center">Şifrenizi unuttuysanız yöneticinize başvurun.</p></div>`;
  $('#lf').onsubmit = async (e) => {
    e.preventDefault(); const f = new FormData(e.target);
    try { const r = await api('POST', '/api/giris', { username: f.get('username'), password: f.get('password') }, { noAuthRedirect: true }); S.user = r.user; S.data = null; S.status = null; await render(); } catch (err) { renderLogin(err.message); }
  };
}
function renderFirstAdmin(msg) {
  $('#app').innerHTML = `<div class="login"><div class="card"><h1>İlk kurulum</h1><p class="muted small">Önce yönetici hesabını oluşturun. Bu hesap kullanıcı ekleyebilir, ayarları ve yedekleri yönetebilir.</p>
    <form id="ff" style="display:flex;flex-direction:column;gap:12px">
      <label class="f">Ad Soyad<input name="name" required autofocus></label>
      <label class="f">Kullanıcı adı<input name="username" required pattern="[a-zA-Z0-9._\\-]{3,32}" title="3-32 karakter: harf, rakam, nokta, tire"></label>
      <label class="f">Şifre (en az 6 karakter)<input name="password" type="password" minlength="6" required></label>
      <label class="f">Şifre tekrar<input name="password2" type="password" minlength="6" required></label>
      ${msg ? `<div class="errbox">${h(msg)}</div>` : ''}
      <button class="btn pri" type="submit">Yöneticiyi oluştur ve devam et</button></form></div></div>`;
  $('#ff').onsubmit = async (e) => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
    if (f.password !== f.password2) return renderFirstAdmin('Şifreler aynı değil');
    try { const r = await api('POST', '/api/kurulum/yonetici', f, { noAuthRedirect: true }); S.user = r.user; S.status = null; S.data = null; location.hash = '#/kurulum'; await render(); } catch (err) { renderFirstAdmin(err.message); }
  };
}

// ------------------------------------------------------------------ Modal
function modal(title, body, buttons = [], o = {}) {
  return new Promise((resolve) => {
    const bg = document.createElement('div'); bg.className = 'modal-bg';
    bg.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-label="${h(title)}" style="${o.wide ? 'max-width:980px' : ''}"><header><span>${h(title)}</span><button class="btn ghost sm" data-x aria-label="Kapat">✕</button></header><div class="body">${body}</div><footer>${buttons.map((b, i) => `<button class="btn ${b.cls || ''}" data-b="${i}" type="button">${h(b.t)}</button>`).join('')}</footer></div>`;
    document.body.appendChild(bg);
    const onKey = (e) => { if (e.key === 'Escape' && document.querySelector('.modal-bg:last-of-type') === bg) close(null); };
    const close = (v) => { document.removeEventListener('keydown', onKey); bg.remove(); resolve(v); };
    bg.querySelector('[data-x]').onclick = () => close(null);
    document.addEventListener('keydown', onKey);
    buttons.forEach((b, i) => {
      bg.querySelector(`[data-b="${i}"]`).onclick = async () => {
        if (!b.run) return close(b.v ?? i);
        const btn = bg.querySelector(`[data-b="${i}"]`); btn.disabled = true;
        try { const v = await b.run(bg.querySelector('.body')); if (v !== false) close(v ?? true); } catch (e) { fail(e); } finally { btn.disabled = false; }
      };
    });
    if (o.onOpen) o.onOpen(bg.querySelector('.body'));
    const first = bg.querySelector('input,select,textarea'); if (first) first.focus();
  });
}
const formVals = (el) => Object.fromEntries($$('[name]', el).map((i) => [i.name, i.type === 'checkbox' ? i.checked : i.value]));
const confirmBox = (title, text, okText = 'Evet', cls = 'pri') => modal(title, `<p>${text}</p>`, [{ t: 'Vazgeç', v: false }, { t: okText, cls, v: true }]);

// ------------------------------------------------------------------ Ekranlar
const SCREENS = {};
const L = () => S.data.lines;
const lineById = (id) => L().find((l) => l.id === id);
const lineRef = (id) => { const l = lineById(id); return l ? `${l.evrakNo} · ${d(l.istenen)}` : '—'; };

SCREENS.ozet = () => {
  const s = S.data.summary;
  const k = (num, label, href, st) => `<a class="kpi" href="${href}"><div class="n">${n(num)}</div><div class="l">${st ? pill(st) : ''}${h(label)}</div></a>`;
  const top = L().filter((l) => !l.closed && !l.ongoru && (l.durum === 'GECİKTİ' || l.durum === '7 GÜN İÇİNDE')).sort((a, b) => (a.istenen || '').localeCompare(b.istenen || '')).slice(0, 12);
  const recentFiles = S.data.files.slice(0, 5);
  return `<div class="kpis">
      ${k(s.acik, 'Açık satır', '#/satirlar')}
      ${k(s.gecikmis, 'Gecikmiş', '#/satirlar/GECİKTİ', 'GECİKTİ')}
      ${k(s.yediGun, '7 gün içinde', '#/satirlar/7 GÜN İÇİNDE', '7 GÜN İÇİNDE')}
      ${k(s.hazir, 'Stokta hazır', '#/satirlar/HAZIR', 'HAZIR')}
      ${k(s.ggYok, 'Genel görünümde olmayan', '#/satirlar/GGYOK', 'GENEL GÖRÜNÜMDE YOK')}
      ${k(s.uretilecekToplam, 'Toplam üretilecek', '#/uretim')}
    </div>
    <div class="grid2" style="grid-template-columns:2fr 1fr">
      <div class="card chart"><h2>Haftalık: stoktan karşılanan / eksik (istenen tarihe göre)</h2>${weeklyChart(S.data.weekly)}
        <div class="legend"><span><i style="background:#2f8f5b"></i>Stoktan karşılanan (düz)</span><span><i style="background:repeating-linear-gradient(45deg,#c0392b 0 3px,#f2b8b0 3px 6px)"></i>Eksik / üretilecek (taralı)</span></div></div>
      <div class="card"><h2>Durum</h2>
        <p class="small">Son genel görünüm: <b>${h(S.data.gg.lastFile || '—')}</b>${S.data.gg.lastDate ? ` (${d(S.data.gg.lastDate)})` : ''}</p>
        <p class="small">Stok düşüm kuralı: <b>${S.data.settings.stokDusumKurali ? 'AÇIK' : 'KAPALI'}</b></p>
        <p class="small">İzlenen klasör: <b>${h(S.data.settings.izlenenKlasor || 'ayarlanmamış')}</b>${S.data.scan.last ? `<br><span class="muted">Son tarama ${dt(S.data.scan.last)}</span>` : ''}</p>
        <p class="small">Öngörü satırı: <b>${n(s.ongoru)}</b> (stok dağıtımına girmez)</p>
        <h3>Son dosyalar</h3>${recentFiles.map((f) => `<div class="small">${pill(f.status)} ${h(f.name)}</div>`).join('') || '<span class="muted small">Henüz dosya yok</span>'}
      </div></div>
    <div class="card"><h2>Acil satırlar (gecikmiş ve 7 gün içinde, eksiği olan)</h2>
      ${tbl('ozet-acil', [
        { k: 'durum', h: 'Durum', f: linePills },
        { k: 'evrakNo', h: 'Evrak No' }, { k: 'kod', h: 'Malzeme Kodu', cls: 'mono' }, { k: 'ad', h: 'Malzeme Adı' },
        { k: 'istenen', h: 'İstenen', f: (l) => d(l.istenen) }, { k: 'acik', h: 'Açık', num: 1 }, { k: 'stoktan', h: 'Stoktan', num: 1 }, { k: 'uretilecek', h: 'Eksik', num: 1 },
      ], top, { noTools: true })}</div>`;
};

function weeklyChart(weeks) {
  if (!weeks.length) return '<p class="muted">Açık satır yok.</p>';
  const W = 760, H = 260, pl = 50, pb = 46, pt = 16;
  const max = Math.max(1, ...weeks.map((w) => w.stoktan + w.eksik));
  const bw = Math.min(56, (W - pl - 10) / weeks.length - 10);
  const sx = (i) => pl + 10 + i * ((W - pl - 10) / weeks.length);
  const sy = (v) => pt + (H - pt - pb) * (1 - v / max);
  const ticks = 4; let grid = '';
  for (let i = 0; i <= ticks; i++) { const v = (max / ticks) * i; grid += `<line x1="${pl}" x2="${W}" y1="${sy(v)}" y2="${sy(v)}" stroke="#e5e9ef"/><text x="${pl - 6}" y="${sy(v) + 4}" text-anchor="end" font-size="11" fill="#5d6b7c">${n(Math.round(v))}</text>`; }
  const bars = weeks.map((w, i) => {
    const x = sx(i); const y1 = sy(w.stoktan); const y2 = sy(w.stoktan + w.eksik);
    const lab = w.hafta === 'GECİKMİŞ' ? 'Gecikmiş' : w.hafta === 'TARİHSİZ' ? 'Tarihsiz' : d(w.hafta).slice(0, 5);
    return `<g><title>${lab}: stoktan ${n(w.stoktan)}, eksik ${n(w.eksik)} (${w.satir} satır)</title>
      <rect x="${x}" y="${y1}" width="${bw}" height="${sy(0) - y1}" fill="#2f8f5b"/>
      <rect x="${x}" y="${y2}" width="${bw}" height="${y1 - y2}" fill="url(#hatch)" stroke="#c0392b"/>
      <text x="${x + bw / 2}" y="${y2 - 4}" text-anchor="middle" font-size="10" fill="#1b2430">${w.eksik ? n(w.eksik) : ''}</text>
      <text x="${x + bw / 2}" y="${H - pb + 16}" text-anchor="middle" font-size="11" fill="#1b2430">${lab}</text>
      <text x="${x + bw / 2}" y="${H - pb + 30}" text-anchor="middle" font-size="10" fill="#5d6b7c">${w.satir} st.</text></g>`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Haftalık stoktan karşılanan ve eksik miktar grafiği"><defs><pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#f2b8b0"/><line x1="0" y1="0" x2="0" y2="6" stroke="#c0392b" stroke-width="3"/></pattern></defs>${grid}${bars}<text x="${pl}" y="${H - 4}" font-size="10" fill="#5d6b7c">Hafta başlangıcı (Pazartesi)</text></svg>`;
}

// --- Tum satirlar
const TAKIP = ['', 'Takipte', 'Tedarikçi arandı', 'Teyit alındı', 'Sorunlu', 'Ertelendi'];
SCREENS.satirlar = (arg) => {
  const f = arg[0] || S.tables._satirFilter || 'ACIK';
  S.tables._satirFilter = f;
  let rows = L();
  if (f === 'ACIK') rows = rows.filter((l) => !l.closed);
  else if (f === 'GGYOK') rows = rows.filter((l) => !l.inGG && !l.closed);
  else if (f === 'KAPANDI') rows = rows.filter((l) => l.closed);
  else if (f !== 'HEPSI') rows = rows.filter((l) => l.durum === f);
  const filters = [['ACIK', 'Açık'], ['GECİKTİ', 'Gecikmiş'], ['7 GÜN İÇİNDE', '7 gün içinde'], ['BEKLİYOR', 'Bekliyor'], ['HAZIR', 'Hazır'], ['ÖNGÖRÜ', 'Öngörü'], ['GGYOK', 'Genel görünümde yok'], ['KAPANDI', 'Kapanan'], ['HEPSI', 'Hepsi']];
  const sel = `<select class="inp" data-act="satir-filtre" aria-label="Filtre" style="min-width:150px">${filters.map(([k, t]) => `<option value="${k}" ${k === f ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
  const ed = can('kullanici');
  return `<div class="card">${tbl('satirlar', [
    { k: 'durum', h: 'Durum', f: linePills, s: (l) => ({ 'GECİKTİ': 0, '7 GÜN İÇİNDE': 1, 'BEKLİYOR': 2, 'HAZIR': 3, 'ÖNGÖRÜ': 4, 'KAPANDI': 5 }[l.durum]) },
    { k: 'evrakNo', h: 'Evrak No', f: (l) => `<a href="#/siparisler/${encodeURIComponent(l.evrakNo)}">${h(l.evrakNo)}</a>${l.pdf ? ` <span class="muted small">pos ${h(l.pdf.pos)}</span>` : ''}` },
    { k: 'kod', h: 'Malzeme Kodu', cls: 'mono' }, { k: 'ad', h: 'Malzeme Adı' },
    { k: 'istenen', h: 'İstenen', f: (l) => d(l.istenen) },
    { k: 'siparis', h: 'Sipariş', num: 1 }, { k: 'gelen', h: 'Gelen', num: 1 }, { k: 'kalan', h: 'Kalan', num: 1 },
    { k: 'stoktan', h: 'Stoktan', num: 1 }, { k: 'uretilecek', h: 'Üretilecek', num: 1 }, { k: 'birikimli', h: 'Birikimli', num: 1 },
    { k: 'stokDurum', h: 'Stok', f: (l) => pill(l.stokDurum) },
    { k: 'takip', h: 'Takip', f: (l) => (ed ? `<select class="inp" data-act="takip" data-id="${l.id}" aria-label="Takip durumu">${TAKIP.map((t) => `<option ${t === l.takip ? 'selected' : ''}>${h(t)}</option>`).join('')}</select>` : h(l.takip)) },
    { k: 'not', h: 'Not', f: (l) => `<span class="small">${h(l.not)}</span>${ed ? ` <button class="btn sm ghost" data-act="not" data-id="${l.id}" aria-label="Not düzenle">✎</button>` : ''}<div data-editing-slot="${l.id}"></div>` },
    { k: 'updatedAt', h: 'Son değiştiren', f: (l) => (l.updatedBy ? `<span class="lastby">${h(l.updatedByName || l.updatedBy)}<br>${dt(l.updatedAt)}</span>` : '') },
    { k: 'x', h: '', f: (l) => `<button class="btn sm" data-act="satir-detay" data-id="${l.id}">Detay</button>` },
  ], rows, { tools: sel, rowCls: (l) => (l.closed ? 'closed' : '') + (!l.inGG ? ' pdfrow' : ''), sort: 'istenen' })}</div>`;
};

async function editField(lineId, field, value, baseRev, force) {
  try {
    await api('POST', `/api/satir/${lineId}/alan`, { field, value, baseRev, force });
    toast('Kaydedildi', 'ok');
  } catch (e) {
    if (e.status === 409 && e.data && e.data.conflict) {
      const c = e.data;
      const v = await modal('Çakışma uyarısı', `<div class="warnbox"><b>${h(c.byName || c.by)}</b> bu alanı ${dt(c.at)} tarihinde siz düzenlerken değiştirdi.</div>
        <div><b>Onun değeri:</b><div class="res">${h(c.current || '(boş)')}</div></div><div><b>Sizin değeriniz:</b><div class="res">${h(value || '(boş)')}</div></div>`,
        [{ t: 'Onunkini koru', v: 'keep' }, { t: 'Benimkini yaz', cls: 'pri', v: 'mine' }]);
      if (v === 'mine') return editField(lineId, field, value, c.rev, true);
      await load(); renderScreen();
    } else fail(e);
  }
}
function setEditing(lineId, field) { editingNow = lineId ? { lineId, field } : null; heartbeat(); }

async function openNote(id) {
  const l = lineById(id); const base = (l.fieldMeta.not || {}).rev || 0;
  setEditing(id, 'not');
  const v = await modal(`Not — ${l.evrakNo} / ${l.kod}`, `<label class="f">Not<textarea name="not" rows="5">${h(l.not)}</textarea></label>${l.fieldMeta.not ? `<span class="lastby">Son değiştiren: ${h(l.fieldMeta.not.byName || l.fieldMeta.not.by)} · ${dt(l.fieldMeta.not.at)}</span>` : ''}`,
    [{ t: 'Vazgeç', v: null }, { t: 'Kaydet', cls: 'pri', run: (b) => formVals(b).not }]);
  setEditing(null);
  if (v !== null && v !== undefined && v !== true) await editField(id, 'not', v, base, false);
}

async function lineDetail(id) {
  const l = lineById(id);
  const p = l.pdf;
  const rows = [['Durum', linePills(l)], ['Ünvanı', h(l.unvan)], ['Evrak No / Tarihi', `${h(l.evrakNo)} · ${d(l.evrakTarihi)}`], ['Malzeme', `<span class="mono">${h(l.kod)}</span> ${h(l.ad)}`],
    ['İstenen / Teslim', `${d(l.istenen)} / ${d(l.teslim)}`], ['Sipariş / Gelen / Kalan', `${n(l.siparis)} / ${n(l.gelen)} / ${n(l.kalan)} ${h(l.birim)}`],
    ['Elle sevk (ERP’de henüz görünmeyen)', n(l.pendingManual || 0)], ['Açık (dağıtıma giren)', n(l.acik)], ['Stoktan karşılanan', n(l.stoktan)], ['Üretilecek / birikimli', `${n(l.uretilecek)} / ${n(l.birikimli)}`],
    ['Plan', pill(l.planDurum) || '—'], ['Kaynak', l.inGG ? (p ? 'Genel görünüm + PDF' : 'Genel görünüm') : 'PDF (genel görünümde yok)'],
    ['PDF', p ? `Pos ${h(p.pos)} · ${h(p.dosya)} (s.${h(p.sayfa)})<br>Net fiyat ${money(p.netFiyat)} · Net toplam ${money(p.netToplam)}<br>Resim No ${h(p.resimNo)} · Rvz ${h(p.rvz)}<br>${h(p.aciklama)}${p.ongoru ? '<br><b>ÖNGÖRÜ</b>' : ''}<br>İlgili kişi: ${h(p.ilgiliKisi)}` : '—'],
    ['Kapanış', l.closed ? `${h(l.closeReason)} · ${dt(l.closedAt)}` : '—']];
  const btns = [{ t: 'Kapat', v: null }];
  if (can('kullanici')) btns.unshift(l.closed ? { t: 'Satırı yeniden aç', run: async () => { await api('POST', `/api/satir/${id}/kapat`, { closed: false }); toast('Satır açıldı', 'ok'); } } : { t: 'İptal olarak kapat', cls: 'danger', run: async () => { if (!(await confirmBox('Satırı kapat', 'Bu satır İPTAL olarak kapatılacak ve stok dağıtımından çıkacak. Emin misiniz?', 'Kapat', 'danger'))) return false; await api('POST', `/api/satir/${id}/kapat`, { closed: true, reason: 'İPTAL' }); toast('Satır kapatıldı', 'ok'); } });
  const hist = S.data.shipments.filter((s) => s.allocations.some((a) => a.lineId === id));
  await modal(`${l.evrakNo} / ${l.kod}`, `<table class="t">${rows.map(([a, b]) => `<tr><th style="cursor:default;width:40%">${a}</th><td>${b}</td></tr>`).join('')}</table>
    ${hist.length ? `<h3>Elle sevkiyatlar</h3>${hist.map((s) => `<div class="small">${h(s.no)} · ${d(s.tarih)} · ${n(s.allocations.find((a) => a.lineId === id).qty)} ${s.iptal ? '(İPTAL)' : ''}</div>`).join('')}` : ''}`, btns, { wide: true });
}

// --- Siparisler (evrak bazinda)
SCREENS.siparisler = (arg) => {
  const groups = {};
  for (const l of L()) { const g = groups[l.evrakNo] = groups[l.evrakNo] || { evrakNo: l.evrakNo, unvan: l.unvan, evrakTarihi: l.evrakTarihi, satir: 0, acik: 0, siparis: 0, gelen: 0, kalan: 0, uretilecek: 0, gecikmis: 0, ggYok: 0, pdf: 0, ongoru: false, enErken: null, tutar: 0 }; g.satir++; if (!l.closed) { g.acik++; g.kalan += l.kalan; g.uretilecek += l.uretilecek || 0; if (l.istenen && (!g.enErken || l.istenen < g.enErken)) g.enErken = l.istenen; } g.siparis += l.siparis; g.gelen += l.gelen; if (l.durum === 'GECİKTİ') g.gecikmis++; if (!l.inGG && !l.closed) g.ggYok++; if (l.pdf) { g.pdf++; g.tutar += l.pdf.netToplam || 0; } if (l.ongoru) g.ongoru = true; }
  const list = Object.values(groups);
  if (arg[0]) {
    const lines = L().filter((l) => l.evrakNo === arg[0]).sort((a, b) => (a.pdf?.pos || 0) - (b.pdf?.pos || 0) || (a.istenen || '').localeCompare(b.istenen || ''));
    const g = groups[arg[0]] || {};
    return `<p><a href="#/siparisler">← Tüm siparişler</a></p><div class="card"><h2>${h(arg[0])} ${g.ongoru ? pill('ÖNGÖRÜ') : ''}</h2><p class="small">${h(g.unvan || '')} · Evrak tarihi ${d(g.evrakTarihi)} · ${g.satir} satır · PDF tutarı ${money(g.tutar)}</p>
      ${tbl('sip-' + arg[0], [{ k: 'pos', h: 'Pos', f: (l) => h(l.pdf ? l.pdf.pos : '') }, { k: 'durum', h: 'Durum', f: linePills }, { k: 'kod', h: 'Malzeme Kodu', cls: 'mono' }, { k: 'ad', h: 'Malzeme Adı' }, { k: 'istenen', h: 'İstenen', f: (l) => d(l.istenen) }, { k: 'siparis', h: 'Sipariş', num: 1 }, { k: 'gelen', h: 'Gelen', num: 1 }, { k: 'kalan', h: 'Kalan', num: 1 }, { k: 'stoktan', h: 'Stoktan', num: 1 }, { k: 'uretilecek', h: 'Üretilecek', num: 1 }, { k: 'fiyat', h: 'Net Fiyat', num: 1, f: (l) => money(l.pdf && l.pdf.netFiyat) }, { k: 'resim', h: 'Resim/Rvz', f: (l) => (l.pdf ? `${h(l.pdf.resimNo)} / ${h(l.pdf.rvz)}` : '') }], lines, { noTools: true, rowCls: (l) => (l.closed ? 'closed' : '') })}</div>`;
  }
  return `<div class="card">${tbl('siparisler', [
    { k: 'evrakNo', h: 'Evrak No', f: (g) => `<a href="#/siparisler/${encodeURIComponent(g.evrakNo)}">${h(g.evrakNo)}</a> ${g.ongoru ? pill('ÖNGÖRÜ') : ''}` },
    { k: 'unvan', h: 'Ünvanı' }, { k: 'evrakTarihi', h: 'Evrak Tarihi', f: (g) => d(g.evrakTarihi) }, { k: 'satir', h: 'Satır', num: 1 }, { k: 'acik', h: 'Açık', num: 1 },
    { k: 'enErken', h: 'En erken açık termin', f: (g) => d(g.enErken) }, { k: 'kalan', h: 'Kalan', num: 1 }, { k: 'uretilecek', h: 'Üretilecek', num: 1 },
    { k: 'gecikmis', h: 'Gecikmiş', num: 1 }, { k: 'ggYok', h: 'GG’de yok', num: 1 }, { k: 'pdf', h: 'PDF satırı', num: 1 },
  ], list, { sort: 'evrakNo' })}</div>`;
};

// --- Uretim kalan is
SCREENS.uretim = () => {
  const rows = L().filter((l) => (l.uretilecek || 0) > 0);
  const byMat = {};
  for (const l of rows) { const m = byMat[l.kod] = byMat[l.kod] || { kod: l.kod, ad: l.ad, uretilecek: 0, emirde: 0, satir: 0, enErken: l.istenen }; m.uretilecek += l.uretilecek; m.emirde += l.emirde; m.satir++; if (l.istenen < m.enErken) m.enErken = l.istenen; }
  const ed = can('kullanici');
  return `<div class="card"><h2>Malzeme bazında üretilecek</h2>${tbl('uretim-mat', [
    { k: 'kod', h: 'Malzeme Kodu', cls: 'mono' }, { k: 'ad', h: 'Malzeme Adı' }, { k: 'satir', h: 'Satır', num: 1 }, { k: 'enErken', h: 'En erken termin', f: (m) => d(m.enErken) },
    { k: 'uretilecek', h: 'Üretilecek', num: 1 }, { k: 'emirde', h: 'Emirde', num: 1 }, { k: 'plansiz', h: 'Planlanmamış', num: 1, f: (m) => n(Math.max(0, m.uretilecek - m.emirde)), s: (m) => m.uretilecek - m.emirde },
    { k: 'x', h: '', f: (m) => (ed && m.uretilecek - m.emirde > 0 ? `<button class="btn sm pri" data-act="emir-ac" data-kod="${h(m.kod)}" data-qty="${m.uretilecek - m.emirde}">Emir aç</button>` : (m.uretilecek - m.emirde <= 0 ? pill('EMİRDE') : '')) },
  ], Object.values(byMat), { sort: 'enErken' })}</div>
  <div class="card"><h2>Satır bazında (yalnızca stokla kapanmayan satırlar, FIFO sırası)</h2>${tbl('uretim', [
    { k: 'planDurum', h: 'Plan', f: (l) => pill(l.planDurum) }, { k: 'durum', h: 'Durum', f: linePills },
    { k: 'kod', h: 'Malzeme Kodu', cls: 'mono' }, { k: 'ad', h: 'Malzeme Adı' }, { k: 'evrakNo', h: 'Evrak No' }, { k: 'istenen', h: 'İstenen', f: (l) => d(l.istenen) },
    { k: 'acik', h: 'Açık', num: 1 }, { k: 'stoktan', h: 'Stoktan', num: 1 }, { k: 'uretilecek', h: 'Üretilecek', num: 1 }, { k: 'birikimli', h: 'Birikimli', num: 1 }, { k: 'emirde', h: 'Emirde', num: 1 },
    { k: 'x', h: '', f: (l) => (ed && l.planDurum !== 'EMİRDE' ? `<button class="btn sm" data-act="emir-ac" data-kod="${h(l.kod)}" data-qty="${l.uretilecek - l.emirde}" data-due="${h(l.istenen || '')}" data-line="${l.id}">Emir aç</button>` : '') },
  ], rows, { sort: 'istenen' })}</div>`;
};

async function openProdOrder(kod, qty, due, lineId) {
  const mats = Object.values(S.data.materials).sort((a, b) => a.kod.localeCompare(b.kod));
  await modal('Üretim emri aç', `<datalist id="matlist">${mats.map((m) => `<option value="${h(m.kod)}">${h(m.ad)}</option>`).join('')}</datalist>
    <label class="f">Malzeme kodu<input name="kod" list="matlist" value="${h(kod || '')}" required></label>
    <div class="row"><label class="f grow">Miktar<input name="qty" type="number" min="1" step="any" value="${h(qty || '')}" required></label><label class="f grow">Termin<input name="due" type="date" value="${h(due || '')}"></label></div>
    <label class="f">Not<input name="note"></label>`, [{ t: 'Vazgeç', v: null }, { t: 'Emri aç', cls: 'pri', run: async (b) => { const v = formVals(b); const r = await api('POST', '/api/emir', { ...v, lineIds: lineId ? [lineId] : [] }); toast(`${r.order.no} açıldı`, 'ok'); } }]);
}

// --- Uretim emirleri
SCREENS.emirler = () => {
  const ed = can('kullanici');
  const nexts = { PLANLANDI: [['URETIMDE', 'Üretime al'], ['IPTAL', 'İptal']], URETIMDE: [['TAMAMLANDI', 'Tamamlandı'], ['PLANLANDI', 'Plana geri al'], ['IPTAL', 'İptal']] };
  const orders = S.data.prodOrders.slice().reverse();
  return `<div class="card"><div class="row" style="justify-content:space-between"><h2>Üretim emirleri</h2>${ed ? '<button class="btn pri" data-act="emir-ac">+ Yeni emir</button>' : ''}</div>
    <p class="small muted">Akış: Planlandı → Üretimde → Tamamlandı / İptal. Kısmi üretim girişi stoğa hemen eklenir.</p>
    ${tbl('emirler', [
      { k: 'no', h: 'Emir No', cls: 'mono' }, { k: 'status', h: 'Durum', f: (o) => pill(o.status) }, { k: 'kod', h: 'Malzeme Kodu', cls: 'mono' }, { k: 'ad', h: 'Malzeme Adı' },
      { k: 'qty', h: 'Miktar', num: 1 }, { k: 'produced', h: 'Üretilen', num: 1 },
      { k: 'ilerleme', h: 'İlerleme', f: (o) => `<div class="bar" title="%${Math.round((o.produced / o.qty) * 100)}"><i style="width:${Math.min(100, (o.produced / o.qty) * 100)}%"></i></div><span class="small">%${Math.round((o.produced / o.qty) * 100)}</span>` },
      { k: 'due', h: 'Termin', f: (o) => d(o.due) }, { k: 'createdBy', h: 'Açan', f: (o) => `${h(o.createdBy)}<br><span class="lastby">${dt(o.createdAt)}</span>` },
      { k: 'x', h: 'İşlem', f: (o) => (ed && nexts[o.status] ? `<button class="btn sm pri" data-act="uretim-gir" data-id="${o.id}">+ Üretim girişi</button> ${nexts[o.status].map(([s, t]) => `<button class="btn sm" data-act="emir-durum" data-id="${o.id}" data-s="${s}">${t}</button>`).join(' ')}` : '') },
      { k: 'h', h: 'Geçmiş', f: (o) => `<details class="hist"><summary>${o.history.length} kayıt</summary>${o.history.map((x) => `<div class="small">${dt(x.at)} · ${h(x.by)} · ${h(x.action)} ${x.from ? h(x.from) + ' → ' : ''}${h(x.to || '')} ${x.qty ? '(' + n(x.qty) + ')' : ''} ${h(x.note || '')}</div>`).join('')}</details>` },
    ], orders, { rowCls: (o) => (o.status === 'IPTAL' || o.status === 'TAMAMLANDI' ? 'closed' : '') })}</div>`;
};

// --- Lojistik stok kapanisi
SCREENS.lojistik = () => {
  const mats = Object.values(S.data.materials).filter((m) => m.acikSatir || m.stok);
  return `<div class="card"><p class="small muted">Her malzemenin stoğu açık siparişlere en erken istenen tarihten başlayarak (FIFO) dağıtılır. “Stok yetiyor” sütunu stoğun tamamen karşıladığı son siparişi, “kısmi” ise stoğun bittiği siparişi gösterir.</p>
  ${tbl('lojistik', [
    { k: 'kod', h: 'Malzeme Kodu', cls: 'mono' }, { k: 'ad', h: 'Malzeme Adı' }, { k: 'stok', h: 'Stok', num: 1 }, { k: 'acikToplam', h: 'Açık sipariş', num: 1 },
    { k: 'kapsama', h: 'Karşılama', f: (m) => { const p = m.acikToplam ? Math.min(100, (m.karsilanan / m.acikToplam) * 100) : 100; return `<div class="bar"><i style="width:${p}%"></i></div><span class="small">%${Math.round(p)} ${pill(p >= 100 ? 'VAR' : p > 0 ? 'KISMİ' : 'YOK')}</span>`; }, s: (m) => (m.acikToplam ? m.karsilanan / m.acikToplam : 1) },
    { k: 'yeten', h: 'Stok yetiyor (son sipariş/tarih)', f: (m) => (m.yetenSonSatir ? h(lineRef(m.yetenSonSatir)) : '—'), t: (m) => (m.yetenSonSatir ? lineRef(m.yetenSonSatir) : '') },
    { k: 'kismi', h: 'Kısmi karşılanan', f: (m) => { if (!m.kismiSatir) return '—'; const l = lineById(m.kismiSatir); return `${h(lineRef(m.kismiSatir))}<br><span class="small">${n(l.stoktan)} / ${n(l.acik)}</span>`; } },
    { k: 'stokBitisTarihi', h: 'Stok bitiş tarihi', f: (m) => (m.stokBitisTarihi ? d(m.stokBitisTarihi) : m.acikSatir ? 'Yetiyor' : '—') },
    { k: 'eksik', h: 'Eksik', num: 1 }, { k: 'serbestStok', h: 'Serbest stok', num: 1 },
    { k: 'enEski', h: 'En eski açık sipariş', f: (m) => (m.enEskiAcik ? h(lineRef(m.enEskiAcik)) : '—') },
    { k: 'enEskiGun', h: 'Kaç gündür açık', num: 1, f: (m) => (m.enEskiGun != null ? `${n(m.enEskiGun)} gün` : '') },
  ], mats, { sort: 'stokBitisTarihi' })}</div>`;
};

// --- Sevkiyat
SCREENS.sevkiyat = () => {
  const ed = can('kullanici');
  const list = S.data.shipments.slice().reverse();
  return `<div class="card"><div class="row" style="justify-content:space-between"><h2>Sevkiyatlar</h2>${ed ? '<button class="btn pri" data-act="sevk-yeni">+ Sevkiyat girişi</button>' : ''}</div>
    <p class="small muted">Sevkiyat, malzemenin en erken terminli açık siparişine işlenir. ${S.data.settings.stokDusumKurali ? 'Stok düşüm kuralı AÇIK: sevk edilen miktar stoktan düşer; ertesi genel görünümdeki gelen artışı bununla netlenir, iki kez düşülmez.' : 'Stok düşüm kuralı KAPALI: sevkiyat stoktan düşmez.'}</p>
    ${tbl('sevk', [
      { k: 'no', h: 'Sevk No', cls: 'mono' }, { k: 'tarih', h: 'Tarih', f: (s) => d(s.tarih) }, { k: 'kod', h: 'Malzeme', f: (s) => `<span class="mono">${h(s.kod)}</span><br><span class="small">${h(s.ad)}</span>` },
      { k: 'qty', h: 'Miktar', num: 1 }, { k: 'irsaliye', h: 'İrsaliye' }, { k: 'koli', h: 'Koli', f: (s) => `${s.koliAdet} × ${n(s.koliIci)}` },
      { k: 'dag', h: 'Dağıldığı siparişler', f: (s) => s.allocations.map((a) => `<div class="small">${h(a.evrakNo)}${a.pos ? ' pos ' + h(a.pos) : ''} · ${d(a.istenen)} · <b>${n(a.qty)}</b></div>`).join(''), t: (s) => s.allocations.map((a) => a.evrakNo).join(' ') },
      { k: 'by', h: 'Hazırlayan', f: (s) => h(s.byName || s.by) }, { k: 'durum', h: 'Durum', f: (s) => (s.iptal ? pill('IPTAL') : pill('TAMAMLANDI', 'Geçerli').replace('TAMAMLANDI', 'GEÇERLİ')) },
      { k: 'x', h: '', f: (s) => `<button class="btn sm pri" data-act="etiket" data-id="${s.id}">⎙ Etiket${s.basim ? ` (${s.basim})` : ''}</button> ${ed && !s.iptal ? `<button class="btn sm" data-act="sevk-iptal" data-id="${s.id}">İptal</button>` : ''}` },
    ], list, { rowCls: (s) => (s.iptal ? 'closed' : '') })}</div>`;
};

async function newShipment() {
  const mats = Object.values(S.data.materials).filter((m) => m.acikSatir).sort((a, b) => a.kod.localeCompare(b.kod));
  const preview = (b) => {
    const v = formVals(b); const kod = (v.kod || '').trim().toUpperCase(); const qty = +v.qty || 0;
    const lines = L().filter((l) => l.kod === kod && !l.closed && !l.ongoru && l.acik > 0).sort((a, c) => (a.istenen || '').localeCompare(c.istenen || '') || (a.evrakTarihi || '').localeCompare(c.evrakTarihi || ''));
    let left = qty; const out = [];
    for (const l of lines) { if (left <= 0) break; const a = Math.min(left, l.acik); out.push(`${h(l.evrakNo)} · ${d(l.istenen)} → <b>${n(a)}</b> / açık ${n(l.acik)}`); left -= a; }
    if (left > 0 && qty) out.push(`<span style="color:var(--bad)">⚠ ${n(left)} adet için açık sipariş yok</span>`);
    const m = S.data.materials[kod];
    const ka = +v.koliAdet || 1; const ki = +v.koliIci || 0;
    const koliOk = !qty || !ki || (ki * (ka - 1) < qty && ki * ka >= qty);
    $('#sv-prev', b).innerHTML = `${m ? `<div class="small">${h(m.ad)} · stok <b>${n(m.stok)}</b></div>` : kod ? '<div class="small" style="color:var(--bad)">Bu kodda açık sipariş yok</div>' : ''}${out.length ? `<div class="small"><b>Dağılım (FIFO):</b><br>${out.join('<br>')}</div>` : ''}${koliOk ? '' : `<div class="small" style="color:var(--bad)">⚠ ${ka} koli × ${n(ki)} miktarı karşılamıyor</div>`}`;
  };
  const r = await modal('Sevkiyat girişi', `<datalist id="svmat">${mats.map((m) => `<option value="${h(m.kod)}">${h(m.ad)} (açık ${n(m.acikToplam)})</option>`).join('')}</datalist>
    <label class="f">Malzeme kodu<input name="kod" list="svmat" required autocomplete="off"></label>
    <div class="row"><label class="f grow">Miktar<input name="qty" type="number" min="1" step="any" required></label><label class="f grow">Tarih<input name="tarih" type="date" value="${S.data.today}"></label></div>
    <label class="f">İrsaliye no<input name="irsaliye" required></label>
    <div class="row"><label class="f grow">Koli adedi<input name="koliAdet" type="number" min="1" value="1"></label><label class="f grow">Koli içi miktar<input name="koliIci" type="number" min="1" step="any" placeholder="boşsa eşit bölünür"></label></div>
    <label class="f">Not<input name="not"></label><div id="sv-prev"></div>`,
  [{ t: 'Vazgeç', v: null }, { t: 'Kaydet ve etiket bas', cls: 'pri', run: async (b) => {
    const v = formVals(b);
    try { return (await api('POST', '/api/sevkiyat', v)).shipment; } catch (e) {
      if (e.status === 409 && e.data && e.data.duplicate) { if (await confirmBox('Mükerrer sevkiyat?', h(e.message) + '<br><br>Yine de ayrı bir sevkiyat olarak kaydedilsin mi?', 'Ayrı sevkiyat olarak kaydet', 'danger')) return (await api('POST', '/api/sevkiyat', { ...v, tekrarOnay: true })).shipment; return false; }
      throw e;
    } } }],
  { onOpen: (b) => b.addEventListener('input', () => preview(b)) });
  if (r && r.id) { toast(`${r.no} kaydedildi`, 'ok'); await load(); printLabels(r.id); }
}

// --- Etiket (A4'e iki etiket, koli bazinda)
function labelHtml(s, i, total, qty) {
  const st = S.data.settings;
  const sender = st.gonderenAd || (lineById(s.allocations[0] && s.allocations[0].lineId) || {}).unvan || '';
  return `<section class="lbl">
    <div class="h"><div><b>SEVKİYAT ETİKETİ</b><div style="font-size:10pt">Sevk No: <b>${h(s.no)}</b> · Tarih: <b>${d(s.tarih)}</b> · İrsaliye: <b>${h(s.irsaliye || '-')}</b></div></div><div class="koli">KOLİ ${i}/${total}</div></div>
    <div class="parties"><div><small>Gönderen</small><b>${h(sender)}</b><br>${h(st.gonderenAdres || '')}</div><div><small>Alıcı</small><b>${h(st.aliciAd || '')}</b><br>${h(st.aliciAdres || '')}</div></div>
    <div><small style="font-size:7pt;font-weight:700">MALZEME KODU</small><div class="code">${h(s.kod)}</div><div style="font-size:10pt">${h(s.ad)}</div></div>
    <div class="bc">${Code128.svg(s.kod, { height: 70, module: 2, text: false })}</div>
    <div class="grid"><div><small>Miktar (bu koli)</small><span class="big">${n(qty)}</span></div><div><small>Toplam sevk</small><span class="big">${n(s.qty)}</span></div><div><small>Resim No</small>${h(s.resimNo || '-')}</div><div><small>Revizyon</small>${h(s.rvz || '-')}</div></div>
    <div class="orders"><b>Dağıldığı siparişler:</b> ${s.allocations.map((a) => `${h(a.evrakNo)}${a.pos ? '/' + h(a.pos) : ''} (${d(a.istenen)}): ${n(a.qty)}`).join(' · ')}</div>
    <div class="foot"><span>Hazırlayan: <b>${h(s.byName || s.by)}</b></span><span>${s.iptal ? '<b>İPTAL EDİLDİ</b>' : ''}</span><span>FKT Sipariş Takip</span></div></section>`;
}
function labelsDoc(s) {
  const pages = []; let cur = [];
  for (let i = 1; i <= s.koliAdet; i++) {
    const qty = i < s.koliAdet ? s.koliIci : s.qty - s.koliIci * (s.koliAdet - 1);
    cur.push(labelHtml(s, i, s.koliAdet, qty));
    if (cur.length === 2) { pages.push(cur); cur = []; }
  }
  if (cur.length) pages.push(cur);
  return pages.map((p) => `<div class="lbl-page">${p.join('')}</div>`).join('');
}
async function printLabels(id) {
  const s = S.data.shipments.find((x) => x.id === id);
  if (!s) return;
  const doc = labelsDoc(s);
  const v = await modal(`Etiket — ${s.no} (${s.koliAdet} koli, ${Math.ceil(s.koliAdet / 2)} sayfa)`, `<div class="lbl-preview"><div style="width:210mm;transform:scale(.42);transform-origin:top left;height:${Math.ceil(s.koliAdet / 2) * 297 * 0.42 + 10}mm">${doc}</div></div>`, [{ t: 'Kapat', v: null }, { t: '⎙ Yazdır', cls: 'pri', v: 'p' }], { wide: true });
  if (v === 'p') {
    $('#print-area').innerHTML = doc;
    api('POST', `/api/sevkiyat/${id}/basim`).catch(() => {});
    setTimeout(() => window.print(), 50);
  }
}

// --- Stok
SCREENS.stok = (arg) => {
  const tab = arg[0] || 'stok';
  const ed = can('kullanici');
  const tabs = `<div class="tabs"><a href="#/stok/stok" class="${tab === 'stok' ? 'on' : ''}">Stok</a><a href="#/stok/hareket" class="${tab === 'hareket' ? 'on' : ''}">Stok hareketleri</a></div>`;
  const NAMES = { BASLANGIC: 'Başlangıç stoğu', SAYIM: 'Sayım', ELLE_GIRIS: 'Elle giriş', ELLE_CIKIS: 'Elle çıkış', URETIM: 'Üretim girişi', SEVKIYAT: 'Sevkiyat', SEVKIYAT_IPTAL: 'Sevkiyat iptali', GG_GELEN: 'Gelen miktar artışı', GG_CIKAN: 'Listeden çıkan satır' };
  if (tab === 'hareket') {
    return `${tabs}<div class="card">${tbl('hareket', [
      { k: 'at', h: 'Tarih', f: (m) => dt(m.at) }, { k: 'kod', h: 'Malzeme Kodu', cls: 'mono' }, { k: 'qty', h: 'Miktar', num: 1, f: (m) => `<b style="color:${m.qty < 0 ? 'var(--bad)' : 'var(--ok)'}">${m.qty > 0 ? '+' : '−'}${n(Math.abs(m.qty))}</b>` },
      { k: 'type', h: 'Tür', f: (m) => `${m.qty < 0 ? '▼' : '▲'} ${h(NAMES[m.type] || m.type)}`, t: (m) => NAMES[m.type] || m.type }, { k: 'ref', h: 'Referans' }, { k: 'by', h: 'Kullanıcı' }, { k: 'note', h: 'Açıklama' },
    ], S.data.moves.slice().reverse())}${S.data.moveCount > S.data.moves.length ? `<p class="small muted">Son ${S.data.moves.length} hareket gösteriliyor; tamamı Excel çıktısında.</p>` : ''}</div>`;
  }
  return `${tabs}<div class="card"><div class="row" style="justify-content:space-between"><h2>Malzeme stokları</h2>${ed ? '<div class="row"><button class="btn pri" data-act="stok-hareket" data-t="ELLE_GIRIS">+ Stok girişi</button><button class="btn" data-act="stok-hareket" data-t="ELLE_CIKIS">− Stok çıkışı</button><button class="btn" data-act="stok-hareket" data-t="SAYIM">Sayım</button></div>' : ''}</div>
    ${tbl('stok', [{ k: 'kod', h: 'Malzeme Kodu', cls: 'mono' }, { k: 'ad', h: 'Malzeme Adı' }, { k: 'stok', h: 'Stok', num: 1, f: (m) => (m.stok < 0 ? `<b style="color:var(--bad)">⚠ ${n(m.stok)}</b>` : n(m.stok)) }, { k: 'acikToplam', h: 'Açık sipariş', num: 1 }, { k: 'karsilanan', h: 'Ayrılan', num: 1 }, { k: 'serbestStok', h: 'Serbest', num: 1 }, { k: 'eksik', h: 'Eksik', num: 1 }],
      Object.values(S.data.materials), { sort: 'kod' })}</div>`;
};
async function stockMove(type) {
  const titles = { ELLE_GIRIS: 'Elle stok girişi', ELLE_CIKIS: 'Elle stok çıkışı', SAYIM: 'Sayım (stoğu bu değere eşitle)' };
  const mats = Object.values(S.data.materials).sort((a, b) => a.kod.localeCompare(b.kod));
  await modal(titles[type], `<datalist id="stmat">${mats.map((m) => `<option value="${h(m.kod)}">${h(m.ad)} (stok ${n(m.stok)})</option>`).join('')}</datalist>
    <label class="f">Malzeme kodu<input name="kod" list="stmat" required></label><label class="f">${type === 'SAYIM' ? 'Sayılan miktar' : 'Miktar'}<input name="qty" type="number" step="any" min="0" required></label><label class="f">Açıklama<input name="note"></label>`,
  [{ t: 'Vazgeç', v: null }, { t: 'Kaydet', cls: 'pri', run: async (b) => { const v = formVals(b); await api('POST', '/api/stok/hareket', { ...v, type }); toast('Stok hareketi kaydedildi', 'ok'); } }]);
}

// --- Dosyalar
SCREENS.dosyalar = () => {
  const ed = can('kullanici');
  const fmt = (f) => {
    const r = f.result || {};
    if (r.hata) return `<span style="color:var(--bad)">${h(r.hata)}</span>`;
    if (r.neden) return h(r.neden);
    if (f.type === 'gg') return `${n(r.toplamSatir)} satır · +${r.eklenen} yeni · ${r.guncellenen} güncel · ${r.cikan} çıkan · ${r.pdfBirlesen} PDF birleşti · gelen düşüm ${n(r.gelenDusum)} · çıkan düşüm ${n(r.cikanDusum)}${r.netlenenElle ? ` · elle sevkle netlenen ${n(r.netlenenElle)}` : ''}${r.ilkYukleme ? ' (ilk yükleme: stok düşülmedi)' : ''}`;
    if (f.type === 'stok') return `${r.malzeme} malzeme · DEPO toplamı ${n(r.toplamDepo)} · mod: ${h(r.mod)}`;
    if (f.type === 'pdf') return `${h(r.siparisNo)} · ${r.satir} satır · ${r.eslesen} eşleşti · ${r.eklenen} eklendi · ${r.zatenVar} zaten vardı · Toplam ${r.toplamTutuyor === true ? '✓ tutuyor' : r.toplamTutuyor === false ? '✕ TUTMUYOR' : '?'} (${money(r.toplamHesap)})${r.ongoru ? ' · ÖNGÖRÜ' : ''}${(r.uyarilar || []).length ? `<br><span style="color:var(--bad)">${h(r.uyarilar.join('; '))}</span>` : ''}`;
    return '';
  };
  const TYP = { gg: 'Genel görünüm', stok: 'Stok tablosu', pdf: 'Sipariş PDF' };
  return `${ed ? `<div class="card"><h2>Dosya yükle</h2><div class="drop" id="drop">Genel görünüm (.xlsx), stok tablosu (.xlsx) veya sipariş mektubu (.pdf) dosyalarını buraya sürükleyin ya da <button class="btn sm pri" data-act="pick-file" data-key="dosyalar" data-out="upres" data-multi="1" data-accept=".xlsx,.xlsm,.pdf">Dosya seç</button><br><span class="small">Tür otomatik tanınır. Aynı dosya tekrar okunursa satır çoğalmaz; daha eski tarihli genel görünüm atlanır.</span></div>
    <div class="row" style="margin-top:10px"><span class="small muted grow">İzlenen klasör: <b>${h(S.data.settings.izlenenKlasor || 'ayarlanmamış')}</b> · her ${S.data.settings.taramaDakika} dakikada taranır${S.data.scan.last ? ` · son tarama ${dt(S.data.scan.last)}` : ''}</span><button class="btn sm" data-act="tara">Şimdi tara</button></div><div id="upres">${uploadHtml(S.uploads.dosyalar)}</div></div>` : ''}
    <div class="card"><h2>İşlenen dosyalar</h2>${tbl('dosyalar', [
      { k: 'at', h: 'Tarih', f: (f) => dt(f.at) }, { k: 'status', h: 'Durum', f: (f) => pill(f.status) }, { k: 'name', h: 'Dosya', f: (f) => `${h(f.name)}<br><span class="lastby">${h(f.kaynak)} · ${h(f.by)}</span>` },
      { k: 'type', h: 'Tür', f: (f) => h(TYP[f.type] || '-') }, { k: 'fileDate', h: 'Dosya tarihi', f: (f) => d(f.fileDate) }, { k: 'r', h: 'Sonuç', f: fmt, t: (f) => JSON.stringify(f.result || {}) },
      { k: 'x', h: '', f: (f) => (ed && f.status === 'ONAY BEKLİYOR' ? `<button class="btn sm pri" data-act="stok-onay" data-id="${f.id}" data-mod="esitle">Sayım olarak işle</button> <button class="btn sm" data-act="stok-onay" data-id="${f.id}" data-mod="ekle">Ekleme olarak işle</button>` : ed && f.status === 'HATA' ? `<button class="btn sm" data-act="stok-onay" data-id="${f.id}">Tekrar dene</button>` : '') },
    ], S.data.files)}</div>`;
};
SCREENS.dosyalar.after = () => {
  const drop = $('#drop'); if (!drop) return;
  const go = (fl) => uploadFiles(Array.from(fl), $('#upres'), { key: 'dosyalar' });
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); go(e.dataTransfer.files); };
};
async function uploadFiles(list, out, opts = {}) {
  const results = [];
  for (const f of list) {
    if (out) out.innerHTML = `<div class="small muted">Yükleniyor: ${h(f.name)}…</div>`;
    try {
      const q = new URLSearchParams(); if (opts.tur) q.set('tur', opts.tur); if (opts.mod) q.set('mod', opts.mod);
      const r = await api('POST', '/api/dosya/yukle?' + q, f, { headers: { 'x-dosya-adi': encodeURIComponent(f.name), 'Content-Type': 'application/octet-stream' } });
      results.push(r.file);
    } catch (e) { results.push({ name: f.name, status: 'HATA', result: { hata: e.message } }); }
  }
  if (opts.key) S.uploads[opts.key] = results;
  if (out && out.isConnected) out.innerHTML = uploadHtml(results);
  else if (opts.key) renderScreen();
  return results;
}
S.uploads = {};
const uploadHtml = (results) => (results || []).map((r) => `<div class="small" style="margin-top:6px">${pill(r.status)} <b>${h(r.name)}</b> — ${h(summ(r))}</div>`).join('');
function summ(f) {
  const r = f.result || {};
  if (r.hata) return r.hata; if (r.neden) return r.neden;
  if (f.type === 'gg') return `${r.toplamSatir} satır okundu (${r.eklenen} yeni, ${r.guncellenen} güncellendi, ${r.cikan} listeden çıktı)`;
  if (f.type === 'stok') return `${r.malzeme} malzeme, DEPO toplamı ${n(r.toplamDepo)} (${r.mod})`;
  if (f.type === 'pdf') return `${r.siparisNo}: ${r.satir} satır, ${r.eslesen} eşleşti, ${r.eklenen} eklendi, toplam ${r.toplamTutuyor ? 'tutuyor ✓' : 'TUTMUYOR ✕'}`;
  return '';
}

// --- Islem kaydi
SCREENS.kayit = () => `<div class="card"><form id="kf" class="row">
    <label class="f">Kullanıcı<select name="kullanici" id="kf-u"><option value="">Hepsi</option></select></label>
    <label class="f">İşlem<select name="islem" id="kf-i"><option value="">Hepsi</option></select></label>
    <label class="f">Başlangıç<input type="date" name="bas"></label><label class="f">Bitiş<input type="date" name="bit"></label>
    <label class="f grow">Metin<input name="metin" placeholder="evrak no, kod, kullanıcı…"></label>
    <button class="btn pri" type="submit">Filtrele</button><button class="btn" type="button" data-act="kayit-excel">⤓ Excel'e aktar</button></form></div>
  <div class="card" id="kayit-list"><span class="muted">Yükleniyor…</span></div>`;
SCREENS.kayit.after = () => {
  const f = $('#kf');
  const run = async () => {
    const q = new URLSearchParams(Object.entries(formVals(f)).filter(([, v]) => v));
    const r = await api('GET', '/api/islem-kaydi?' + q);
    const fill = (sel, vals) => { const cur = sel.value; sel.innerHTML = '<option value="">Hepsi</option>' + vals.map((v) => `<option ${v === cur ? 'selected' : ''}>${h(v)}</option>`).join(''); };
    fill($('#kf-u'), r.kullanicilar); fill($('#kf-i'), r.islemler);
    const fmtv = (v) => (v == null ? '' : typeof v === 'object' ? Object.entries(v).map(([k, x]) => `${h(k)}: <b>${h(typeof x === 'object' ? JSON.stringify(x) : x)}</b>`).join('<br>') : h(v));
    $('#kayit-list').innerHTML = `<p class="small muted">${n(r.toplam)} kayıt${r.toplam > r.kayitlar.length ? ` (son ${r.kayitlar.length} gösteriliyor)` : ''}</p>` + tbl('kayit', [
      { k: 'at', h: 'Tarih', f: (x) => dt(x.at) }, { k: 'user', h: 'Kim', f: (x) => `${h(x.userName)}<br><span class="lastby">${h(x.user)}</span>` }, { k: 'action', h: 'İşlem', f: (x) => `<b>${h(x.action)}</b>` }, { k: 'target', h: 'Hedef' },
      { k: 'before', h: 'Önce', f: (x) => fmtv(x.before), t: (x) => JSON.stringify(x.before) }, { k: 'after', h: 'Sonra', f: (x) => fmtv(x.after), t: (x) => JSON.stringify(x.after) }, { k: 'detail', h: 'Ayrıntı' },
    ], r.kayitlar, { noTools: true });
  };
  f.onsubmit = (e) => { e.preventDefault(); run().catch(fail); };
  run().catch(fail);
};

// --- Hesabim
SCREENS.hesap = () => `<div class="card" style="max-width:480px"><h2>${h(S.user.name)} (${h(S.user.username)})</h2><p>Rol: <b>${h(S.user.roleName)}</b></p>
  <form id="pw" style="display:flex;flex-direction:column;gap:10px"><label class="f">Mevcut şifre<input type="password" name="eski" required></label><label class="f">Yeni şifre<input type="password" name="yeni" minlength="6" required></label><button class="btn pri">Şifremi değiştir</button></form></div>
  <div class="card" id="conn"></div>`;
SCREENS.hesap.after = () => { $('#pw').onsubmit = async (e) => { e.preventDefault(); try { await api('POST', '/api/sifre', formVals(e.target)); toast('Şifre değişti', 'ok'); e.target.reset(); } catch (err) { fail(err); } }; renderConn($('#conn')); };
async function renderConn(el) {
  try {
    const r = await api('GET', '/api/baglanti');
    el.innerHTML = `<h2>Telefondan / başka bilgisayardan bağlan</h2><div class="row" style="align-items:center"><div class="qr">${r.qr}</div><div><p>Aynı Wi‑Fi ağındaki telefonla QR kodu okutun veya adresi yazın:</p>${r.urls.map((u) => `<div class="mono" style="font-size:16px"><b>${h(u)}</b></div>`).join('') || '<span class="muted">Ağ bağlantısı bulunamadı</span>'}<p class="small muted">Windows güvenlik duvarı ilk açılışta izin isterse “Özel ağlar” için izin verin.</p></div></div>`;
  } catch (e) { el.innerHTML = `<div class="errbox">${h(e.message)}</div>`; }
}

// --- Yonetim
SCREENS.yonetim = (arg) => {
  if (!can('yonetici')) return '<div class="errbox">Bu ekran yalnızca yöneticiler içindir.</div>';
  const tab = arg[0] || 'kullanicilar';
  const T = [['kullanicilar', 'Kullanıcılar'], ['ayarlar', 'Ayarlar'], ['baglanti', 'Bağlantı & ortak çalışma'], ['yedek', 'Yedek & sıfırlama']];
  return `<div class="tabs">${T.map(([k, t]) => `<a href="#/yonetim/${k}" class="${tab === k ? 'on' : ''}">${t}</a>`).join('')}</div><div id="ytab"></div>`;
};
SCREENS.yonetim.after = (arg) => { const tab = arg[0] || 'kullanicilar'; const el = $('#ytab'); if (!el) return; ({ kullanicilar: adminUsers, ayarlar: adminSettings, baglanti: adminConn, yedek: adminBackup })[tab](el).catch(fail); };

async function adminUsers(el) {
  const r = await api('GET', '/api/kullanicilar');
  const roleOpts = (sel) => Object.entries(r.roller).map(([k, v]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${v}</option>`).join('');
  el.innerHTML = `<div class="card"><div class="row" style="justify-content:space-between"><h2>Kullanıcılar</h2><button class="btn pri" id="u-add">+ Kullanıcı ekle</button></div>
    <p class="small muted">Yönetici: her şey · Kullanıcı: işlem yapar (sevkiyat, üretim, stok, dosya, not) · İzleyici: yalnızca görür.</p>
    ${tbl('users', [
      { k: 'name', h: 'Ad', f: (u) => `${h(u.name)} ${u.cevrimici ? '<span class="dot" title="Çevrimiçi"></span>' : ''}` }, { k: 'username', h: 'Kullanıcı adı', cls: 'mono' }, { k: 'roleName', h: 'Rol' },
      { k: 'active', h: 'Durum', f: (u) => (u.active ? pill('HAZIR', 'Aktif').replace('HAZIR', 'AKTİF') : pill('KAPANDI').replace('KAPANDI', 'PASİF')) }, { k: 'oturum', h: 'Oturum', num: 1 }, { k: 'lastLogin', h: 'Son giriş', f: (u) => dt(u.lastLogin) },
      { k: 'x', h: '', f: (u) => `<button class="btn sm" data-u="edit" data-id="${u.id}">Düzenle</button> <button class="btn sm" data-u="pw" data-id="${u.id}">Şifre sıfırla</button> <button class="btn sm" data-u="kill" data-id="${u.id}">Oturumu kapat</button> <button class="btn sm" data-u="toggle" data-id="${u.id}">${u.active ? 'Pasif yap' : 'Aktif yap'}</button> ${u.id !== S.user.id ? `<button class="btn sm danger" data-u="del" data-id="${u.id}">Sil</button>` : ''}` },
    ], r.users, { noTools: true })}</div>`;
  const reload = () => adminUsers(el).catch(fail);
  $('#u-add', el).onclick = async () => { await modal('Kullanıcı ekle', `<label class="f">Ad Soyad<input name="name" required></label><label class="f">Kullanıcı adı<input name="username" required></label><label class="f">Rol<select name="role">${roleOpts('kullanici')}</select></label><label class="f">Başlangıç şifresi (en az 6)<input name="password" type="text" required minlength="6"></label>`, [{ t: 'Vazgeç', v: null }, { t: 'Ekle', cls: 'pri', run: async (b) => { await api('POST', '/api/kullanicilar', formVals(b)); toast('Kullanıcı eklendi', 'ok'); } }]); reload(); };
  el.onclick = async (e) => {
    const b = e.target.closest('[data-u]'); if (!b) return;
    const u = r.users.find((x) => x.id === b.dataset.id); const a = b.dataset.u;
    try {
      if (a === 'edit') await modal(`Düzenle — ${u.username}`, `<label class="f">Ad Soyad<input name="name" value="${h(u.name)}"></label><label class="f">Rol<select name="role">${roleOpts(u.role)}</select></label>`, [{ t: 'Vazgeç', v: null }, { t: 'Kaydet', cls: 'pri', run: async (bd) => { await api('PUT', `/api/kullanicilar/${u.id}`, formVals(bd)); toast('Kaydedildi', 'ok'); } }]);
      if (a === 'pw') await modal(`Şifre sıfırla — ${u.username}`, '<label class="f">Yeni şifre<input name="password" type="text" minlength="6" required></label><p class="small muted">Kullanıcının açık oturumları kapatılır.</p>', [{ t: 'Vazgeç', v: null }, { t: 'Sıfırla', cls: 'pri', run: async (bd) => { await api('POST', `/api/kullanicilar/${u.id}/sifre`, formVals(bd)); toast('Şifre sıfırlandı', 'ok'); } }]);
      if (a === 'kill') { const x = await api('POST', `/api/kullanicilar/${u.id}/oturum-kapat`); toast(`${x.kapatilan} oturum kapatıldı`, 'ok'); }
      if (a === 'toggle') { await api('PUT', `/api/kullanicilar/${u.id}`, { active: !u.active }); toast('Güncellendi', 'ok'); }
      if (a === 'del' && (await confirmBox('Kullanıcıyı sil', `<b>${h(u.username)}</b> silinecek. İşlem kayıtları korunur.`, 'Sil', 'danger'))) { await api('DELETE', `/api/kullanicilar/${u.id}`); toast('Silindi', 'ok'); }
    } catch (err) { fail(err); }
    reload();
  };
}

async function adminSettings(el) {
  const s = S.data.settings;
  el.innerHTML = `<form class="card" id="setf" style="display:flex;flex-direction:column;gap:12px;max-width:760px">
    <h2>Stok kuralları</h2>
    <label class="chk"><input type="checkbox" name="stokDusumKurali" ${s.stokDusumKurali ? 'checked' : ''}> <span><b>Stok düşüm kuralı</b> — elle sevkiyat, yeni genel görünümde artan Gelen Miktar ve genel görünümden çıkan satır (ayrılmış stok kadar) stoktan düşer. Elle girilen sevkiyat, sonraki gelen artışıyla netlenir; iki kez düşülmez.</span></label>
    <h2>İzlenen klasör</h2>
    <label class="f">Klasör yolu (ortak ağ klasörü olabilir, ör. \\\\SUNUCU\\Ortak\\Siparisler)<input name="izlenenKlasor" value="${h(s.izlenenKlasor)}"></label>
    <label class="f" style="max-width:200px">Tarama aralığı (dakika)<input type="number" min="1" name="taramaDakika" value="${h(s.taramaDakika)}"></label>
    <h2>Etiket bilgileri</h2>
    <div class="grid2"><label class="f">Gönderen adı (boşsa siparişteki tedarikçi)<input name="gonderenAd" value="${h(s.gonderenAd)}"></label><label class="f">Gönderen adresi<input name="gonderenAdres" value="${h(s.gonderenAdres)}"></label>
    <label class="f">Alıcı adı<input name="aliciAd" value="${h(s.aliciAd)}"></label><label class="f">Alıcı adresi<input name="aliciAdres" value="${h(s.aliciAdres)}"></label></div>
    <label class="f">Firma adı (menüde görünür)<input name="firmaAdi" value="${h(s.firmaAdi)}"></label>
    <h2>Yedek</h2>
    <div class="row"><label class="f">Günlük otomatik yedek saati<input type="time" name="gunlukYedekSaat" value="${h(s.gunlukYedekSaat)}"></label><label class="f">Saklanacak günlük yedek sayısı<input type="number" min="3" name="yedekSakla" value="${h(s.yedekSakla)}"></label></div>
    <div><button class="btn pri">Kaydet</button></div></form>`;
  $('#setf').onsubmit = async (e) => { e.preventDefault(); try { await api('PUT', '/api/ayarlar', formVals(e.target)); toast('Ayarlar kaydedildi', 'ok'); } catch (err) { fail(err); } };
}

async function adminConn(el) {
  const lc = S.data.local || {};
  el.innerHTML = `<div class="card" id="conn"></div><form class="card" id="lcf" style="display:flex;flex-direction:column;gap:12px;max-width:760px">
    <h2>Ortak çalışma (bu bilgisayarın ayarları)</h2>
    <p class="small muted">Açılışta program önce veri klasöründeki sunucu kaydına (sunucu.json), sonra son bilinen adrese, sonra ağ taramasına bakar. Sunucu bulursa ona bağlanır; bulamazsa kendisi sunucu olur.</p>
    <label class="f">Veri klasörü (ortak ağ klasörü önerilir)<input name="veriKlasoru" value="${h(lc.veriKlasoruAktif || lc.veriKlasoru || '')}"></label>
    <p class="small muted">Yeni klasörde veri varsa ona katılınır; yoksa mevcut veri oraya taşınır.</p>
    <label class="f" style="max-width:300px">Rol<select name="rol"><option value="otomatik" ${lc.rol === 'otomatik' ? 'selected' : ''}>Otomatik (bul, yoksa sunucu ol)</option><option value="sunucu" ${lc.rol === 'sunucu' ? 'selected' : ''}>Her zaman sunucu (sabit sunucu bilgisayarı)</option><option value="istemci" ${lc.rol === 'istemci' ? 'selected' : ''}>Her zaman istemci</option></select></label>
    <label class="f">Sabit sunucu adresi (istemci rolü için, ör. http://192.168.1.20:4780)<input name="sabitSunucu" value="${h(lc.sabitSunucu || '')}"></label>
    <label class="f" style="max-width:200px">Port<input type="number" name="port" value="${h(lc.port || 4780)}"></label>
    <div><button class="btn pri">Kaydet</button></div></form>`;
  renderConn($('#conn'));
  $('#lcf').onsubmit = async (e) => { e.preventDefault(); try { const r = await api('PUT', '/api/yerel-ayarlar', formVals(e.target)); toast(r.tasindi === 'katildi' ? 'Ortak klasördeki veriye katılındı. Gerekirse tekrar giriş yapın.' : r.tasindi === 'tasindi' ? 'Veri yeni klasöre taşındı' : 'Kaydedildi', 'ok'); if (r.yenidenBaslat) toast('Rol/port değişikliği programı yeniden başlatınca geçerli olur'); await load(); } catch (err) { fail(err); } };
}

async function adminBackup(el) {
  const r = await api('GET', '/api/yedekler');
  el.innerHTML = `<div class="card"><h2>Yedek</h2><p class="small muted">Günlük otomatik yedek: ${h(S.data.settings.gunlukYedekSaat)} sonrası, klasör: <span class="mono">${h(r.klasor)}</span></p>
    <div class="row"><a class="btn pri" href="/api/yedek/indir">⤓ Yedek indir</a><button class="btn" id="bk-now">Sunucuda yedek al</button><label class="btn">⤒ Yedekten geri yükle<input type="file" id="bk-file" accept=".gz,.json" hidden></label></div>
    <h3>Sunucudaki yedekler</h3>${tbl('yedekler', [{ k: 'ad', h: 'Dosya', cls: 'mono' }, { k: 'tarih', h: 'Tarih', f: (b) => dt(b.tarih) }, { k: 'boyut', h: 'Boyut', num: 1, f: (b) => `${n(Math.round(b.boyut / 1024))} KB` }, { k: 'x', h: '', f: (b) => `<button class="btn sm" data-restore="${h(b.ad)}">Geri yükle</button>` }], r.yedekler, { noTools: true })}</div>
    <div class="card" style="border-color:#f3b5ae"><h2 style="color:var(--bad)">Sistemi sıfırla</h2>
      <p class="small">Sıfırlamadan önce otomatik yedek alınır. <b>Operasyon verisi</b>: satırlar, stok, hareketler, emirler, sevkiyatlar, dosyalar silinir; kullanıcılar ve ayarlar kalır. <b>Her şey</b>: kullanıcılar dahil her şey silinir, ilk yönetici kurulumuna dönülür.</p>
      <form id="rf" class="row"><label class="f">Tür<select name="mode"><option value="operasyon">Operasyon verisi</option><option value="hepsi">Her şey</option></select></label><label class="f">Onay için SIFIRLA yazın<input name="confirm" autocomplete="off"></label><label class="f">Şifreniz<input type="password" name="password" autocomplete="current-password"></label><button class="btn danger">Sıfırla</button></form></div>`;
  const restore = async (fn) => { if (!(await confirmBox('Geri yükle', 'Mevcut veri, geri yüklemeden önce otomatik yedeklenecek ve seçilen yedekle değiştirilecek. Devam edilsin mi?', 'Geri yükle', 'danger'))) return; const x = await fn(); toast(`Geri yüklendi (${dt(x.sonuc.yedekTarihi)}, ${x.sonuc.satir} satır)`, 'ok'); S.data = null; await render(); };
  $('#bk-now').onclick = async () => { try { const x = await api('POST', '/api/yedek/al'); toast(`Yedek alındı: ${x.dosya}`, 'ok'); adminBackup(el); } catch (e) { fail(e); } };
  $('#bk-file').onchange = (e) => { const f = e.target.files[0]; if (f) restore(() => api('POST', '/api/yedek/geri-yukle', f, { headers: { 'Content-Type': 'application/octet-stream' } })).catch(fail); };
  el.querySelectorAll('[data-restore]').forEach((b) => { b.onclick = () => restore(() => api('POST', `/api/yedek/${encodeURIComponent(b.dataset.restore)}/geri-yukle`)).catch(fail); });
  $('#rf').onsubmit = async (e) => {
    e.preventDefault(); const v = formVals(e.target);
    if (v.confirm !== 'SIFIRLA') return toast('Onay için büyük harflerle SIFIRLA yazın', 'err');
    try { const x = await api('POST', '/api/sifirla', v); toast(`Sıfırlandı. Önceki durum yedeklendi: ${x.sonuc.oncekiYedek}`, 'ok'); S.data = null; S.status = null; if (v.mode === 'hepsi') S.user = null; await render(); } catch (err) { fail(err); }
  };
}

// --- Kurulum sihirbazi
SCREENS.kurulum = (arg) => {
  if (!can('yonetici')) return '<div class="errbox">Kurulumu yalnızca yönetici yapabilir.</div>';
  const step = +(arg[0] || 1);
  const names = ['Klasörler', 'Genel görünüm', 'Stok tablosu', 'Sipariş PDF’leri', 'Bitti'];
  const steps = `<div class="steps">${names.map((x, i) => `<span class="${i + 1 === step ? 'on' : i + 1 < step ? 'done' : ''}">${i + 1}. ${x}</span>`).join('')}</div>`;
  const lc = S.data.local || {};
  const nav = (prev, next, nextLabel = 'İleri →') => `<div class="row" style="margin-top:14px">${prev ? `<a class="btn" href="#/kurulum/${prev}">← Geri</a>` : ''}<span class="grow"></span><a class="btn" href="#" data-act="wiz-skip">Sihirbazı atla</a>${next ? `<a class="btn pri" href="#/kurulum/${next}">${nextLabel}</a>` : ''}</div>`;
  const body = {
    1: `<h2>1. Klasörler</h2><p class="small">Ortak çalışma için <b>veri klasörünü</b> ortak ağ klasörüne koyun (ör. <span class="mono">\\\\SUNUCU\\Ortak\\FKT-Takip\\veri</span>). <b>İzlenen klasör</b>e konan genel görünüm, stok ve PDF dosyaları her dakika kendiliğinden işlenir.</p>
      <form id="wz1" style="display:flex;flex-direction:column;gap:10px"><label class="f">Veri klasörü<input name="veriKlasoru" value="${h(lc.veriKlasoruAktif || lc.veriKlasoru || '')}"></label><label class="f">İzlenen klasör (boş bırakılabilir)<input name="izlenenKlasor" value="${h(S.data.settings.izlenenKlasor)}"></label><div><button class="btn pri">Kaydet ve ilerle →</button></div></form>${nav(0, 0)}`,
    2: `<h2>2. Genel görünüm (ERP dökümü)</h2><p class="small">Ör. “ÇELİKLER 12B 17.11.2026.xlsx”. Dosya adındaki tarih, hangi dosyanın daha yeni olduğunu belirler.</p><div class="drop"><button class="btn pri" data-act="pick-file" data-key="wiz2" data-out="wz-res" data-tur="gg" data-accept=".xlsx,.xlsm">Genel görünüm dosyası seç</button></div><div id="wz-res">${uploadHtml(S.uploads.wiz2)}</div>${nav(1, 3)}`,
    3: `<h2>3. Stok tablosu (bir kez)</h2><p class="small">DEPO sütunu <b>malzeme kodu bazında toplanır</b> ve başlangıç stoğu yapılır (Evrak No–tarih eşleşmesi kullanılmaz).</p><div class="drop"><button class="btn pri" data-act="pick-file" data-key="wiz3" data-out="wz-res" data-tur="stok" data-mod="baslangic" data-accept=".xlsx,.xlsm">Stok tablosu seç</button></div><div id="wz-res">${uploadHtml(S.uploads.wiz3)}</div>${nav(2, 4)}`,
    4: `<h2>4. Sipariş mektubu PDF’leri</h2><p class="small">Birden fazla seçebilirsiniz. Genel görünümde olan siparişler fiyat, resim no ve revizyonla zenginleşir; olmayanlar “genel görünümde yok” etiketiyle eklenir.</p><div class="drop"><button class="btn pri" data-act="pick-file" data-key="wiz4" data-out="wz-res" data-tur="pdf" data-multi="1" data-accept=".pdf">PDF’leri seç</button></div><div id="wz-res">${uploadHtml(S.uploads.wiz4)}</div>${nav(3, 5, 'Bitir →')}`,
    5: `<h2>Kurulum tamam</h2><div class="okbox">Sistem hazır. ${n(S.data.summary.acik)} açık satır, ${n(Object.keys(S.data.stock).length)} malzemede stok var.</div><p class="small">Ekip arkadaşlarınızı <a href="#/yonetim/kullanicilar">Yönetim → Kullanıcılar</a> ekranından ekleyin. Telefonla bağlanmak için <a href="#/yonetim/baglanti">QR kodu</a> kullanın.</p><div class="row"><button class="btn pri" data-act="wiz-done">Özete git</button></div>`,
  }[step];
  return `<div class="card" style="max-width:860px">${steps}${body}</div>`;
};
SCREENS.kurulum.after = (arg) => {
  const step = +(arg[0] || 1);
  if (step === 1) $('#wz1').onsubmit = async (e) => { e.preventDefault(); const v = formVals(e.target); try { await api('PUT', '/api/yerel-ayarlar', { veriKlasoru: v.veriKlasoru }); await api('PUT', '/api/ayarlar', { izlenenKlasor: v.izlenenKlasor }); await load(); location.hash = '#/kurulum/2'; } catch (err) { fail(err); } };
  if (step === 5) api('PUT', '/api/ayarlar', { kurulumTamam: true }).catch(() => {});
};

// ------------------------------------------------------------------ Olaylar (delegasyon)
document.addEventListener('click', async (e) => {
  const th = e.target.closest('th[data-sort]');
  if (th) { const st = S.tables[th.dataset.tbl]; if (st.sort === th.dataset.sort) st.dir *= -1; else { st.sort = th.dataset.sort; st.dir = 1; } return rerenderTable(); }
  const a = e.target.closest('[data-act]');
  if (!a) return;
  const act = a.dataset.act;
  if (a.tagName === 'A' || act !== 'takip') { if (!['satir-filtre', 'takip'].includes(act)) e.preventDefault(); }
  try {
    if (act === 'pick-file') { const gi = $('#global-file'); S.pick = { key: a.dataset.key, out: a.dataset.out, tur: a.dataset.tur, mod: a.dataset.mod }; gi.multiple = !!a.dataset.multi; gi.accept = a.dataset.accept || ''; gi.click(); }
    else if (act === 'menu') { $('#side').classList.toggle('open'); $('#scrim').classList.toggle('on'); }
    else if (act === 'logout') { await api('POST', '/api/cikis'); S.user = null; S.data = null; if (S.es) S.es.close(); clearInterval(presenceTimer); presenceTimer = null; render(); }
    else if (act === 'excel') location.href = '/api/disari/excel';
    else if (act === 'more') { S.tables[a.dataset.tbl].limit += 500; rerenderTable(); }
    else if (act === 'who') { const on = S.data.online || []; modal('Çevrimiçi kişiler', on.map((p) => `<div class="row" style="align-items:center"><span class="avatar">${h(initials(p.name))}</span><div><b>${h(p.name)}</b> <span class="muted small">(${h(p.username)}, ${h(p.cihaz || '')})</span><br><span class="small">Ekran: ${h(TITLES[p.screen] || p.screen)}${p.editing ? ' · düzenliyor' : ''}</span></div></div>`).join('') || 'Kimse yok', [{ t: 'Kapat' }]); }
    else if (act === 'satir-detay') lineDetail(a.dataset.id);
    else if (act === 'not') openNote(a.dataset.id);
    else if (act === 'emir-ac') openProdOrder(a.dataset.kod, a.dataset.qty, a.dataset.due, a.dataset.line);
    else if (act === 'emir-durum') { if (a.dataset.s === 'IPTAL' && !(await confirmBox('Emri iptal et', 'Emir iptal edilecek. Emin misiniz?', 'İptal et', 'danger'))) return; await api('POST', `/api/emir/${a.dataset.id}/durum`, { status: a.dataset.s }); toast('Durum güncellendi', 'ok'); }
    else if (act === 'uretim-gir') { const o = S.data.prodOrders.find((x) => x.id === a.dataset.id); await modal(`Üretim girişi — ${o.no}`, `<p class="small">${h(o.kod)} ${h(o.ad)} · Kalan ${n(o.qty - o.produced)}</p><label class="f">Üretilen miktar (kısmi olabilir)<input name="qty" type="number" min="1" step="any" value="${o.qty - o.produced}" required></label><label class="f">Not<input name="note"></label><p class="small muted">Girilen miktar stoğa eklenir. Emir miktarına ulaşınca emir Tamamlandı olur.</p>`, [{ t: 'Vazgeç', v: null }, { t: 'Stoğa ekle', cls: 'pri', run: async (b) => { await api('POST', `/api/emir/${o.id}/uretim`, formVals(b)); toast('Üretim girişi stoğa eklendi', 'ok'); } }]); }
    else if (act === 'sevk-yeni') newShipment();
    else if (act === 'sevk-iptal') { if (await confirmBox('Sevkiyatı iptal et', 'Sevkiyat iptal edilecek; düşülen stok geri eklenecek. Emin misiniz?', 'İptal et', 'danger')) { await api('POST', `/api/sevkiyat/${a.dataset.id}/iptal`); toast('Sevkiyat iptal edildi', 'ok'); } }
    else if (act === 'etiket') printLabels(a.dataset.id);
    else if (act === 'stok-hareket') stockMove(a.dataset.t);
    else if (act === 'tara') { const r = await api('POST', '/api/tara'); toast(r.hata ? r.hata : `${r.dosya} dosya bulundu, ${r.islenen} işlendi`, r.hata ? 'err' : 'ok'); }
    else if (act === 'stok-onay') { const r = await api('POST', `/api/dosya/${a.dataset.id}/isle`, { mod: a.dataset.mod }); toast(`${r.file.name}: ${summ(r.file)}`, 'ok'); }
    else if (act === 'kayit-excel') { const q = new URLSearchParams(Object.entries(formVals($('#kf'))).filter(([, v]) => v)); location.href = '/api/islem-kaydi/excel?' + q; }
    else if (act === 'wiz-skip') { S._wizardSkipped = true; await api('PUT', '/api/ayarlar', { kurulumTamam: true }); location.hash = '#/ozet'; }
    else if (act === 'wiz-done') { S._wizardSkipped = true; await load(); location.hash = '#/ozet'; }
  } catch (err) { fail(err); }
});
document.addEventListener('change', async (e) => {
  const t = e.target;
  if (t.id === 'global-file') { const o = S.pick || {}; const files = Array.from(t.files); t.value = ''; await uploadFiles(files, $('#' + o.out), o); return; }
  if (t.dataset.act === 'satir-filtre') { location.hash = '#/satirlar/' + encodeURIComponent(t.value); return; }
  if (t.dataset.act === 'takip') { const l = lineById(t.dataset.id); setEditing(null); await editField(l.id, 'takip', t.value, (l.fieldMeta.takip || {}).rev || 0, false); }
});
document.addEventListener('focusin', (e) => { const t = e.target; if (t.dataset && t.dataset.act === 'takip') setEditing(t.dataset.id, 'takip'); });
document.addEventListener('input', (e) => { const t = e.target; if (t.classList.contains('tbl-q')) { S.tables[t.dataset.tbl].q = t.value; S.tables[t.dataset.tbl].limit = 200; rerenderTable(); } });
function rerenderTable() { renderScreen(); }
window.addEventListener('hashchange', () => { $('#side') && $('#side').classList.remove('open'); $('#scrim') && $('#scrim').classList.remove('on'); if (S.user) { renderScreen(); heartbeat(); } });
window.addEventListener('afterprint', () => { $('#print-area').innerHTML = ''; });
render();
