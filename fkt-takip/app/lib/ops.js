'use strict';
const { id, round, today, normCode } = require('./util');
const { compute, fifoSort, openQty, stockByCode, ACTIVE_PROD } = require('./engine');

class OpError extends Error { constructor(msg, status = 400, extra) { super(msg); this.status = status; this.extra = extra; } }

const GG_FIELDS = ['unvan', 'kod', 'ad', 'evrakNo', 'evrakTarihi', 'istenen', 'teslim', 'birim', 'siparis', 'gelen', 'kalan'];

function touchMaterial(state, kod, ad, extra = {}) {
  state.materials[kod] = state.materials[kod] || { kod, ad: '' };
  if (ad && !state.materials[kod].ad) state.materials[kod].ad = ad;
  Object.assign(state.materials[kod], Object.fromEntries(Object.entries(extra).filter(([, v]) => v)));
}

function addMove(store, user, kod, qty, type, ref, note, extra = {}) {
  if (!qty) return null;
  const m = { id: id('h'), at: new Date().toISOString(), by: user ? user.username : 'sistem', kod, qty: round(qty), type, ref: ref || '', note: note || '', ...extra };
  store.state.moves.push(m);
  return m;
}

function newLine(state, data) {
  state.counters.line = (state.counters.line || 0) + 1;
  return {
    id: id('s'), seq: state.counters.line, createdAt: new Date().toISOString(),
    unvan: '', kod: '', ad: '', evrakNo: '', evrakTarihi: null, istenen: null, teslim: null, birim: '',
    siparis: 0, gelen: 0, kalan: 0, inGG: false, source: 'gg', closed: false, closeReason: '', closedAt: null,
    ongoru: false, pdf: null, pendingManual: 0, shippedManual: 0, takip: '', not: '', fieldMeta: {}, version: 1,
    updatedBy: null, updatedAt: null, ggOrder: null, ...data,
  };
}

/** Coklu gecisli eslestirme: once tam (tarih+miktar), sonra tarih, sonra miktar, sonra herhangi */
function matchPasses(cands, item, keyDate, keyQty, used) {
  const free = cands.filter((c) => !used.has(c.id));
  const tests = [
    (c) => c.istenen === item[keyDate] && c.siparis === item[keyQty],
    (c) => c.istenen === item[keyDate],
    (c) => c.siparis === item[keyQty],
    () => true,
  ];
  for (const t of tests) {
    const hit = free.filter(t).sort(fifoSort)[0];
    if (hit) return hit;
  }
  return null;
}

