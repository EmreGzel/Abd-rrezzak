'use strict';
const path = require('path');
const { pathToFileURL } = require('url');
const { toISODate, toNum, normHead, normCode, round } = require('./util');

let pdfjsP = null;
function pdfjs() {
  if (!pdfjsP) {
    // Yalnizca metin cikariyoruz; cizim (canvas) gerekmez. Bos tanimlar uyari ciktisini onler.
    for (const n of ['DOMMatrix', 'ImageData', 'Path2D']) if (!globalThis[n]) globalThis[n] = class {};
    const p = require.resolve('pdfjs-dist/legacy/build/pdf.mjs');
    const orig = { log: console.log, warn: console.warn };
    const filt = (fn) => (...a) => { if (typeof a[0] === 'string' && /^Warning: Cannot (load|polyfill)/.test(a[0])) return; fn(...a); };
    console.log = filt(orig.log); console.warn = filt(orig.warn);
    pdfjsP = import(pathToFileURL(p).href).finally(() => { setTimeout(() => { console.log = orig.log; console.warn = orig.warn; }, 2000); });
  }
  return pdfjsP;
}

// Tablo basliklari (normalize edilmis) -> alan
const HEADERS = [
  ['pos', ['pos', 'poz', 'pozisyon']],
  ['kod', ['urunno', 'malzemekodu', 'parcano']],
  ['ad', ['malzemeadi', 'urunadi']],
  ['miktar', ['miktar']],
  ['birim', ['birim']],
  ['istenen', ['istenilentarih', 'istenilenteslimtarihi', 'istenentarih']],
  ['netFiyat', ['netfiyat']],
  ['netToplam', ['nettoplam']],
  ['resimNo', ['resimno', 'cizimno']],
  ['rvz', ['rvz', 'rev', 'revizyon']],
  ['aciklama', ['aciklama']],
];

async function extractLines(data) {
  const lib = await pdfjs();
  const base = path.dirname(require.resolve('pdfjs-dist/package.json'));
  const doc = await lib.getDocument({
    data: new Uint8Array(data), useSystemFonts: false, isEvalSupported: false, disableFontFace: true, verbosity: 0,
    cMapUrl: path.join(base, 'cmaps') + path.sep, cMapPacked: true, standardFontDataUrl: path.join(base, 'standard_fonts') + path.sep,
  }).promise;
  const pages = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    const items = [];
    for (const it of tc.items) {
      if (!it.str || !it.str.trim()) continue;
      const base = { x: it.transform[4], y: it.transform[5], w: it.width, h: Math.abs(it.transform[3]) || it.height || 6 };
      // pdf.js bitisik kolonlari tek parca verebilir: kelimelere bol, x'i oransal tahmin et
      const s = it.str; const cw = s.length ? base.w / s.length : 0;
      const re = /\S+/g; let m;
      while ((m = re.exec(s))) items.push({ str: m[0], x: base.x + m.index * cw, y: base.y, w: m[0].length * cw, h: base.h });
    }
    // ayni satirdaki parcalari birlestir (y toleransi)
    items.sort((a, b) => b.y - a.y || a.x - b.x);
    const lines = [];
    for (const it of items) {
      let ln = lines.find((l) => Math.abs(l.y - it.y) <= Math.max(1.5, it.h * 0.3));
      if (!ln) { ln = { y: it.y, items: [] }; lines.push(ln); }
      ln.items.push(it);
    }
    lines.forEach((l) => l.items.sort((a, b) => a.x - b.x));
    lines.sort((a, b) => b.y - a.y);
    pages.push(lines);
  }
  await doc.destroy();
  return pages;
}

const lineText = (l) => l.items.map((i) => i.str).join(' ');

const LABEL_RE = {
  siparisno: /sipari[sş]\s*no\.?\s*:?/i,
  siparistarihi: /sipari[sş]\s*tarihi\s*:?/i,
  tedarikci: /tedarik[cç]i\s*:?/i,
  sevktarihi: /sevk\s*tarihi\s*:?/i,
  ilgilikisi: /[iİ]lgili\s*ki[sş]i\s*:?/i,
};
const ANY_LABEL = /(sipari[sş]\s*no\.?\s*:?|sipari[sş]\s*tarihi\s*:?|tedarik[cç]i\s*:?|sevk\s*tarihi\s*:?|[iİ]lgili\s*ki[sş]i\s*:?|sipari[sş]\s+[xX✓✔☒■●]?\s*[öÖo]ng[öo]r[üu])/i;

function headerValue(pages, labels) {
  for (const lines of pages) {
    for (const l of lines) {
      const t = lineText(l);
      for (const lb of labels) {
        const m = t.match(LABEL_RE[lb]);
        if (!m) continue;
        let rest = t.slice(m.index + m[0].length);
        const n = rest.search(ANY_LABEL);
        if (n >= 0) rest = rest.slice(0, n);
        rest = rest.trim();
        if (rest) return rest;
      }
    }
  }
  return '';
}

function detectOngoru(pages, fileName) {
  for (const lines of pages.slice(0, 1)) {
    for (const l of lines) {
      const sip = l.items.find((i) => normHead(i.str) === 'siparis');
      const ong = l.items.find((i) => normHead(i.str) === 'ongoru');
      if (!sip || !ong) continue;
      const marks = l.items.filter((i) => /^[xX✓✔☒■●]$/.test(i.str));
      if (!marks.length) continue;
      const m = marks[0];
      // isaret, solundaki en yakin etikete aittir
      const cands = [sip, ong].filter((c) => c.x <= m.x).sort((a, b) => b.x - a.x);
      const owner = cands[0] || [sip, ong].sort((a, b) => Math.abs(a.x - m.x) - Math.abs(b.x - m.x))[0];
      return owner === ong;
    }
  }
  return /ongoru|öngörü|forecast/i.test(fileName || '');
}

