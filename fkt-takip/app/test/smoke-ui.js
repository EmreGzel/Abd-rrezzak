// Hizli arayuz duman testi: sunucuyu baslatir, ilk yoneticiyi olusturur, sihirbazi gecer, ekranlari gezer
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const path = require('path'); const fs = require('fs'); const os = require('os');
const ORNEK = path.resolve(__dirname, '../../ornek-veri');
const asUpload = (f) => ({ name: path.basename(f), mimeType: f.endsWith('.pdf') ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: fs.readFileSync(f) });
let srv;
(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fkt-ui-'));
  srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, FKT_ROOT: root, FKT_NO_BROWSER: '1', FKT_PORT: '4791', FKT_ROLE: 'sunucu' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = ''; srv.stdout.on('data', (d) => (out += d)); srv.stderr.on('data', (d) => (out += d));
  for (let i = 0; i < 50 && !out.includes('Sunucu hazır'); i++) await new Promise((r) => setTimeout(r, 200));
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('response', (r) => { if (r.status() >= 500) errs.push(`${r.status()} ${r.url()}`); });
  const B = 'http://localhost:4791';
  const pick = async (files) => { const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-act=pick-file]')]); await fc.setFiles([].concat(files).map(asUpload)); };
  await page.goto(B);
  await page.fill('input[name=name]', 'Emre Yönetici'); await page.fill('input[name=username]', 'emre');
  await page.fill('input[name=password]', 'gizli123'); await page.fill('input[name=password2]', 'gizli123');
  await page.click('button[type=submit]');
  await page.waitForSelector('#wz1'); await page.click('#wz1 button');
  await page.waitForSelector('[data-act=pick-file]'); await pick(path.join(ORNEK, 'ÇELİKLER 12B 17.11.2026.xlsx')); await page.waitForSelector('#wz-res .pill');
  console.log('GG  :', await page.textContent('#wz-res'));
  await page.goto(B + '/#/kurulum/3'); await page.waitForSelector('[data-key=wiz3]'); await pick(path.join(ORNEK, 'STOK TABLOSU 17.11.2026.xlsx')); await page.waitForSelector('#wz-res .pill');
  console.log('STOK:', await page.textContent('#wz-res'));
  await page.goto(B + '/#/kurulum/4'); await page.waitForSelector('[data-key=wiz4]');
  await pick(['Siparis_SP26-0412.pdf', 'Siparis_SP26-0420.pdf', 'Ongoru_SP26-0421.pdf'].map((f) => path.join(ORNEK, f)));
  await page.waitForFunction(() => document.querySelectorAll('#wz-res .pill').length === 3, null, { timeout: 60000 });
  console.log('PDF :', await page.textContent('#wz-res'));
  await page.goto(B + '/#/kurulum/5'); await page.click('[data-act=wiz-done]'); await page.waitForURL('**/#/ozet');
  for (const s of ['ozet', 'satirlar', 'siparisler', 'siparisler/SP26-0420', 'uretim', 'emirler', 'lojistik', 'sevkiyat', 'stok', 'stok/hareket', 'dosyalar', 'kayit', 'yonetim', 'yonetim/ayarlar', 'yonetim/baglanti', 'yonetim/yedek', 'hesap']) {
    await page.goto(B + '/#/' + s); await page.waitForTimeout(400);
    const t = await page.textContent('#content');
    console.log(s.padEnd(22), t.length, t.includes('çizilemedi') ? 'HATA' : 'ok');
  }
  console.log('JS hataları:', errs);
  await browser.close(); srv.kill();
})().catch((e) => { console.error(e); if (srv) srv.kill(); process.exit(1); });