// ---------------------------------------------------------------- Genel gorunum
function importGG(store, user, rows, meta) {
  const st = store.state;
  const fileDate = meta.fileDate;
  if (st.gg.lastDate && fileDate && fileDate < st.gg.lastDate) {
    return { skipped: true, reason: `Daha eski tarihli dosya (${fileDate}); en son işlenen ${st.gg.lastDate}` };
  }
  const first = !st.gg.lastDate && !st.gg.importCount;
  const rule = st.settings.stokDusumKurali !== false;
  const before = compute(st);
  const res = { eklenen: 0, guncellenen: 0, kapanan: 0, yenidenAcilan: 0, cikan: 0, pdfBirlesen: 0, gelenDusum: 0, cikanDusum: 0, netlenenElle: 0, toplamSatir: rows.length, ilkYukleme: first };
  const ggLines = st.lines.filter((l) => l.inGG);
  const byKey = {};
  for (const l of ggLines) (byKey[l.evrakNo + '|' + l.kod] = byKey[l.evrakNo + '|' + l.kod] || []).push(l);
  const pdfOnly = {};
  for (const l of st.lines.filter((x) => !x.inGG && x.source === 'pdf' && !x.closed && !x.removedFromGG)) (pdfOnly[l.evrakNo + '|' + l.kod] = pdfOnly[l.evrakNo + '|' + l.kod] || []).push(l);
  const used = new Set();
  const now = new Date().toISOString();

  rows.forEach((r, idx) => {
    touchMaterial(st, r.kod, r.ad);
    const key = r.evrakNo + '|' + r.kod;
    let line = matchPasses(byKey[key] || [], r, 'istenen', 'siparis', used);
    let merged = false;
    if (!line) { line = matchPasses(pdfOnly[key] || [], r, 'istenen', 'siparis', used); merged = !!line; }
    if (line) {
      used.add(line.id);
      const delta = round(r.gelen - (line.gelen || 0));
      if (merged && delta > 0 && line.pendingManual) {
        // PDF'ten gelen satir ERP'ye ilk kez dustu: elle sevkiyatla netle, fazlasini dusme (temel deger)
        const net = Math.min(delta, line.pendingManual);
        line.pendingManual = round(line.pendingManual - net); res.netlenenElle = round(res.netlenenElle + net);
      } else if (!first && delta > 0 && line.inGG) {
        const net = Math.min(delta, line.pendingManual || 0);
        line.pendingManual = round((line.pendingManual || 0) - net);
        res.netlenenElle = round(res.netlenenElle + net);
        const ded = round(delta - net);
        if (ded > 0 && rule) {
          addMove(store, user, r.kod, -ded, 'GG_GELEN', `${r.evrakNo}`, `Gelen miktar ${line.gelen} → ${r.gelen} (${meta.fileName})`, { lineId: line.id });
          res.gelenDusum = round(res.gelenDusum + ded);
        }
      }
      const changed = GG_FIELDS.some((f) => line[f] !== r[f]);
      for (const f of GG_FIELDS) line[f] = r[f];
      if (merged) { line.inGG = true; res.pdfBirlesen++; }
      line.ggOrder = idx; line.ggFile = meta.fileName;
      if (r.kalan <= 0 && !line.closed) { closeLine(line, 'TESLİM ALINDI', now); res.kapanan++; }
      else if (r.kalan > 0 && line.closed && (line.closeReason === 'TESLİM ALINDI' || line.closeReason === 'LİSTEDEN ÇIKTI')) { line.closed = false; line.closeReason = ''; line.closedAt = null; res.yenidenAcilan++; }
      if (changed || merged) { line.version++; line.updatedAt = now; line.updatedBy = 'ERP'; res.guncellenen++; }
    } else {
      const nl = newLine(st, { ...pick(r, GG_FIELDS), inGG: true, source: 'gg', ggOrder: idx, ggFile: meta.fileName });
      if (r.kalan <= 0) closeLine(nl, 'TESLİM ALINDI', now);
      st.lines.push(nl); used.add(nl.id); res.eklenen++;
    }
  });

  // Listeden cikan satirlar
  for (const l of ggLines) {
    if (used.has(l.id)) continue;
    l.inGG = false; l.removedFromGG = now; l.ggOrder = null;
    if (!l.closed) {
      const alloc = (before.D[l.id] && before.D[l.id].stoktan) || 0;
      if (alloc > 0 && rule) {
        addMove(store, user, l.kod, -alloc, 'GG_CIKAN', l.evrakNo, `Genel görünümden çıktı; ayrılmış stok düşüldü (${meta.fileName})`, { lineId: l.id });
        res.cikanDusum = round(res.cikanDusum + alloc);
      }
      l.pendingManual = 0;
      closeLine(l, 'LİSTEDEN ÇIKTI', now);
      l.version++;
      res.cikan++;
    }
  }
  st.gg.lastDate = fileDate && (!st.gg.lastDate || fileDate > st.gg.lastDate) ? fileDate : st.gg.lastDate || fileDate;
  st.gg.lastFile = meta.fileName;
  st.gg.importCount = (st.gg.importCount || 0) + 1;
  store.log(user, 'GENEL GÖRÜNÜM YÜKLENDİ', meta.fileName, null, res, `${rows.length} satır`);
  store.changed('veri');
  return res;
}

function pick(o, keys) { const r = {}; for (const k of keys) r[k] = o[k]; return r; }
function closeLine(l, reason, now) { l.closed = true; l.closeReason = reason; l.closedAt = now || new Date().toISOString(); }

