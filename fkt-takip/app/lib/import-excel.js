'use strict';
const ExcelJS = require('exceljs');
const { toISODate, toNum, normHead, normCode } = require('./util');

const GG_COLS = {
  unvan: ['unvani', 'unvan', 'firmaunvani', 'tedarikci'],
  kod: ['malzemekodu', 'urunno', 'stokkodu'],
  ad: ['malzemeadi', 'urunadi', 'stokadi'],
  evrakNo: ['evrakno', 'siparisno'],
  evrakTarihi: ['evraktarihi', 'siparistarihi'],
  istenen: ['istenilenteslimtarihi', 'istenilentarih', 'istenenteslimtarihi'],
  teslim: ['teslimtarihi'],
  birim: ['birim'],
  siparis: ['siparismiktari', 'siparismiktar'],
  gelen: ['gelenmiktar', 'gelenmiktari'],
  kalan: ['kalanmiktar', 'kalanmiktari'],
};
const STOCK_COLS = {
  evrakNo: ['evrakno'],
  kod: ['malzemekodu'],
  ad: ['malzemeadi'],
  teslim: ['teslimtarihi'],
  siparis: ['siparis', 'siparismiktari'],
  depo: ['depo', 'depomiktari'],
  kalan: ['kalan', 'kalanmiktar'],
};

function cellVal(c) {
  let v = c.value;
  if (v && typeof v === 'object') {
    if (v instanceof Date) return v;
    if (v.richText) return v.richText.map((t) => t.text).join('');
    if (v.result !== undefined) return v.result;
    if (v.text !== undefined) return v.text;
  }
  return v;
}

function findHeader(ws, spec, required) {
  for (let r = 1; r <= Math.min(15, ws.rowCount); r++) {
    const row = ws.getRow(r);
    const map = {};
    row.eachCell({ includeEmpty: false }, (c, col) => {
      const h = normHead(cellVal(c));
      for (const [k, al] of Object.entries(spec)) if (map[k] == null && al.includes(h)) map[k] = col;
    });
    if (required.every((k) => map[k] != null)) return { row: r, map };
  }
  return null;
}

async function loadWorkbook(file) {
  const wb = new ExcelJS.Workbook();
  if (Buffer.isBuffer(file)) await wb.xlsx.load(file); else await wb.xlsx.readFile(file);
  return wb;
}

/** Excel dosyasinin turunu bulur: 'gg' | 'stok' | null */
async function detectType(file) {
  const wb = await loadWorkbook(file);
  for (const ws of wb.worksheets) {
    if (findHeader(ws, GG_COLS, ['kod', 'evrakNo', 'siparis', 'gelen'])) return 'gg';
    if (findHeader(ws, STOCK_COLS, ['kod', 'depo'])) return 'stok';
  }
  return null;
}

async function readGG(file) {
  const wb = await loadWorkbook(file);
  for (const ws of wb.worksheets) {
    const h = findHeader(ws, GG_COLS, ['kod', 'evrakNo', 'siparis', 'gelen']);
    if (!h) continue;
    const rows = [];
    for (let r = h.row + 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const g = (k) => (h.map[k] ? cellVal(row.getCell(h.map[k])) : null);
      const kod = normCode(g('kod'));
      const evrakNo = String(g('evrakNo') ?? '').trim();
      if (!kod || !evrakNo) continue;
      const siparis = toNum(g('siparis'));
      const gelen = toNum(g('gelen'));
      const kalanRaw = g('kalan');
      rows.push({
        unvan: String(g('unvan') ?? '').trim(),
        kod, ad: String(g('ad') ?? '').trim(), evrakNo,
        evrakTarihi: toISODate(g('evrakTarihi')),
        istenen: toISODate(g('istenen')),
        teslim: toISODate(g('teslim')),
        birim: String(g('birim') ?? '').trim(),
        siparis, gelen,
        kalan: kalanRaw == null || kalanRaw === '' ? siparis - gelen : toNum(kalanRaw),
        excelRow: r,
      });
    }
    return { sheet: ws.name, rows };
  }
  throw new Error('Genel görünüm başlıkları bulunamadı (Malzeme Kodu, Evrak No, Sipariş Miktarı, Gelen Miktar).');
}

async function readStock(file) {
  const wb = await loadWorkbook(file);
  for (const ws of wb.worksheets) {
    const h = findHeader(ws, STOCK_COLS, ['kod', 'depo']);
    if (!h) continue;
    const rows = [];
    for (let r = h.row + 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const g = (k) => (h.map[k] ? cellVal(row.getCell(h.map[k])) : null);
      const kod = normCode(g('kod'));
      if (!kod) continue;
      rows.push({ kod, ad: String(g('ad') ?? '').trim(), evrakNo: String(g('evrakNo') ?? '').trim(), depo: toNum(g('depo')), excelRow: r });
    }
    // DEPO malzeme kodu bazinda toplanir (evrak-tarih eslesmesi guvenilir degil)
    const byCode = {};
    for (const r of rows) {
      byCode[r.kod] = byCode[r.kod] || { kod: r.kod, ad: r.ad, depo: 0, satir: 0 };
      byCode[r.kod].depo += r.depo; byCode[r.kod].satir++;
      if (!byCode[r.kod].ad && r.ad) byCode[r.kod].ad = r.ad;
    }
    return { sheet: ws.name, rows, totals: Object.values(byCode) };
  }
  throw new Error('Stok tablosu başlıkları bulunamadı (Malzeme Kodu, DEPO).');
}

module.exports = { readGG, readStock, detectType, GG_COLS };
