'use strict';
/*
 * FKT Siparis Takip - baslatici
 * Acilis sirasi: yerel ayarlar -> (rol izin veriyorsa) mevcut sunucuyu bul -> yoksa sunucu ol.
 * Hata olursa pencere kapanmaz (BASLAT.bat bekler), hata log dosyasina da yazilir.
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { spawn } = require('child_process');

const T0 = Date.now();
let LOG_FILE = null;
function stamp() { return new Date().toLocaleString('tr-TR'); }
function log(msg) {
  const line = `[${stamp()}] ${msg}`;
  console.log(line);
  if (LOG_FILE) { try { fs.appendFileSync(LOG_FILE, line + os.EOL); } catch { /* */ } }
}
function fatal(e, where) {
  const msg = (e && e.stack) || String(e);
  console.error('\n==================== HATA ====================');
  console.error(`${where || 'Açılış'} sırasında hata oluştu:\n${(e && e.message) || msg}`);
  console.error('==============================================');
  const target = LOG_FILE || path.join(os.tmpdir(), 'fkt-siparis-takip-hata.log');
  try { fs.appendFileSync(target, `[${stamp()}] ${where || 'Açılış'} HATASI: ${msg}${os.EOL}`); console.error(`Hata kaydı: ${target}`); } catch { /* */ }
}

process.on('uncaughtException', (e) => { fatal(e, 'Çalışma'); });
process.on('unhandledRejection', (e) => { fatal(e, 'Çalışma'); });

function openBrowser(url) {
  if (process.env.FKT_NO_BROWSER) return;
  try {
    if (process.platform === 'win32') spawn('cmd', ['/c', 'start', '""', url], { detached: true, stdio: 'ignore', windowsVerbatimArguments: true }).unref();
    else if (process.platform === 'darwin') spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
    else spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
  } catch { /* tarayici acilamadi; adres ekranda yazili */ }
}

