'use strict';
const fs = require('fs');
const path = require('path');
const { id, sha1, dateFromFileName, toISODate } = require('./util');
const X = require('./import-excel');
const { parseOrderPdf } = require('./import-pdf');
const ops = require('./ops');

const EXT = /\.(xlsx|xlsm|pdf)$/i;

/** Dosya islemcisi: hem izlenen klasor hem elle yukleme buradan gecer */
class FileProcessor {
  constructor(store) { this.store = store; this.busy = Promise.resolve(); this.lastScan = null; this.lastScanResult = null; }
  get files() { return this.store.state.files; }

  /** Ayni anda tek isleme (sira) */
  queue(fn) { const p = this.busy.then(fn, fn); this.busy = p.catch(() => {}); return p; }

  async classify(buf, name) {
    if (/\.pdf$/i.test(name)) return 'pdf';
    const t = await X.detectType(buf);
    return t;
  }

  /**
   * @param opts.mode stok tablosu modu ('baslangic'|'esitle'|'ekle')
   * @param opts.auto izlenen klasorden mi
   */
  process(buf, name, user, opts = {}) {
    return this.queue(async () => {
      const hash = sha1(buf);
      const rec = { id: id('d'), name, path: opts.path || '', hash, size: buf.length, mtime: opts.mtime || null, at: new Date().toISOString(), by: user ? user.username : 'sistem', kaynak: opts.auto ? 'İzlenen klasör' : 'Elle yükleme', type: null, status: null, result: null, fileDate: dateFromFileName(name) };
      try {
        rec.type = opts.type && opts.type !== 'auto' ? opts.type : await this.classify(buf, name);
        if (!rec.type) throw new Error('Dosya türü tanınamadı (genel görünüm, stok tablosu veya sipariş PDF\'i değil)');
        const same = this.files.find((f) => f.hash === hash && f.status === 'İŞLENDİ' && f.type === rec.type);
        if (same && rec.type !== 'pdf' && !opts.force) {
          rec.status = 'ATLANDI'; rec.result = { neden: `Aynı içerik daha önce işlendi (${same.name})` };
        } else if (rec.type === 'gg') {
          const g = await X.readGG(buf);
          if (!rec.fileDate) rec.fileDate = opts.mtime ? toISODate(new Date(opts.mtime)) : toISODate(new Date());
          const r = ops.importGG(this.store, user, g.rows, { fileName: name, fileDate: rec.fileDate });
          rec.status = r.skipped ? 'ATLANDI' : 'İŞLENDİ'; rec.result = r.skipped ? { neden: r.reason } : r;
        } else if (rec.type === 'stok') {
          const s = await X.readStock(buf);
          const hasStock = this.store.state.moves.length > 0;
          if (opts.auto && hasStock && !opts.mode) {
            rec.status = 'ONAY BEKLİYOR'; rec.result = { neden: 'Stok zaten var. Sayım olarak mı (eşitle) yoksa ekleme olarak mı işleneceğini Dosyalar ekranından seçin.', malzeme: s.totals.length };
            this.saveCopy(buf, rec);
          } else {
            const r = ops.importStock(this.store, user, s.totals, { fileName: name }, opts.mode);
            rec.status = 'İŞLENDİ'; rec.result = r;
          }
        } else if (rec.type === 'pdf') {
          const p = await parseOrderPdf(buf, name);
          const r = ops.importPdf(this.store, user, p, { fileName: name });
          rec.status = 'İŞLENDİ'; rec.result = r;
        }
      } catch (e) {
        rec.status = 'HATA'; rec.result = { hata: e.message };
        this.store.log(user, 'DOSYA HATASI', name, null, null, e.message);
      }
      if (rec.status !== 'ONAY BEKLİYOR' && !opts.auto) this.saveCopy(buf, rec);
      this.files.push(rec);
      this.store.changed('dosya');
      return rec;
    });
  }

