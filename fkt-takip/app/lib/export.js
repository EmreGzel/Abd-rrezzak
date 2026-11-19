'use strict';
const ExcelJS = require('exceljs');
const { compute } = require('./engine');

const HEAD_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E78' } };
const PDF_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF2CC' } };
const toDate = (iso) => (iso ? new Date(iso.slice(0, 10) + 'T00:00:00Z') : null);
const MOVE_NAMES = { BASLANGIC: 'Başlangıç stoğu', SAYIM: 'Sayım', ELLE_GIRIS: 'Elle giriş', ELLE_CIKIS: 'Elle çıkış', URETIM: 'Üretim girişi', SEVKIYAT: 'Sevkiyat', SEVKIYAT_IPTAL: 'Sevkiyat iptali', GG_GELEN: 'Gelen miktar artışı', GG_CIKAN: 'Listeden çıkan satır' };

function sheet(wb, name, cols, rows, opts = {}) {
  const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = cols.map((c) => ({ header: c.h, key: c.k, width: c.w || 14, style: c.date ? { numFmt: 'dd.mm.yyyy' } : c.num ? { numFmt: '#,##0.###' } : {} }));
  const hr = ws.getRow(1);
  hr.font = { bold: true, color: { argb: 'FFFFFFFF' } }; hr.fill = HEAD_FILL; hr.height = 28;
  hr.alignment = { vertical: 'middle', wrapText: true };
  for (const r of rows) {
    const row = ws.addRow(r.values || r);
    if (r.fill) row.eachCell({ includeEmpty: true }, (c) => { c.fill = r.fill; });
  }
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };
  if (opts.after) opts.after(ws);
  return ws;
}