async function main() {
  const { resolveLocalDir, LocalConfig, writable } = require('./lib/paths');
  const local = resolveLocalDir();
  fs.mkdirSync(path.join(local.dir, 'log'), { recursive: true });
  LOG_FILE = path.join(local.dir, 'log', 'fkt-takip.log');
  log('FKT Sipariş Takip başlatılıyor...');
  if (local.fallback) log(`Program klasörüne yazılamıyor; yerel klasör olarak AppData kullanılıyor: ${local.dir}`);
  const cfg = new LocalConfig(local.dir);
  log(`Yerel klasör: ${local.dir}`);
  log(`Veri klasörü: ${cfg.data.veriKlasoru}  |  Rol: ${cfg.data.rol}`);

  const disc = require('./lib/discovery');
  let dataDir = cfg.data.veriKlasoru;
  if (!writable(dataDir)) {
    const alt = path.join(local.dir, 'veri');
    log(`UYARI: Veri klasörüne yazılamıyor/erişilemiyor: ${dataDir}`);
    if (cfg.data.rol !== 'istemci') {
      // Ortak klasor erisilemez olabilir (ag yok). Sunucu aramayi yine dene.
      const found = await disc.findServer(cfg.data, dataDir, log);
      if (found) return asClient(found, cfg);
    }
    log(`Geçici olarak yerel veri klasörü kullanılacak: ${alt}`);
    dataDir = alt;
  }

  // ---------------- Sunucu bul
  if (cfg.data.rol === 'istemci') {
    const target = cfg.data.sabitSunucu || cfg.data.sonSunucu;
    if (!target) throw new Error('Rol "istemci" fakat sabit sunucu adresi girilmemiş. yerel/yerel-ayarlar.json dosyasındaki "sabitSunucu" değerini doldurun ya da "rol" değerini "otomatik" yapın.');
    const r = await disc.ping(target, 3000);
    if (!r) throw new Error(`Sabit sunucuya ulaşılamadı: ${target}. Sunucu bilgisayarın açık olduğundan ve aynı ağda olduğunuzdan emin olun.`);
    return asClient(r, cfg);
  }
  if (cfg.data.rol === 'otomatik') {
    log('Çalışan bir sunucu aranıyor (ortak klasör kaydı → son bilinen adres → ağ taraması)...');
    const found = await disc.findServer(cfg.data, dataDir, log);
    if (found) return asClient(found, cfg);
    log('Sunucu bulunamadı; bu bilgisayar sunucu olarak başlatılıyor.');
  } else log('Rol "sunucu": bu bilgisayar sunucu olarak başlatılıyor.');

  // ---------------- Sunucu ol
  const { Store } = require('./lib/store');
  const { createApp } = require('./lib/app');
  const store = new Store(dataDir);
  store.load();
  const instance = crypto.randomBytes(8).toString('hex');
  const ctx = { store, local: cfg, instance, log };
  const app = createApp(ctx);
  const port = await listen(app.server, cfg.data.port || 4780);
  ctx.port = port;
  const ips = disc.lanIPs();
  const urls = ips.map((ip) => `http://${ip}:${port}`);
  const reg = new disc.Registration(store.dataDir, { app: disc.APP_ID, instance, host: os.hostname(), urls, port, pid: process.pid, startedAt: new Date().toISOString() });
  reg.start();
  ctx.switchDataDir = (newDir, user) => {
    if (!writable(newDir)) throw new (require('./lib/ops').OpError)(`Klasöre yazılamıyor: ${newDir}`);
    const r = store.moveTo(newDir);
    reg.move(newDir);
    cfg.data.veriKlasoru = newDir; cfg.save();
    store.log(user, 'VERİ KLASÖRÜ DEĞİŞTİ', newDir, null, null, r === 'katildi' ? 'Hedefteki mevcut veriye katılındı' : 'Veri yeni klasöre taşındı');
    return r;
  };

  // Izlenen klasor taramasi
  let watchTimer = null;
  const runScan = async () => {
    const dir = store.state.settings.izlenenKlasor;
    if (!dir) return;
    try { const r = await app.files.scan(dir, null); if (r && r.islenen) log(`İzlenen klasör: ${r.islenen} dosya işlendi`); } catch (e) { log('Tarama hatası: ' + e.message); }
  };
  ctx.restartWatcher = () => {
    clearInterval(watchTimer);
    const min = Math.max(1, +store.state.settings.taramaDakika || 1);
    watchTimer = setInterval(runScan, min * 60000); watchTimer.unref();
  };
  ctx.restartWatcher();
  setTimeout(runScan, 5000).unref();
  app.backup.startDaily();

  const shutdown = () => { try { store.saveNow(); reg.stop(); } catch { /* */ } process.exit(0); };
  process.on('SIGINT', shutdown); process.on('SIGTERM', shutdown);
  process.on('exit', () => { try { store.saveNow(); reg.stop(); } catch { /* */ } });

  const localUrl = `http://localhost:${port}`;
  console.log('\n  ┌──────────────────────────────────────────────────────────┐');
  console.log('  │  FKT Sipariş Takip ÇALIŞIYOR (bu bilgisayar sunucu)       │');
  console.log('  └──────────────────────────────────────────────────────────┘');
  console.log(`  Bu bilgisayardan : ${localUrl}`);
  for (const u of urls) console.log(`  Ağdan / telefondan: ${u}`);
  console.log(`  Veri klasörü     : ${store.dataDir}`);
  console.log(`  Log              : ${LOG_FILE}`);
  console.log('\n  Bu pencereyi KAPATMAYIN; kapatırsanız program durur.\n');
  log(`Sunucu hazır (${Date.now() - T0} ms), port ${port}`);
  cfg.data.sonSunucu = urls[0] || localUrl; try { cfg.save(); } catch { /* */ }
  openBrowser(localUrl);
}

function listen(server, port) {
  return new Promise((resolve, reject) => {
    let p = port; const max = port + 10;
    const tryOne = () => {
      server.once('error', (e) => {
        if (e.code === 'EADDRINUSE' && p < max) { log(`Port ${p} kullanımda, ${p + 1} deneniyor`); p++; tryOne(); } else reject(e);
      });
      server.listen(p, '0.0.0.0', () => resolve(p));
    };
    tryOne();
  });
}

function asClient(found, cfg) {
  log(`Mevcut sunucuya bağlanılıyor: ${found.url}`);
  cfg.data.sonSunucu = found.url; try { cfg.save(); } catch { /* */ }
  console.log(`\n  Sunucu bulundu: ${found.url}\n  Tarayıcı açılıyor. Bu pencere birkaç saniye içinde kapanabilir.\n`);
  openBrowser(found.url);
  setTimeout(() => process.exit(0), 1500);
}

main().catch((e) => {
  fatal(e, 'Açılış'); process.exitCode = 1;
  if (process.env.FKT_PAUSE_ON_ERROR && process.stdin.isTTY !== false) {
    console.error('\nPencereyi kapatmak için Enter tuşuna basın...');
    process.stdin.resume(); process.stdin.once('data', () => process.exit(1));
  }
});