// ---------------------------------------------------------------- Stok tablosu
/** mode: 'baslangic' (ilk yukleme) | 'esitle' (sayim: stogu bu degere esitle) | 'ekle' (ustune ekle) */
function importStock(store, user, totals, meta, mode) {
  const st = store.state;
  const cur = stockByCode(st);
  const hasStock = st.moves.length > 0;
  if (!mode) mode = hasStock ? 'esitle' : 'baslangic';
  const res = { mod: mode, malzeme: totals.length, toplamDepo: 0, hareket: 0 };
  for (const t of totals) {
    touchMaterial(st, t.kod, t.ad);
    res.toplamDepo = round(res.toplamDepo + t.depo);
    let q; let type;
    if (mode === 'ekle') { q = t.depo; type = 'ELLE_GIRIS'; }
    else if (mode === 'baslangic') { q = round(t.depo - (cur[t.kod] || 0)); type = 'BASLANGIC'; }
    else { q = round(t.depo - (cur[t.kod] || 0)); type = 'SAYIM'; }
    if (q) { addMove(store, user, t.kod, q, type, meta.fileName, `${t.satir} satır DEPO toplamı ${t.depo}`); res.hareket++; }
  }
  store.log(user, 'STOK TABLOSU YÜKLENDİ', meta.fileName, null, res);
  store.changed('veri');
  return res;
}

// ---------------------------------------------------------------- PDF
function importPdf(store, user, p, meta) {
  const st = store.state;
  if (!p.siparisNo) throw new OpError(`${meta.fileName}: Sipariş No okunamadı`);
  const res = { siparisNo: p.siparisNo, satir: p.rows.length, eslesen: 0, eklenen: 0, zatenVar: 0, ongoru: p.ongoru, toplamTutuyor: p.toplamTutuyor, toplamPdf: p.toplamPdf, toplamHesap: p.toplamHesap, uyarilar: p.uyarilar };
  const now = new Date().toISOString();
  const used = new Set();
  for (const r of p.rows) {
    const pdfKey = `${p.siparisNo}|${r.pos}|${r.kod}`;
    const pdfInfo = {
      key: pdfKey, pos: r.pos, netFiyat: r.netFiyat, netToplam: r.netToplam, resimNo: r.resimNo, rvz: r.rvz, aciklama: r.aciklama,
      miktar: r.miktar, istenen: r.istenen, dosya: meta.fileName, siparisTarihi: p.siparisTarihi, sevkTarihi: p.sevkTarihi,
      ilgiliKisi: p.ilgiliKisi, tedarikci: p.tedarikci, ongoru: p.ongoru, sayfa: r.sayfa,
    };
    touchMaterial(st, r.kod, r.ad, { resimNo: r.resimNo, rvz: r.rvz, netFiyat: r.netFiyat });
    const existing = st.lines.find((l) => l.pdf && l.pdf.key === pdfKey);
    if (existing) {
      existing.pdf = pdfInfo; used.add(existing.id); res.zatenVar++;
      if (existing.source === 'pdf' && !existing.inGG && !existing.closed) {
        existing.siparis = r.miktar; existing.kalan = round(r.miktar - (existing.gelen || 0)); existing.istenen = r.istenen; existing.ongoru = p.ongoru;
      }
      continue;
    }
    const cands = st.lines.filter((l) => l.inGG && l.evrakNo === p.siparisNo && l.kod === r.kod && !l.pdf);
    const hit = matchPasses(cands, { istenen: r.istenen, siparis: r.miktar }, 'istenen', 'siparis', used);
    if (hit) {
      hit.pdf = pdfInfo; hit.version++; hit.updatedAt = now; hit.updatedBy = 'PDF'; used.add(hit.id); res.eslesen++;
      if (p.ongoru) hit.ongoruPdf = true;
    } else {
      const nl = newLine(st, {
        unvan: p.tedarikci, kod: r.kod, ad: r.ad, evrakNo: p.siparisNo, evrakTarihi: p.siparisTarihi, istenen: r.istenen,
        birim: r.birim, siparis: r.miktar, gelen: 0, kalan: r.miktar, inGG: false, source: 'pdf', ongoru: !!p.ongoru, pdf: pdfInfo,
      });
      st.lines.push(nl); used.add(nl.id); res.eklenen++;
    }
  }
  store.log(user, 'PDF YÜKLENDİ', meta.fileName, null, { siparisNo: res.siparisNo, satir: res.satir, eslesen: res.eslesen, eklenen: res.eklenen, zatenVar: res.zatenVar });
  store.changed('veri');
  return res;
}

