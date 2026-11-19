'use strict';
const { today: todayFn, daysBetween, weekStart, round } = require('./util');

const ACTIVE_PROD = ['PLANLANDI', 'URETIMDE'];

function stockByCode(state) {
  const s = {};
  for (const m of state.moves) s[m.kod] = round((s[m.kod] || 0) + m.qty);
  return s;
}

/** FIFO sirasi: en erken istenen tarih, sonra evrak tarihi, sonra evrak no, sonra olusturma sirasi */
function fifoSort(a, b) {
  return (a.istenen || '9999').localeCompare(b.istenen || '9999')
    || (a.evrakTarihi || '9999').localeCompare(b.evrakTarihi || '9999')
    || String(a.evrakNo).localeCompare(String(b.evrakNo))
    || (a.seq || 0) - (b.seq || 0);
}

const isOpen = (l) => !l.closed;
const inAllocation = (l) => isOpen(l) && !l.ongoru;
/** Acik miktar: ERP kalani - ERP'nin henuz gormedigi elle sevkiyat */
const openQty = (l) => Math.max(0, round((l.kalan || 0) - (l.pendingManual || 0)));

/**
 * Tum turetilmis degerleri hesaplar.
 * Her satir icin: acik, stoktanKarsilanan, uretilecek, birikimliUretilecek, durum, stokDurum, emirde
 */
function compute(state, today = todayFn()) {
  const stock = stockByCode(state);
  const byCode = {};
  for (const l of state.lines) if (inAllocation(l)) (byCode[l.kod] = byCode[l.kod] || []).push(l);
  const prodRemain = {};
  for (const o of state.prodOrders) if (ACTIVE_PROD.includes(o.status)) prodRemain[o.kod] = round((prodRemain[o.kod] || 0) + Math.max(0, o.qty - (o.produced || 0)));

  const D = {}; // line id -> derived
  const materials = {};
  const codes = new Set([...Object.keys(byCode), ...Object.keys(stock), ...Object.keys(state.materials || {})]);
  for (const kod of codes) {
    const list = (byCode[kod] || []).slice().sort(fifoSort);
    let avail = Math.max(0, stock[kod] || 0);
    let cum = 0;
    let emirKalan = prodRemain[kod] || 0;
    const mat = {
      kod, ad: (state.materials[kod] && state.materials[kod].ad) || (list[0] && list[0].ad) || '',
      stok: stock[kod] || 0, acikSatir: list.length, acikToplam: 0, karsilanan: 0, eksik: 0,
      yetenSonSatir: null, kismiSatir: null, stokBitisTarihi: null, enEskiAcik: null, enEskiGun: null,
      emirdeKalan: prodRemain[kod] || 0, satirlar: [],
    };
    for (const l of list) {
      const acik = openQty(l);
      const fromStock = Math.min(avail, acik);
      avail = round(avail - fromStock);
      const uret = round(acik - fromStock);
      cum = round(cum + uret);
      const emirde = Math.min(emirKalan, uret);
      emirKalan = round(emirKalan - emirde);
      D[l.id] = { acik, stoktan: fromStock, uretilecek: uret, birikimli: cum, emirde, sira: mat.satirlar.length + 1 };
      mat.acikToplam = round(mat.acikToplam + acik);
      mat.karsilanan = round(mat.karsilanan + fromStock);
      mat.eksik = round(mat.eksik + uret);
      if (acik > 0 && fromStock >= acik) mat.yetenSonSatir = l.id;
      if (fromStock > 0 && fromStock < acik) mat.kismiSatir = l.id;
      if (uret > 0 && !mat.stokBitisTarihi) mat.stokBitisTarihi = l.istenen;
      mat.satirlar.push(l.id);
    }
    const oldest = list.slice().sort((a, b) => (a.evrakTarihi || '9999').localeCompare(b.evrakTarihi || '9999'))[0];
    if (oldest) { mat.enEskiAcik = oldest.id; mat.enEskiGun = oldest.evrakTarihi ? daysBetween(oldest.evrakTarihi, today) : null; }
    mat.serbestStok = avail;
    materials[kod] = mat;
  }

  for (const l of state.lines) {
    const d = D[l.id] || { acik: l.closed ? 0 : openQty(l), stoktan: 0, uretilecek: 0, birikimli: 0, emirde: 0 };
    d.kalanGun = l.istenen ? daysBetween(today, l.istenen) : null;
    if (l.closed) d.durum = 'KAPANDI';
    else if (l.ongoru) d.durum = 'ÖNGÖRÜ';
    else if (d.uretilecek <= 0) d.durum = 'HAZIR';
    else if (d.kalanGun != null && d.kalanGun < 0) d.durum = 'GECİKTİ';
    else if (d.kalanGun != null && d.kalanGun <= 7) d.durum = '7 GÜN İÇİNDE';
    else d.durum = 'BEKLİYOR';
    if (l.closed || l.ongoru) d.stokDurum = '';
    else if (d.acik <= 0 || d.stoktan >= d.acik) d.stokDurum = 'VAR';
    else if (d.stoktan > 0) d.stokDurum = 'KISMİ';
    else d.stokDurum = 'YOK';
    if (!l.closed && !l.ongoru && d.uretilecek > 0) d.planDurum = d.emirde >= d.uretilecek ? 'EMİRDE' : d.emirde > 0 ? 'KISMEN EMİRDE' : 'PLANLANMAMIŞ';
    else d.planDurum = '';
    D[l.id] = d;
  }

  // Ozet
  const open = state.lines.filter(inAllocation);
  const summary = {
    acik: open.length,
    gecikmis: open.filter((l) => D[l.id].durum === 'GECİKTİ').length,
    yediGun: open.filter((l) => D[l.id].durum === '7 GÜN İÇİNDE').length,
    hazir: open.filter((l) => D[l.id].durum === 'HAZIR').length,
    bekliyor: open.filter((l) => D[l.id].durum === 'BEKLİYOR').length,
    ggYok: state.lines.filter((l) => isOpen(l) && !l.inGG).length,
    ongoru: state.lines.filter((l) => isOpen(l) && l.ongoru).length,
    uretilecekToplam: round(open.reduce((s, l) => s + D[l.id].uretilecek, 0)),
    planlanmamis: open.filter((l) => D[l.id].planDurum === 'PLANLANMAMIŞ' || D[l.id].planDurum === 'KISMEN EMİRDE').length,
  };
  // Haftalik: istenen tarih haftasina gore stoktan karsilanan / eksik
  const weeks = {};
  for (const l of open) {
    const w = l.istenen ? (l.istenen < today ? 'GECİKMİŞ' : weekStart(l.istenen)) : 'TARİHSİZ';
    weeks[w] = weeks[w] || { hafta: w, stoktan: 0, eksik: 0, satir: 0 };
    weeks[w].stoktan = round(weeks[w].stoktan + D[l.id].stoktan);
    weeks[w].eksik = round(weeks[w].eksik + D[l.id].uretilecek);
    weeks[w].satir++;
  }
  const weekly = Object.values(weeks).sort((a, b) => (a.hafta === 'GECİKMİŞ' ? -1 : b.hafta === 'GECİKMİŞ' ? 1 : a.hafta.localeCompare(b.hafta)));
  return { D, materials, summary, weekly, stock, today };
}

module.exports = { compute, fifoSort, openQty, stockByCode, inAllocation, ACTIVE_PROD };
