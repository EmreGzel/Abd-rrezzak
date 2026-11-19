'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');

const APP_DIR = path.resolve(__dirname, '..');
const ROOT_DIR = process.env.FKT_ROOT || path.resolve(APP_DIR, '..');

function writable(dir) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    const t = path.join(dir, '.yazma-testi-' + process.pid);
    fs.writeFileSync(t, 'x'); fs.unlinkSync(t);
    return true;
  } catch { return false; }
}

/** Yerel (bu bilgisayara ozel) klasor: program klasoru yazilabilir degilse AppData */
function resolveLocalDir() {
  if (process.env.FKT_LOCAL_DIR) { fs.mkdirSync(process.env.FKT_LOCAL_DIR, { recursive: true }); return { dir: process.env.FKT_LOCAL_DIR, fallback: false }; }
  const inProgram = path.join(ROOT_DIR, 'yerel');
  if (writable(inProgram)) return { dir: inProgram, fallback: false };
  const base = process.env.APPDATA || process.env.LOCALAPPDATA || path.join(os.homedir(), '.config');
  const d = path.join(base, 'FKT-Siparis-Takip');
  fs.mkdirSync(d, { recursive: true });
  return { dir: d, fallback: true };
}

class LocalConfig {
  constructor(localDir) {
    this.file = path.join(localDir, 'yerel-ayarlar.json');
    this.data = { veriKlasoru: path.join(localDir, 'veri'), rol: 'otomatik', sabitSunucu: '', sonSunucu: '', port: 4780 };
    try { Object.assign(this.data, JSON.parse(fs.readFileSync(this.file, 'utf8'))); } catch { /* ilk acilis */ }
    if (process.env.FKT_DATA_DIR) this.data.veriKlasoru = process.env.FKT_DATA_DIR;
    if (process.env.FKT_PORT) this.data.port = +process.env.FKT_PORT;
    if (process.env.FKT_ROLE) this.data.rol = process.env.FKT_ROLE;
  }
  save() { fs.writeFileSync(this.file, JSON.stringify(this.data, null, 2)); }
}

module.exports = { APP_DIR, ROOT_DIR, resolveLocalDir, LocalConfig, writable };