// ---------------------------------------------------------------- Stok hareketleri (elle)
function manualStock(store, user, { kod, qty, type, note }) {
  kod = normCode(kod); qty = Number(qty);
  if (!kod) throw new OpError('Malzeme kodu gerekli');
  if (!qty || isNaN(qty)) throw new OpError('Miktar gerekli');
  const st = store.state;
  const types = { ELLE_GIRIS: 1, SAYIM: 1, ELLE_CIKIS: 1 };
  if (!types[type]) throw new OpError('Geçersiz hareket türü');
  let q = qty;
  const cur = stockByCode(st)[kod] || 0;
  if (type === 'SAYIM') q = round(qty - cur);
  if (type === 'ELLE_CIKIS') q = -Math.abs(qty);
  if (type === 'ELLE_GIRIS' && qty < 0) throw new OpError('Giriş miktarı pozitif olmalı');
  touchMaterial(st, kod, '');
  const m = addMove(store, user, kod, q, type, '', note);
  store.log(user, 'STOK HAREKETİ', kod, { stok: cur }, { stok: round(cur + q) }, `${type} ${q}${note ? ' — ' + note : ''}`);
  store.changed('veri');
  return m;
}

// ---------------------------------------------------------------- Sevkiyat
function createShipment(store, user, body) {
  const st = store.state;
  const kod = normCode(body.kod);
  const qty = round(Number(body.qty));
  const koliAdet = Math.max(1, parseInt(body.koliAdet || 1, 10));
  const koliIci = Number(body.koliIci || 0) || Math.ceil(qty / koliAdet);
  const irsaliye = String(body.irsaliye || '').trim();
  if (!kod) throw new OpError('Malzeme kodu gerekli');
  if (!(qty > 0)) throw new OpError('Miktar 0’dan büyük olmalı');
  if (koliIci * (koliAdet - 1) >= qty || koliIci * koliAdet < qty) throw new OpError(`Koli bilgisi miktarla uyuşmuyor: ${koliAdet} koli × ${koliIci} = ${koliAdet * koliIci}, miktar ${qty}`);
  const dup = st.shipments.find((s) => !s.iptal && irsaliye && s.irsaliye === irsaliye && s.kod === kod);
  if (dup && !body.tekrarOnay) throw new OpError(`Bu irsaliye (${irsaliye}) ile bu malzeme zaten ${dup.no} numarasıyla işlenmiş. Aynı sevkiyat iki kez düşülmez.`, 409, { duplicate: dup.no });
  // FIFO: en erken termindeki acik siparise isle
  const lines = st.lines.filter((l) => !l.closed && !l.ongoru && l.kod === kod).sort(fifoSort);
  let left = qty;
  const allocations = [];
  for (const l of lines) {
    if (left <= 0) break;
    const a = Math.min(left, openQty(l));
    if (a <= 0) continue;
    allocations.push({ lineId: l.id, evrakNo: l.evrakNo, istenen: l.istenen, qty: a, pos: l.pdf ? l.pdf.pos : null });
    l.pendingManual = round((l.pendingManual || 0) + a);
    l.shippedManual = round((l.shippedManual || 0) + a);
    l.version++; l.updatedAt = new Date().toISOString(); l.updatedBy = user.username;
    left = round(left - a);
  }
  if (left > 0) allocations.push({ lineId: null, evrakNo: '(açık sipariş yok)', istenen: null, qty: left });
  st.counters.ship = (st.counters.ship || 0) + 1;
  const mat = st.materials[kod] || {};
  const firstLine = lines[0];
  const ship = {
    id: id('v'), no: `SV-${new Date().getFullYear()}-${String(st.counters.ship).padStart(4, '0')}`, at: new Date().toISOString(), tarih: body.tarih || today(),
    by: user.username, byName: user.name, kod, ad: mat.ad || (firstLine && firstLine.ad) || '', qty, irsaliye, koliAdet, koliIci,
    resimNo: (firstLine && firstLine.pdf && firstLine.pdf.resimNo) || mat.resimNo || '', rvz: (firstLine && firstLine.pdf && firstLine.pdf.rvz) || mat.rvz || '',
    allocations, not: body.not || '', iptal: false, stokDusuldu: st.settings.stokDusumKurali !== false,
  };
  st.shipments.push(ship);
  if (ship.stokDusuldu) addMove(store, user, kod, -qty, 'SEVKIYAT', ship.no, `İrsaliye ${irsaliye || '-'}`, { shipId: ship.id });
  store.log(user, 'SEVKİYAT', ship.no, null, { kod, qty, irsaliye, dagilim: allocations.map((a) => `${a.evrakNo}:${a.qty}`).join(', ') });
  store.changed('veri');
  return ship;
}

