'use strict';
// Tek dosyalik .exe (Node SEA) yukleyici: gomulu uygulamayi (app.tgz) yerel klasore acar ve calistirir.
const sea = require('node:sea');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const os = require('os');
const { createRequire } = require('module');

const exeDir = path.dirname(process.execPath);
const VERSION = sea.getAsset('version.txt', 'utf8').trim();

function pauseExit(code) {
  console.error('\nPencereyi kapatmak için Enter tuşuna basın...');
  process.stdin.resume(); process.stdin.once('data', () => process.exit(code));
}

function untar(buf, dest) {
  let off = 0;
  while (off + 512 <= buf.length) {
    const hdr = buf.subarray(off, off + 512);
    if (hdr.every((b) => b === 0)) break;
    const str = (a, b) => hdr.subarray(a, b).toString('utf8').replace(/\0.*$/s, '');
    let name = str(0, 100); const prefix = str(345, 500);
    if (prefix) name = prefix + '/' + name;
    const size = parseInt(str(124, 136).trim() || '0', 8);
    const type = String.fromCharCode(hdr[156] || 48);
    off += 512;
    const target = path.join(dest, name);
    if (!target.startsWith(dest)) throw new Error('Geçersiz arşiv yolu');
    if (type === '5') fs.mkdirSync(target, { recursive: true });
    else if (type === '0' || type === '\0') { fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, buf.subarray(off, off + size)); }
    off += Math.ceil(size / 512) * 512;
  }
}

function writable(d) { try { fs.mkdirSync(d, { recursive: true }); const t = path.join(d, '.t' + process.pid); fs.writeFileSync(t, 'x'); fs.unlinkSync(t); return true; } catch { return false; } }

try {
  const base = writable(path.join(exeDir, 'yerel')) ? path.join(exeDir, 'yerel', 'program') : path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'FKT-Siparis-Takip', 'program');
  const appDir = path.join(base, 'app-' + VERSION);
  if (!fs.existsSync(path.join(appDir, '.tamam'))) {
    console.log('İlk açılış: program dosyaları hazırlanıyor...');
    fs.rmSync(appDir, { recursive: true, force: true });
    untar(zlib.gunzipSync(Buffer.from(sea.getAsset('app.tgz'))), appDir);
    fs.writeFileSync(path.join(appDir, '.tamam'), VERSION);
  }
  process.env.FKT_ROOT = process.env.FKT_ROOT || exeDir;
  process.env.FKT_PAUSE_ON_ERROR = '1';
  const req = createRequire(path.join(appDir, 'app', 'server.js'));
  req(path.join(appDir, 'app', 'server.js'));
} catch (e) {
  console.error('\n==================== HATA ====================\n' + (e.stack || e.message));
  try { fs.appendFileSync(path.join(os.tmpdir(), 'fkt-siparis-takip-hata.log'), `[${new Date().toISOString()}] ${e.stack}\n`); } catch { /* */ }
  pauseExit(1);
}