  saveCopy(buf, rec) {
    try {
      const dir = path.join(this.store.dataDir, 'yuklenen');
      fs.mkdirSync(dir, { recursive: true });
      const p = path.join(dir, rec.id + '_' + rec.name.replace(/[\\/:*?"<>|]/g, '_'));
      fs.writeFileSync(p, buf); rec.copy = p;
    } catch (e) { rec.copyError = e.message; }
  }

  /** Onay bekleyen / hatali dosyayi tekrar isle */
  async reprocess(fileId, user, mode) {
    const f = this.files.find((x) => x.id === fileId);
    if (!f) throw new ops.OpError('Dosya kaydı bulunamadı', 404);
    const src = [f.copy, f.path].find((p) => p && fs.existsSync(p));
    if (!src) throw new ops.OpError('Dosyanın kendisi artık yok');
    const buf = fs.readFileSync(src);
    if (f.status === 'ONAY BEKLİYOR') f.status = 'İŞLENDİ (yeniden)';
    return this.process(buf, f.name, user, { mode, force: true, path: f.path, type: f.type });
  }

  listDir(dir, depth = 0) {
    let out = [];
    let ents;
    try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
    for (const e of ents) {
      const p = path.join(dir, e.name);
      if (e.isDirectory() && depth < 2 && !/^(yedek|yedekler|yuklenen|log)$/i.test(e.name)) out = out.concat(this.listDir(p, depth + 1));
      else if (e.isFile() && EXT.test(e.name) && !e.name.startsWith('~$')) out.push(p);
    }
    return out;
  }

  /** Izlenen klasoru tarar; yeni veya degisen dosyalari isler */
  async scan(dir, user) {
    if (!dir) return { hata: 'İzlenen klasör ayarlanmamış' };
    if (!fs.existsSync(dir)) { this.lastScan = new Date().toISOString(); this.lastScanResult = { hata: `Klasöre erişilemiyor: ${dir}` }; return this.lastScanResult; }
    const paths = this.listDir(dir);
    const todo = [];
    for (const p of paths) {
      let st; try { st = fs.statSync(p); } catch { continue; }
      if (Date.now() - st.mtimeMs < 3000) continue; // kopyalanmakta olabilir
      const prev = this.files.filter((f) => f.path === p).pop();
      if (prev && prev.size === st.size && prev.mtime === st.mtimeMs) continue;
      let buf; try { buf = fs.readFileSync(p); } catch { continue; }
      const h = sha1(buf);
      if (prev && prev.hash === h) { prev.mtime = st.mtimeMs; continue; }
      if (!prev && this.files.some((f) => f.hash === h && (f.status === 'İŞLENDİ' || f.status === 'ATLANDI'))) {
        this.files.push({ id: id('d'), name: path.basename(p), path: p, hash: h, size: st.size, mtime: st.mtimeMs, at: new Date().toISOString(), by: 'sistem', kaynak: 'İzlenen klasör', type: null, status: 'ATLANDI', result: { neden: 'Aynı içerik daha önce işlendi' }, fileDate: dateFromFileName(p) });
        continue;
      }
      todo.push({ p, buf, st });
    }
    // Sira: once stok yoksa stok, sonra genel gorunumler (eskiden yeniye), en son PDF'ler
    const rank = (t) => (/\.pdf$/i.test(t.p) ? 2 : 1);
    todo.sort((a, b) => rank(a) - rank(b) || (dateFromFileName(path.basename(a.p)) || '').localeCompare(dateFromFileName(path.basename(b.p)) || '') || a.st.mtimeMs - b.st.mtimeMs);
    const results = [];
    for (const t of todo) results.push(await this.process(t.buf, path.basename(t.p), user, { auto: true, path: t.p, mtime: t.st.mtimeMs }));
    this.lastScan = new Date().toISOString();
    this.lastScanResult = { dosya: paths.length, islenen: results.length, sonuc: results.map((r) => ({ ad: r.name, durum: r.status })) };
    if (results.length) this.store.changed('dosya');
    return this.lastScanResult;
  }
}

module.exports = { FileProcessor };