function cancelShipment(store, user, shipId) {
  const st = store.state;
  const s = st.shipments.find((x) => x.id === shipId);
  if (!s) throw new OpError('Sevkiyat bulunamadı', 404);
  if (s.iptal) throw new OpError('Sevkiyat zaten iptal');
  for (const a of s.allocations) {
    const l = st.lines.find((x) => x.id === a.lineId);
    if (l) { l.pendingManual = Math.max(0, round((l.pendingManual || 0) - a.qty)); l.shippedManual = Math.max(0, round((l.shippedManual || 0) - a.qty)); l.version++; }
  }
  if (s.stokDusuldu) addMove(store, user, s.kod, s.qty, 'SEVKIYAT_IPTAL', s.no, 'Sevkiyat iptali', { shipId: s.id });
  s.iptal = true; s.iptalBy = user.username; s.iptalAt = new Date().toISOString();
  store.log(user, 'SEVKİYAT İPTAL', s.no, { iptal: false }, { iptal: true });
  store.changed('veri');
  return s;
}

// ---------------------------------------------------------------- Uretim emirleri
const NEXT = { PLANLANDI: ['URETIMDE', 'IPTAL'], URETIMDE: ['TAMAMLANDI', 'IPTAL', 'PLANLANDI'], TAMAMLANDI: [], IPTAL: [] };

function createProdOrder(store, user, body) {
  const st = store.state;
  const kod = normCode(body.kod);
  const qty = round(Number(body.qty));
  if (!kod || !(qty > 0)) throw new OpError('Malzeme ve pozitif miktar gerekli');
  st.counters.prod = (st.counters.prod || 0) + 1;
  const o = {
    id: id('e'), no: `UE-${new Date().getFullYear()}-${String(st.counters.prod).padStart(4, '0')}`, kod, ad: (st.materials[kod] || {}).ad || '', qty, produced: 0,
    status: 'PLANLANDI', due: body.due || null, note: body.note || '', lineIds: body.lineIds || [], createdAt: new Date().toISOString(), createdBy: user.username,
    history: [{ at: new Date().toISOString(), by: user.username, action: 'OLUŞTURULDU', to: 'PLANLANDI', qty }],
  };
  st.prodOrders.push(o);
  store.log(user, 'ÜRETİM EMRİ AÇILDI', o.no, null, { kod, qty, due: o.due });
  store.changed('veri');
  return o;
}

function setProdStatus(store, user, oid, status, note) {
  const o = store.state.prodOrders.find((x) => x.id === oid);
  if (!o) throw new OpError('Emir bulunamadı', 404);
  if (!NEXT[o.status].includes(status)) throw new OpError(`${o.status} → ${status} geçişi yapılamaz`);
  const from = o.status; o.status = status;
  o.history.push({ at: new Date().toISOString(), by: user.username, action: 'DURUM', from, to: status, note: note || '' });
  store.log(user, 'ÜRETİM EMRİ DURUM', o.no, { durum: from }, { durum: status }, note);
  store.changed('veri');
  return o;
}

