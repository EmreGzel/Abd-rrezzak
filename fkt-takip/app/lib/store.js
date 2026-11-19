'use strict';
const fs = require('fs');
const path = require('path');
const { id } = require('./util');

const DEFAULT_SETTINGS = {
  stokDusumKurali: true,          // sevkiyat / gelen artisi / listeden cikan satir stoktan duser
  izlenenKlasor: '',
  taramaDakika: 1,
  gonderenAd: '', gonderenAdres: '',
  aliciAd: 'FKT Kiel Seating Solutions', aliciAdres: '',
  firmaAdi: 'FKT Kiel Seating Solutions',
  gunlukYedekSaat: '02:00', yedekSakla: 30,
  kurulumTamam: false,
};

function emptyState() {
  return {
    meta: { schema: 1, createdAt: new Date().toISOString() },
    users: [], sessions: {}, settings: { ...DEFAULT_SETTINGS },
    lines: [], moves: [], prodOrders: [], shipments: [], files: [], materials: {},
    gg: { lastDate: null, lastFile: null, importCount: 0 },
    counters: { ship: 0, prod: 0, line: 0 },
  };
}

class Store {
  constructor(dataDir) {
    this.setDir(dataDir);
    this.state = emptyState();
    this.audit = [];
    this.rev = 0;               // her degisiklikte artar (istemciler bununla tazelenir)
    this.listeners = new Set();
    this._timer = null;
  }

  setDir(dataDir) {
    this.dataDir = dataDir;
    this.file = path.join(dataDir, 'veri.json');
    this.auditFile = path.join(dataDir, 'islem-kaydi.jsonl');
  }

  /** Veri klasorunu degistir: hedefte veri varsa ona katil, yoksa mevcut veriyi oraya tasi */
  moveTo(newDir) {
    fs.mkdirSync(newDir, { recursive: true });
    this.saveNow();
    const target = path.join(newDir, 'veri.json');
    if (fs.existsSync(target)) { this.setDir(newDir); this.load(); this.changed('hepsi'); return 'katildi'; }
    const oldAudit = this.auditFile;
    this.setDir(newDir);
    this.saveNow();
    try { fs.copyFileSync(oldAudit, this.auditFile); } catch { fs.writeFileSync(this.auditFile, ''); }
    this.changed('hepsi');
    return 'tasindi';
  }

  load() {
    fs.mkdirSync(this.dataDir, { recursive: true });
    if (fs.existsSync(this.file)) {
      const raw = fs.readFileSync(this.file, 'utf8');
      try { this.state = JSON.parse(raw); } catch (e) {
        // bozuk dosya: yedek .tmp varsa onu dene
        const tmp = this.file + '.tmp';
        if (fs.existsSync(tmp)) this.state = JSON.parse(fs.readFileSync(tmp, 'utf8'));
        else throw new Error('veri.json okunamadı: ' + e.message);
      }
      this.state.settings = { ...DEFAULT_SETTINGS, ...this.state.settings };
      const e = emptyState();
      for (const k of Object.keys(e)) if (this.state[k] === undefined) this.state[k] = e[k];
    }
    this.audit = [];
    if (fs.existsSync(this.auditFile)) {
      for (const ln of fs.readFileSync(this.auditFile, 'utf8').split('\n')) {
        if (!ln.trim()) continue;
        try { this.audit.push(JSON.parse(ln)); } catch { /* yarim satir */ }
      }
    }
    this.rev++;
  }

  /** Atomik yazim: once .tmp, sonra yeniden adlandir */
  saveNow() {
    clearTimeout(this._timer); this._timer = null;
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.state));
    fs.renameSync(tmp, this.file);
  }

  changed(kind = 'veri') {
    this.rev++;
    if (!this._timer) this._timer = setTimeout(() => { try { this.saveNow(); } catch (e) { console.error('Kayıt hatası', e); } }, 250);
    for (const fn of this.listeners) { try { fn(kind, this.rev); } catch { /* yut */ } }
  }

  log(user, action, target, before, after, detail) {
    const rec = { id: id('a'), at: new Date().toISOString(), user: user ? user.username : 'sistem', userName: user ? user.name : 'Sistem', action, target: target || '', before: before ?? null, after: after ?? null, detail: detail || '' };
    this.audit.push(rec);
    try { fs.appendFileSync(this.auditFile, JSON.stringify(rec) + '\n'); } catch (e) { console.error('İşlem kaydı yazılamadı', e.message); }
    return rec;
  }

  replaceAll(state, audit) {
    this.state = state;
    this.state.settings = { ...DEFAULT_SETTINGS, ...this.state.settings };
    const e = emptyState();
    for (const k of Object.keys(e)) if (this.state[k] === undefined) this.state[k] = e[k];
    if (audit) {
      this.audit = audit;
      fs.writeFileSync(this.auditFile, audit.map((a) => JSON.stringify(a)).join('\n') + (audit.length ? '\n' : ''));
    }
    this.saveNow();
    this.changed('hepsi');
  }
}

module.exports = { Store, emptyState, DEFAULT_SETTINGS };
