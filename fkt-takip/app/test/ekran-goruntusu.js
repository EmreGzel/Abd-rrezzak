// Gercek senaryo ile ekran goruntuleri (kullanim kilavuzu icin). Cikti: argv[2] klasoru
const { chromium, devices } = require('playwright');
const { spawn } = require('child_process');
const path = require('path'); const fs = require('fs'); const os = require('os');
const ORNEK = path.resolve(__dirname, '../../ornek-veri');
const OUT = path.resolve(process.argv[2] || path.join(__dirname, 'ekran'));
fs.mkdirSync(OUT, { recursive: true });
const asUpload = (f) => ({ name: path.basename(f), mimeType: f.endsWith('.pdf') ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: fs.readFileSync(f) });
const PORT = 4792; const B = `http://localhost:${PORT}`;
let srv;
(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fkt-shot-'));
  srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, FKT_ROOT: root, FKT_NO_BROWSER: '1', FKT_PORT: String(PORT), FKT_ROLE: 'sunucu' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = ''; srv.stdout.on('data', (d) => (out += d)); srv.stderr.on('data', (d) => (out += d));
  for (let i = 0; i < 50 && !out.includes('Sunucu hazır'); i++) await new Promise((r) => setTimeout(r, 200));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  const shot = async (name, o = {}) => { await page.waitForTimeout(o.wait || 500); await (o.el ? page.locator(o.el) : page).screenshot({ path: path.join(OUT, name + '.png'), fullPage: !!o.full }); console.log('📷', name); };
  const pick = async (files) => { const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-act=pick-file]')]); await fc.setFiles([].concat(files).map(asUpload)); };

  await page.goto(B); await page.waitForSelector('input[name=name]');
  await page.fill('input[name=name]', 'Emre Güzel'); await page.fill('input[name=username]', 'emre');
  await page.fill('input[name=password]', 'gizli123'); await page.fill('input[name=password2]', 'gizli123');
  await shot('01-ilk-yonetici');
  await page.click('button[type=submit]'); await page.waitForSelector('#wz1');
  await page.fill('input[name=izlenenKlasor]', '');
  await shot('02-sihirbaz-klasorler');
  await page.click('#wz1 button'); await page.waitForSelector('[data-key=wiz2]');
  await pick(path.join(ORNEK, 'ÇELİKLER 12B 17.11.2026.xlsx')); await page.waitForSelector('#wz-res .pill');
  await shot('03-sihirbaz-genel-gorunum');
  await page.goto(B + '/#/kurulum/3'); await page.waitForSelector('[data-key=wiz3]'); await pick(path.join(ORNEK, 'STOK TABLOSU 17.11.2026.xlsx')); await page.waitForSelector('#wz-res .pill');
  await page.goto(B + '/#/kurulum/4'); await page.waitForSelector('[data-key=wiz4]');
  await pick(['Siparis_SP26-0412.pdf', 'Siparis_SP26-0420.pdf', 'Ongoru_SP26-0421.pdf'].map((f) => path.join(ORNEK, f)));
  await page.waitForFunction(() => document.querySelectorAll('#wz-res .pill').length === 3, null, { timeout: 60000 });
  await shot('04-sihirbaz-pdf');
  await page.goto(B + '/#/kurulum/5'); await page.waitForTimeout(300); await page.click('[data-act=wiz-done]'); await page.waitForURL('**/#/ozet');

  // Ertesi gunun genel gorunumu
  await page.goto(B + '/#/dosyalar'); await page.waitForSelector('[data-key=dosyalar]');
  await pick([path.join(ORNEK, 'ÇELİKLER 12B 18.11.2026.xlsx'), path.join(ORNEK, 'ÇELİKLER 12B 15.11.2026.xlsx')]);
  await page.waitForFunction(() => document.querySelectorAll('#upres .pill').length === 2);
  await shot('10-dosyalar');

  await page.goto(B + '/#/ozet'); await shot('05-ozet', { full: true });
  await page.goto(B + '/#/satirlar/ACIK'); await shot('06-tum-satirlar');
  // satir detay
  await page.click('[data-act=satir-detay]'); await shot('07-satir-detay', { el: '.modal' });
  await page.keyboard.press('Escape');
  await page.goto(B + '/#/siparisler'); await shot('08-siparisler');
  await page.goto(B + '/#/siparisler/SP26-0420'); await shot('09-siparis-detay');
  await page.goto(B + '/#/uretim'); await shot('11-uretim-kalan-is');
  // emir ac
  await page.click('[data-act=emir-ac][data-kod="K12-4410-001"]'); await page.waitForSelector('.modal');
  await shot('12-emir-ac', { el: '.modal' });
  await page.click('.modal footer .btn.pri'); await page.waitForTimeout(500);
  await page.goto(B + '/#/emirler'); await page.waitForSelector('[data-act=uretim-gir]');
  await page.click('[data-act=uretim-gir]'); await page.fill('.modal input[name=qty]', '400'); await page.fill('.modal input[name=note]', '1. vardiya');
  await shot('13-uretim-girisi', { el: '.modal' });
  await page.click('.modal footer .btn.pri'); await page.waitForTimeout(600);
  await page.click('summary'); await shot('14-uretim-emirleri');
  await page.goto(B + '/#/lojistik'); await shot('15-lojistik');
  // sevkiyat
  await page.goto(B + '/#/sevkiyat'); await page.click('[data-act=sevk-yeni]'); await page.waitForSelector('.modal');
  await page.fill('.modal input[name=kod]', 'K12-4410-002'); await page.fill('.modal input[name=qty]', '300');
  await page.fill('.modal input[name=irsaliye]', 'IRS-2026-11873'); await page.fill('.modal input[name=koliAdet]', '3'); await page.fill('.modal input[name=koliIci]', '100');
  await page.dispatchEvent('.modal input[name=koliIci]', 'input');
  await shot('16-sevkiyat-girisi', { el: '.modal' });
  await page.click('.modal footer .btn.pri'); await page.waitForSelector('.lbl-preview');
  await shot('17-etiket-onizleme', { el: '.modal' });
  // gercek A4 etiket gorunumu
  await page.evaluate(() => { document.querySelector('#print-area').innerHTML = document.querySelector('.lbl-preview > div').innerHTML; });
  await page.keyboard.press('Escape');
  await page.emulateMedia({ media: 'print' });
  await page.setViewportSize({ width: 794, height: 1123 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUT, '18-etiket-a4.png'), fullPage: false }); console.log('📷 18-etiket-a4');
  await page.pdf({ path: path.join(OUT, 'etiket-ornek.pdf'), format: 'A4', printBackground: true });
  await page.emulateMedia({ media: 'screen' }); await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(B + '/#/sevkiyat'); await shot('19-sevkiyatlar');
  await page.goto(B + '/#/stok/stok'); await shot('20-stok');
  await page.goto(B + '/#/stok/hareket'); await shot('21-stok-hareketleri');
  await page.goto(B + '/#/kayit'); await page.waitForSelector('#kayit-list table'); await shot('22-islem-kaydi');
  // yonetim
  await page.goto(B + '/#/yonetim/kullanicilar'); await page.waitForSelector('#u-add');
  for (const [name, username, role] of [['Ayşe Planlama', 'ayse', 'kullanici'], ['Depo Tablet', 'depo', 'kullanici'], ['Müdür İzleme', 'izleme', 'izleyici']]) {
    await page.click('#u-add'); await page.fill('.modal input[name=name]', name); await page.fill('.modal input[name=username]', username);
    await page.selectOption('.modal select[name=role]', role); await page.fill('.modal input[name=password]', 'sifre123'); await page.click('.modal footer .btn.pri'); await page.waitForTimeout(400);
  }
  await page.waitForTimeout(500); await shot('23-kullanicilar');
  await page.goto(B + '/#/yonetim/ayarlar'); await shot('24-ayarlar', { full: true });
  await page.goto(B + '/#/yonetim/baglanti'); await page.waitForSelector('.qr svg'); await shot('25-baglanti-qr');
  await page.goto(B + '/#/yonetim/yedek'); await page.waitForSelector('#rf'); await shot('26-yedek-sifirlama');

  // Esanli calisma: ikinci kullanici
  const ctx2 = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const p2 = await ctx2.newPage();
  await p2.goto(B); await p2.fill('input[name=username]', 'ayse'); await p2.fill('input[name=password]', 'sifre123'); await p2.click('button[type=submit]');
  await p2.waitForSelector('#nav'); await p2.goto(B + '/#/satirlar/ACIK'); await p2.waitForSelector('[data-act=not]');
  await page.goto(B + '/#/satirlar/ACIK'); await page.waitForSelector('[data-act=not]');
  const firstId = await page.getAttribute('[data-act=not]', 'data-id');
  await page.click(`[data-act=not][data-id="${firstId}"]`); await page.fill('.modal textarea', 'Tedarikçi 25.11 teyit verdi');
  await p2.click(`[data-act=not][data-id="${firstId}"]`); await p2.waitForTimeout(800);
  await p2.fill('.modal textarea', 'Malzeme kalitede bekliyor');
  await page.click('.modal footer .btn.pri'); await page.waitForTimeout(800);
  await p2.click('.modal footer .btn.pri'); await p2.waitForSelector('.warnbox');
  await p2.screenshot({ path: path.join(OUT, '27-cakisma-uyarisi.png') }); console.log('📷 27-cakisma-uyarisi');
  await p2.click('.modal footer .btn.pri'); await p2.waitForTimeout(600);
  await page.waitForTimeout(800); await shot('28-cevrimici-son-degistiren');

  // Telefon
  const phone = await browser.newContext({ ...devices['iPhone 13'] });
  const pp = await phone.newPage();
  await pp.goto(B); await pp.fill('input[name=username]', 'depo'); await pp.fill('input[name=password]', 'sifre123'); await pp.click('button[type=submit]');
  await pp.waitForSelector('#nav', { state: 'attached' }); await pp.waitForTimeout(600);
  await pp.screenshot({ path: path.join(OUT, '29-telefon-ozet.png') }); console.log('📷 29-telefon-ozet');
  await pp.goto(B + '/#/satirlar/GECİKTİ'); await pp.waitForTimeout(600); await pp.screenshot({ path: path.join(OUT, '30-telefon-satirlar.png') }); console.log('📷 30-telefon-satirlar');
  await pp.click('.menu-btn'); await pp.waitForTimeout(400); await pp.screenshot({ path: path.join(OUT, '31-telefon-menu.png') }); console.log('📷 31-telefon-menu');
  const sw = await pp.evaluate(() => document.documentElement.scrollWidth); console.log('telefon scrollWidth', sw);
  console.log('JS hataları:', errs);
  await browser.close(); srv.kill();
})().catch((e) => { console.error(e); if (srv) srv.kill(); process.exit(1); });