function findTableHeader(lines) {
  for (let i = 0; i < lines.length; i++) {
    const cols = {};
    const its = lines[i].items;
    for (let j = 0; j < its.length; j++) {
      for (let len = 3; len >= 1; len--) {
        if (j + len > its.length) continue;
        const n = normHead(its.slice(j, j + len).map((x) => x.str).join(''));
        const hit = HEADERS.find(([k, al]) => cols[k] == null && al.includes(n));
        if (hit) { cols[hit[0]] = its[j].x; j += len - 1; break; }
      }
    }
    if (cols.pos != null && cols.kod != null && cols.miktar != null) return { index: i, cols };
  }
  return null;
}

function assign(items, cols) {
  const order = Object.entries(cols).sort((a, b) => a[1] - b[1]);
  const out = {};
  for (const it of items) {
    const cx = it.x + Math.min(it.w, 40) / 2;
    let key = order[0][0];
    for (const [k, x] of order) if (x - 4 <= cx) key = k;
    // sola yasli metin baslangici kolonun basina denk gelir; saga yasli sayilar baslik bitimine tasar
    if (!out[key]) out[key] = [];
    out[key].push(it.str);
  }
  for (const k in out) out[k] = out[k].join(' ').trim();
  return out;
}

const isCode = (s) => !!s && /\d/.test(s) && !/\s/.test(s.trim()) && s.trim().length >= 3;
const isDate = (s) => !!s && /^\d{1,2}[./-]\d{1,2}[./-]\d{4}$/.test(s.trim());
const isNum = (s) => !!s && /^-?[\d.,]+$/.test(s.trim());

async function parseOrderPdf(data, fileName) {
  const pages = await extractLines(data);
  const res = {
    dosya: path.basename(fileName || ''),
    siparisNo: headerValue(pages, ['siparisno']),
    siparisTarihi: toISODate(headerValue(pages, ['siparistarihi'])),
    tedarikci: headerValue(pages, ['tedarikci']),
    sevkTarihi: toISODate(headerValue(pages, ['sevktarihi'])),
    ilgiliKisi: headerValue(pages, ['ilgilikisi']),
    ongoru: detectOngoru(pages, fileName),
    sayfa: pages.length,
    rows: [], toplamPdf: null, uyarilar: [],
  };
  let cols = null;
  pages.forEach((lines, pi) => {
    const h = findTableHeader(lines);
    let start;
    if (h) { cols = h.cols; start = h.index + 1; } else if (cols) { start = 0; } else return;
    let last = null; let lastY = null; let lineH = 8;
    for (let i = start; i < lines.length; i++) {
      const l = lines[i];
      const txt = normHead(lineText(l));
      if (/^(genel)?toplam/.test(txt) || l.items.some((it) => /^(genel)?toplam/.test(normHead(it.str)))) {
        const nums = l.items.filter((it) => isNum(it.str));
        if (nums.length) res.toplamPdf = toNum(nums[nums.length - 1].str);
        break;
      }
      const a = assign(l.items, cols);
      const posOk = a.pos && /^\d+$/.test(a.pos);
      if (posOk && isCode(a.kod) && isNum(a.miktar) && (isDate(a.istenen) || a.istenen == null)) {
        last = {
          pos: +a.pos, kod: normCode(a.kod), ad: a.ad || '', miktar: toNum(a.miktar), birim: a.birim || '',
          istenen: toISODate(a.istenen), netFiyat: toNum(a.netFiyat), netToplam: toNum(a.netToplam),
          resimNo: a.resimNo || '', rvz: a.rvz || '', aciklama: a.aciklama || '', sayfa: pi + 1,
        };
        res.rows.push(last);
        if (lastY != null) lineH = Math.min(lineH, Math.max(5, lastY - l.y));
        lastY = l.y;
        continue;
      }
      // Devam satiri: yalnizca ad/aciklama kolonunda metin, onceki satira yakin
      const keys = Object.keys(a);
      if (last && lastY != null && lastY - l.y <= 14 && keys.every((k) => k === 'ad' || k === 'aciklama')) {
        if (a.ad) last.ad = (last.ad + ' ' + a.ad).trim();
        if (a.aciklama) last.aciklama = (last.aciklama + ' ' + a.aciklama).trim();
        lastY = l.y;
        continue;
      }
      // tablo disina cikildi (imza, dipnot, sayfa no...)
      if (last && lastY != null && lastY - l.y > 14) break;
    }
  });
  const hesap = round(res.rows.reduce((s, r) => s + r.netToplam, 0), 2);
  res.toplamHesap = hesap;
  res.toplamTutuyor = res.toplamPdf == null ? null : Math.abs(hesap - res.toplamPdf) < 0.05;
  if (!res.siparisNo) res.uyarilar.push('Sipariş No okunamadı');
  if (!res.rows.length) res.uyarilar.push('Tabloda satır bulunamadı');
  if (res.toplamTutuyor === false) res.uyarilar.push(`Satır toplamı (${hesap}) PDF Toplam (${res.toplamPdf}) ile tutmuyor`);
  for (const r of res.rows) {
    if (r.netFiyat && r.netToplam && Math.abs(r.netFiyat * r.miktar - r.netToplam) > 0.05) res.uyarilar.push(`Pos ${r.pos}: miktar x fiyat ≠ net toplam`);
  }
  return res;
}

module.exports = { parseOrderPdf, extractLines };