async function buildWorkbook(state) {
  const C = compute(state);
  const wb = new ExcelJS.Workbook();
  wb.creator = 'FKT Sipariş Takip'; wb.created = new Date();
  const D = C.D;

  // 1) ERP genel gorunum formati: once ERP sirasi, PDF'ten gelenler en altta
  const ggLines = state.lines.filter((l) => l.inGG).sort((a, b) => (a.ggOrder ?? 1e9) - (b.ggOrder ?? 1e9));
  const pdfLines = state.lines.filter((l) => !l.inGG && l.source === 'pdf' && !l.closed).sort((a, b) => String(a.evrakNo).localeCompare(String(b.evrakNo)) || (a.pdf?.pos || 0) - (b.pdf?.pos || 0));
  const ggCols = [
    { h: 'Ünvanı', k: 'unvan', w: 30 }, { h: 'Malzeme Kodu', k: 'kod', w: 16 }, { h: 'Malzeme Adı', k: 'ad', w: 36 },
    { h: 'Evrak No', k: 'evrakNo', w: 13 }, { h: 'Evrak Tarihi', k: 'evrakTarihi', date: 1, w: 12 },
    { h: 'İstenilen Teslim Tarihi', k: 'istenen', date: 1, w: 14 }, { h: 'Teslim Tarihi', k: 'teslim', date: 1, w: 12 },
    { h: 'Birim', k: 'birim', w: 8 }, { h: 'Sipariş Miktarı', k: 'siparis', num: 1 }, { h: 'Gelen Miktar', k: 'gelen', num: 1 }, { h: 'Kalan Miktar', k: 'kalan', num: 1 },
    // ek kolonlar (ERP kolonlarinin sagina)
    { h: 'Kaynak', k: 'kaynak', w: 22 }, { h: 'Durum', k: 'durum', w: 14 }, { h: 'Stok', k: 'stokDurum', w: 8 },
    { h: 'Stoktan Karşılanan', k: 'stoktan', num: 1 }, { h: 'Üretilecek', k: 'uretilecek', num: 1 }, { h: 'Birikimli Üretilecek', k: 'birikimli', num: 1 },
    { h: 'Net Fiyat', k: 'netFiyat', num: 1 }, { h: 'Resim No', k: 'resimNo' }, { h: 'Rvz', k: 'rvz', w: 6 }, { h: 'PDF Pos', k: 'pos', w: 8 },
    { h: 'Takip', k: 'takip' }, { h: 'Not', k: 'not', w: 30 },
  ];
  const ggRow = (l, src) => ({
    values: {
      unvan: l.unvan, kod: l.kod, ad: l.ad, evrakNo: l.evrakNo, evrakTarihi: toDate(l.evrakTarihi), istenen: toDate(l.istenen), teslim: toDate(l.teslim),
      birim: l.birim, siparis: l.siparis, gelen: l.gelen, kalan: l.kalan,
      kaynak: src, durum: D[l.id].durum, stokDurum: D[l.id].stokDurum, stoktan: D[l.id].stoktan, uretilecek: D[l.id].uretilecek, birikimli: D[l.id].birikimli,
      netFiyat: l.pdf ? l.pdf.netFiyat : null, resimNo: l.pdf ? l.pdf.resimNo : '', rvz: l.pdf ? l.pdf.rvz : '', pos: l.pdf ? l.pdf.pos : null, takip: l.takip, not: l.not,
    },
    fill: src !== 'ERP' && src !== 'ERP + PDF' ? PDF_FILL : null,
  });
  sheet(wb, 'Genel Görünüm', ggCols, [
    ...ggLines.map((l) => ggRow(l, l.pdf ? 'ERP + PDF' : 'ERP')),
    ...pdfLines.map((l) => ggRow(l, l.ongoru ? 'PDF ÖNGÖRÜ (genel görünümde yok)' : 'PDF (genel görünümde yok)')),
  ]);

  // 2) Uretim kalan is
  const prodLines = state.lines.filter((l) => D[l.id].uretilecek > 0).sort((a, b) => a.kod.localeCompare(b.kod) || (D[a.id].sira - D[b.id].sira));
  sheet(wb, 'Üretim', [
    { h: 'Malzeme Kodu', k: 'kod', w: 16 }, { h: 'Malzeme Adı', k: 'ad', w: 34 }, { h: 'Evrak No', k: 'evrakNo' }, { h: 'İstenilen Tarih', k: 'istenen', date: 1 },
    { h: 'Açık', k: 'acik', num: 1 }, { h: 'Stoktan', k: 'stoktan', num: 1 }, { h: 'Üretilecek', k: 'uretilecek', num: 1 }, { h: 'Birikimli', k: 'birikimli', num: 1 },
    { h: 'Emirde', k: 'emirde', num: 1 }, { h: 'Plan', k: 'plan', w: 16 }, { h: 'Durum', k: 'durum' },
  ], prodLines.map((l) => ({ kod: l.kod, ad: l.ad, evrakNo: l.evrakNo, istenen: toDate(l.istenen), acik: D[l.id].acik, stoktan: D[l.id].stoktan, uretilecek: D[l.id].uretilecek, birikimli: D[l.id].birikimli, emirde: D[l.id].emirde, plan: D[l.id].planDurum, durum: D[l.id].durum })));

  // 3) Lojistik
  const byId = Object.fromEntries(state.lines.map((l) => [l.id, l]));
  const ref = (lid) => (lid && byId[lid] ? `${byId[lid].evrakNo} / ${byId[lid].istenen ? byId[lid].istenen.split('-').reverse().join('.') : '-'}` : '');
  sheet(wb, 'Lojistik', [
    { h: 'Malzeme Kodu', k: 'kod', w: 16 }, { h: 'Malzeme Adı', k: 'ad', w: 34 }, { h: 'Stok', k: 'stok', num: 1 }, { h: 'Açık Satır', k: 'acikSatir' },
    { h: 'Açık Toplam', k: 'acikToplam', num: 1 }, { h: 'Stoktan Karşılanan', k: 'karsilanan', num: 1 }, { h: 'Eksik', k: 'eksik', num: 1 },
    { h: 'Stok Yetiyor (son sipariş)', k: 'yeten', w: 24 }, { h: 'Kısmi Karşılanan', k: 'kismi', w: 24 }, { h: 'Stok Bitiş Tarihi', k: 'bitis', date: 1 },
    { h: 'En Eski Açık Sipariş', k: 'eski', w: 24 }, { h: 'Kaç Gündür Açık', k: 'gun' }, { h: 'Serbest Stok', k: 'serbest', num: 1 },
  ], Object.values(C.materials).filter((m) => m.acikSatir || m.stok).sort((a, b) => a.kod.localeCompare(b.kod)).map((m) => ({
    kod: m.kod, ad: m.ad, stok: m.stok, acikSatir: m.acikSatir, acikToplam: m.acikToplam, karsilanan: m.karsilanan, eksik: m.eksik,
    yeten: ref(m.yetenSonSatir), kismi: ref(m.kismiSatir), bitis: toDate(m.stokBitisTarihi), eski: ref(m.enEskiAcik), gun: m.enEskiGun, serbest: m.serbestStok,
  })));

  // 4) Emirler
  sheet(wb, 'Üretim Emirleri', [
    { h: 'Emir No', k: 'no' }, { h: 'Malzeme Kodu', k: 'kod', w: 16 }, { h: 'Malzeme Adı', k: 'ad', w: 34 }, { h: 'Miktar', k: 'qty', num: 1 },
    { h: 'Üretilen', k: 'produced', num: 1 }, { h: 'Durum', k: 'status' }, { h: 'Termin', k: 'due', date: 1 }, { h: 'Açan', k: 'createdBy' }, { h: 'Açılış', k: 'createdAt', w: 18 }, { h: 'Not', k: 'note', w: 30 },
  ], state.prodOrders.map((o) => ({ ...o, due: toDate(o.due), createdAt: new Date(o.createdAt) })));

  // 5) Stok
  sheet(wb, 'Stok', [{ h: 'Malzeme Kodu', k: 'kod', w: 16 }, { h: 'Malzeme Adı', k: 'ad', w: 34 }, { h: 'Stok', k: 'stok', num: 1 }, { h: 'Açık Sipariş', k: 'acik', num: 1 }, { h: 'Eksik', k: 'eksik', num: 1 }],
    Object.values(C.materials).sort((a, b) => a.kod.localeCompare(b.kod)).map((m) => ({ kod: m.kod, ad: m.ad, stok: m.stok, acik: m.acikToplam, eksik: m.eksik })));

  // 6) Hareketler
  sheet(wb, 'Stok Hareketleri', [{ h: 'Tarih', k: 'at', w: 18 }, { h: 'Malzeme Kodu', k: 'kod', w: 16 }, { h: 'Miktar', k: 'qty', num: 1 }, { h: 'Tür', k: 'type', w: 20 }, { h: 'Referans', k: 'ref', w: 16 }, { h: 'Kullanıcı', k: 'by' }, { h: 'Açıklama', k: 'note', w: 40 }],
    state.moves.map((m) => ({ ...m, at: new Date(m.at), type: MOVE_NAMES[m.type] || m.type })), { after: (ws) => { ws.getColumn('at').numFmt = 'dd.mm.yyyy hh:mm'; } });

  // 7) Sevkiyatlar
  sheet(wb, 'Sevkiyatlar', [{ h: 'Sevk No', k: 'no' }, { h: 'Tarih', k: 'tarih', date: 1 }, { h: 'Malzeme Kodu', k: 'kod', w: 16 }, { h: 'Miktar', k: 'qty', num: 1 }, { h: 'İrsaliye', k: 'irsaliye' }, { h: 'Koli', k: 'koli' }, { h: 'Dağılım', k: 'dag', w: 40 }, { h: 'Durum', k: 'durum' }, { h: 'Hazırlayan', k: 'by' }],
    state.shipments.map((s) => ({ ...s, tarih: toDate(s.tarih), koli: `${s.koliAdet} x ${s.koliIci}`, dag: s.allocations.map((a) => `${a.evrakNo}: ${a.qty}`).join(', '), durum: s.iptal ? 'İPTAL' : 'GEÇERLİ' })));
  return wb;
}

async function auditWorkbook(rows) {
  const wb = new ExcelJS.Workbook();
  const f = (v) => (v == null ? '' : typeof v === 'object' ? Object.entries(v).map(([k, x]) => `${k}: ${x}`).join('; ') : String(v));
  sheet(wb, 'İşlem Kaydı', [{ h: 'Tarih', k: 'at', w: 18 }, { h: 'Kullanıcı', k: 'user' }, { h: 'Ad', k: 'userName', w: 18 }, { h: 'İşlem', k: 'action', w: 24 }, { h: 'Hedef', k: 'target', w: 26 }, { h: 'Önce', k: 'before', w: 36 }, { h: 'Sonra', k: 'after', w: 36 }, { h: 'Ayrıntı', k: 'detail', w: 30 }],
    rows.map((r) => ({ ...r, at: new Date(r.at), before: f(r.before), after: f(r.after) })), { after: (ws) => { ws.getColumn('at').numFmt = 'dd.mm.yyyy hh:mm:ss'; } });
  return wb;
}

module.exports = { buildWorkbook, auditWorkbook, MOVE_NAMES };
