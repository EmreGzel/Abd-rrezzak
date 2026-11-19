'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');

const APP_ID = 'fkt-siparis-takip';
const REG_NAME = 'sunucu.json';
const HEARTBEAT_MS = 20000;

function lanIPs() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family === 'IPv4' && !a.internal && !/^169\.254\./.test(a.address) && !/vEthernet|VirtualBox|VMware|docker|br-/i.test(name)) out.push(a.address);
    }
  }
  return out;
}

function ping(url, timeout = 700) {
  return new Promise((resolve) => {
    let u;
    try { u = new URL('/api/ping', url); } catch { return resolve(null); }
    const req = http.get({ hostname: u.hostname, port: u.port, path: u.pathname, timeout }, (res) => {
      let b = ''; res.setEncoding('utf8');
      res.on('data', (c) => { b += c; if (b.length > 4000) req.destroy(); });
      res.on('end', () => { try { const j = JSON.parse(b); resolve(j.app === APP_ID ? { ...j, url: `http://${u.hostname}:${u.port}` } : null); } catch { resolve(null); } });
    });
    req.on('timeout', () => { req.destroy(); resolve(null); });
    req.on('error', () => resolve(null));
  });
}

function readRegistry(dataDir) {
  try { return JSON.parse(fs.readFileSync(path.join(dataDir, REG_NAME), 'utf8')); } catch { return null; }
}

async function scanLan(port, log) {
  const ips = lanIPs();
  const targets = [];
  for (const ip of ips) {
    const p = ip.split('.').slice(0, 3).join('.');
    for (let i = 1; i < 255; i++) { const t = `${p}.${i}`; if (t !== ip) targets.push(t); }
  }
  if (!targets.length) return null;
  log && log(`Ağ taranıyor: ${ips.map((ip) => ip.split('.').slice(0, 3).join('.') + '.0/24').join(', ')} (port ${port})`);
  const conc = 64;
  for (let i = 0; i < targets.length; i += conc) {
    const batch = targets.slice(i, i + conc).map((t) => ping(`http://${t}:${port}`, 450));
    const hits = (await Promise.all(batch)).filter(Boolean);
    if (hits.length) return hits[0];
  }
  return null;
}

/**
 * Sunucu bulma sirasi: ortak klasordeki kayit -> son bilinen adres -> ag taramasi.
 * Bulunamazsa null (cagiran kendisi sunucu olur).
 */
async function findServer(cfg, dataDir, log) {
  const reg = readRegistry(dataDir);
  if (reg && reg.urls) {
    for (const u of reg.urls) { const r = await ping(u); if (r) { log && log(`Ortak klasördeki sunucu kaydı bulundu: ${u}`); return r; } }
    log && log('Ortak klasördeki sunucu kaydı yanıt vermiyor (eski kayıt).');
  }
  if (cfg.sonSunucu) { const r = await ping(cfg.sonSunucu); if (r) { log && log(`Son bilinen sunucu yanıt verdi: ${cfg.sonSunucu}`); return r; } }
  return scanLan(cfg.port || 4780, log);
}

class Registration {
  constructor(dataDir, info) { this.dataDir = dataDir; this.info = info; this.timer = null; }
  write() {
    try { fs.writeFileSync(path.join(this.dataDir, REG_NAME), JSON.stringify({ ...this.info, heartbeat: new Date().toISOString() }, null, 2)); } catch (e) { console.error('Sunucu kaydı yazılamadı:', e.message); }
  }
  start() { this.write(); this.timer = setInterval(() => this.write(), HEARTBEAT_MS); this.timer.unref(); }
  stop() {
    clearInterval(this.timer);
    const r = readRegistry(this.dataDir);
    if (r && r.instance === this.info.instance) { try { fs.unlinkSync(path.join(this.dataDir, REG_NAME)); } catch { /* yok */ } }
  }
  move(newDir) { this.stop(); this.dataDir = newDir; this.start(); }
}

module.exports = { APP_ID, lanIPs, ping, findServer, readRegistry, Registration, scanLan };