function addProduction(store, user, oid, qty, note) {
  const o = store.state.prodOrders.find((x) => x.id === oid);
  if (!o) throw new OpError('Emir bulunamadı', 404);
  qty = round(Number(qty));
  if (!(qty > 0)) throw new OpError('Üretim miktarı pozitif olmalı');
  if (!ACTIVE_PROD.includes(o.status)) throw new OpError(`${o.status} durumundaki emre üretim girilemez`);
  const before = o.produced;
  if (o.status === 'PLANLANDI') { o.status = 'URETIMDE'; o.history.push({ at: new Date().toISOString(), by: user.username, action: 'DURUM', from: 'PLANLANDI', to: 'URETIMDE' }); }
  o.produced = round(o.produced + qty);
  addMove(store, user, o.kod, qty, 'URETIM', o.no, note || 'Üretim girişi', { prodId: o.id });
  o.history.push({ at: new Date().toISOString(), by: user.username, action: 'ÜRETİM GİRİŞİ', qty, note: note || '' });
  if (o.produced >= o.qty) { o.history.push({ at: new Date().toISOString(), by: user.username, action: 'DURUM', from: o.status, to: 'TAMAMLANDI' }); o.status = 'TAMAMLANDI'; }
  store.log(user, 'ÜRETİM GİRİŞİ', o.no, { uretilen: before }, { uretilen: o.produced }, `+${qty} ${o.kod}`);
  store.changed('veri');
  return o;
}

// ---------------------------------------------------------------- Satir alanlari (eszamanli yazim kontrolu)
const EDITABLE = { takip: 'Takip durumu', not: 'Not' };
function updateLineField(store, user, lineId, field, value, baseRev, force) {
  if (!EDITABLE[field]) throw new OpError('Bu alan düzenlenemez');
  const l = store.state.lines.find((x) => x.id === lineId);
  if (!l) throw new OpError('Satır bulunamadı', 404);
  const meta = l.fieldMeta[field] || { rev: 0 };
  if (!force && Number(baseRev || 0) !== meta.rev) {
    throw new OpError(`Çakışma: "${EDITABLE[field]}" alanı siz düzenlerken ${meta.byName || meta.by} tarafından değiştirildi.`, 409, { conflict: true, current: l[field], by: meta.by, byName: meta.byName, at: meta.at, rev: meta.rev });
  }
  const before = l[field];
  l[field] = String(value ?? '').slice(0, 2000);
  l.fieldMeta[field] = { rev: meta.rev + 1, by: user.username, byName: user.name, at: new Date().toISOString() };
  l.version++; l.updatedBy = user.username; l.updatedByName = user.name; l.updatedAt = l.fieldMeta[field].at;
  store.log(user, 'SATIR GÜNCELLENDİ', `${l.evrakNo} / ${l.kod}`, { [field]: before }, { [field]: l[field] }, force ? 'Çakışma üzerine yazıldı' : '');
  store.changed('veri');
  return l;
}

function setLineClosed(store, user, lineId, closed, reason) {
  const l = store.state.lines.find((x) => x.id === lineId);
  if (!l) throw new OpError('Satır bulunamadı', 404);
  const before = { kapali: l.closed, neden: l.closeReason };
  if (closed) closeLine(l, reason || 'İPTAL'); else { l.closed = false; l.closeReason = ''; l.closedAt = null; }
  l.version++; l.updatedBy = user.username; l.updatedAt = new Date().toISOString();
  store.log(user, closed ? 'SATIR KAPATILDI' : 'SATIR AÇILDI', `${l.evrakNo} / ${l.kod}`, before, { kapali: l.closed, neden: l.closeReason });
  store.changed('veri');
  return l;
}

module.exports = { OpError, importGG, importStock, importPdf, manualStock, createShipment, cancelShipment, createProdOrder, setProdStatus, addProduction, updateLineField, setLineClosed, NEXT };
