# Aşama 1 — Temel + Tanımlar Uygulama Planı

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mevcut sipariş takip sistemini SQLite tabanına taşımak; fabrika ana verilerinin (alan, makine, ürün, reçete, rota, kalıp, kasa, cari, personel, yetkinlik, neden, vardiya) ekrandan ve Excel'den yönetilmesini sağlamak; roller/yetki matrisini ve "stok kaynağı bu sistem" kuralını kurmak.

**Architecture:** `node:sqlite` ile tek dosya `fkt.db` (sunucunun yerel diski, WAL). Mevcut sipariş modülünün durumu ilk adımda değiştirilmeden SQLite içinde tek JSON belge olarak saklanır (`belge` tablosu) — mevcut `store.state` API'si ve 78 kabul kontrolü korunur; işlem kaydı ilişkisel tabloya taşınır. Yeni ana veriler ilişkiseldir ve tek bir **varlık şeması kaydından** (`lib/tanim/sema.js`) türetilen genel CRUD, Excel şablon/yükleme, REST ve arayüz ile yönetilir.

**Tech Stack:** Node 22 (paketteki resmi node.exe v22.23.x), `node:sqlite`, `node:test`, exceljs 4.4.0 (mevcut), vanilla JS arayüz (mevcut), Playwright (yalnız test).

**Spec:** `docs/superpowers/specs/2026-11-20-fabrika-yonetim-design.md`

## Global Constraints

- Windows, internetsiz, kurulumsuz; yeni npm bağımlılığı **eklenmez** (yalnız Node yerleşikleri + mevcut exceljs/pdfjs-dist/qrcode).
- Veritabanı: `<yerel>/veri/fkt.db`, sunucunun yerel diski; yalnız sunucu süreci yazar; `PRAGMA journal_mode=WAL`, `foreign_keys=ON`.
- Ortak klasör (`ortakKlasor` yerel ayarı): `sunucu.json` kaydı, izlenen klasör önerisi, yedekler. Yedek **15 dakikada bir** + günlük.
- Arayüz metinleri Türkçe; durumlar renk + simge + yazı ile (renk tek başına anlam taşımaz).
- Yetki sunucu tarafında kontrol edilir; her değişiklik işlem kaydına (kim, ne zaman, önce → sonra) yazılır.
- Stok kaynağı bu sistemdir: ERP stok tablosu yalnızca karşılaştırma üretir; onaysız stok değişmez (ilk kurulumdaki başlangıç stoğu hariç).
- `urun.kod` = ERP "Malzeme Kodu" (büyük harf, boşluksuz kırpılmış).
- Mevcut kabul testi `fkt-takip/app/test/kabul.js` her görev sonunda geçmeye devam eder (Görev 4'te değişen beklentiler hariç, o görevde güncellenir).

## Review Focus

1. **Eski kurulumdan yükseltme:** `veri.json` + `islem-kaydi.jsonl` olan bir klasörde ilk açılış → tüm satırlar, kullanıcılar, oturumlar, işlem kaydı korunur; ikinci açılışta tekrar taşınmaz. (Görev 2 testi `tasima_ikinci_acilista_tekrarlanmaz`)
2. **Excel'de Türkçe/boşluklu/küçük harf kodlar ve sayı biçimleri** ("k12-4410-001 ", "1.234,5", tarih hücresi) → normalize edilerek eşleşir; aynı dosya iki kez yüklenince kayıt çoğalmaz. (Görev 7 `ayni_dosya_iki_kez`)
3. **Silinmek istenen ama başka kayıtların bağlı olduğu tanım** (rotada kullanılan makine grubu, reçetede ürün) → silinmez, "pasif yap" önerilir, hangi kayıtların bağlı olduğu söylenir. (Görev 6 `bagli_kayit_silinemez`)
4. **Döngüsel reçete** (A → B → A) ve rotada tekrarlanan sıra no → reddedilir, hangi satır olduğu söylenir. (Görev 6 `recete_dongu_reddedilir`, `rota_sira_tekil`)
5. **Yedek çalışırken yazma / sunucu ani kapanması** → `fkt.db` bozulmaz; yedek dosyası açılabilir ve geri yüklenebilir. (Görev 3 `yedek_yazim_sirasinda_tutarli`)

---

## Dosya yapısı

| Dosya | Sorumluluk |
|---|---|
| `app/lib/db.js` (yeni) | Bağlantı aç/kapat, PRAGMA'lar, `migrate(db)`, `tx(fn)`, deneysel uyarı susturma |
| `app/lib/migrations/001-temel.sql` (yeni) | `belge`, `islem_kaydi`, `yetki` tabloları |
| `app/lib/migrations/002-tanimlar.sql` (yeni) | Ana veri tabloları (bkz. Görev 6 şema tablosu) |
| `app/lib/store.js` (değişir) | Aynı API; kalıcılık SQLite; JSON'dan taşıma |
| `app/lib/backup.js` (değişir) | `VACUUM INTO` yedek, 15 dk zamanlayıcı, `.db` + eski `.json.gz` geri yükleme, sıfırlama |
| `app/lib/paths.js`, `server.js`, `lib/discovery.js` (değişir) | `ortakKlasor` ayrımı, kayıt ortak klasörde |
| `app/lib/ops.js`, `lib/files.js`, `lib/import-excel.js` (değişir) | Stok karşılaştırma akışı |
| `app/lib/auth.js` (değişir) | Yeni roller, `yetkili(user, modul, eylem)` |
| `app/lib/tanim/sema.js` (yeni) | Varlık şeması kaydı (alanlar, tipler, referanslar, tekil anahtar, Excel başlıkları) |
| `app/lib/tanim/servis.js` (yeni) | Genel CRUD + doğrulama + bağlı kayıt kontrolü + işlem kaydı |
| `app/lib/tanim/excel.js` (yeni) | Şablon üret, yükleme önizleme, uygula |
| `app/lib/tanim/rotalar.js` (yeni) | `/api/tanim/...` REST |
| `app/public/screens/tanimlar.js` (yeni) | Genel liste/form/yükleme ekranı, rota ve reçete düzenleyici, yetki matrisi |
| `app/public/app.js`, `index.html` (değişir) | Menüye "Tanımlar" grubu, ekran kaydı |
| `app/test/unit/*.test.js` (yeni) | `node --test` birim testleri |
| `app/test/kabul-asama1.js` (yeni) | Aşama 1 kabul testi (HTTP) |
| `tools/ornek_tanim_uret.py` (yeni) | Örnek ana veri Excel'leri |

---

### Task 1: SQLite bağlantısı ve migration

**Files:**
- Create: `app/lib/db.js`, `app/lib/migrations/001-temel.sql`
- Test: `app/test/unit/db.test.js`

**Interfaces:**
- Produces: `openDb(file: string): DatabaseSync` (PRAGMA'lar uygulanmış, migration'lar çalışmış); `migrate(db): number` (uygulanan son sürüm, `PRAGMA user_version`); `tx(db, fn: () => T): T` (BEGIN IMMEDIATE / COMMIT / hata → ROLLBACK ve yeniden fırlat).
- `001-temel.sql`:
  - `belge(ad TEXT PRIMARY KEY, icerik TEXT NOT NULL, guncellendi TEXT NOT NULL)`
  - `islem_kaydi(id TEXT PRIMARY KEY, zaman TEXT NOT NULL, kullanici TEXT, kullanici_ad TEXT, islem TEXT NOT NULL, hedef TEXT, once TEXT, sonra TEXT, ayrinti TEXT)` + indeksler `(zaman)`, `(kullanici)`, `(islem)`
  - `yetki(rol TEXT, modul TEXT, eylem TEXT CHECK(eylem IN ('gor','yaz')), izin INTEGER NOT NULL, PRIMARY KEY(rol,modul,eylem))`

- [ ] **Step 1: Testleri yaz** — `db.test.js`:
  - `acilista_pragmalar`: `journal_mode` = `wal`, `foreign_keys` = 1.
  - `migration_bir_kez`: aynı dosyada `openDb` iki kez → `user_version` = 1, ikinci açılış hata vermez.
  - `tx_hata_geri_alir`: `tx` içinde insert + throw → satır yok; hata dışarı fırlar.
  - `deneysel_uyari_yok`: `openDb` çağıran alt süreç stderr'inde `ExperimentalWarning` geçmez.
- [ ] **Step 2: Çalıştır, başarısız olduğunu gör** — `cd fkt-takip/app && node --test test/unit/db.test.js` → FAIL (modül yok).
- [ ] **Step 3: `lib/db.js`'i yaz.** Migration dosyaları `lib/migrations/NNN-*.sql`, ada göre sıralı; `user_version` < NNN olanlar sırayla `db.exec` ile tek transaction'da. Uyarı: `process.emitWarning` geçici sarmalanıp `SQLite` içeren `ExperimentalWarning` yutulur, `require('node:sqlite')` sonrası geri alınır.
- [ ] **Step 4: Testleri çalıştır** → PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat(db): node:sqlite bağlantısı ve migration"`

### Task 2: Store'u SQLite'a taşı (API aynı kalır)

**Files:**
- Modify: `app/lib/store.js`, `app/lib/app.js:126-145` (işlem kaydı sorgusu)
- Test: `app/test/unit/store.test.js`

**Interfaces:**
- Consumes: `openDb`, `tx` (Task 1).
- Produces (Store, mevcut isimler korunur): `new Store(dataDir)`, `load()`, `state`, `changed(kind)`, `saveNow()`, `log(user, action, target, before, after, detail) → kayıt`, `replaceAll(state, audit|null)`, `dataDir`, `listeners`, `rev`; **yeni:** `db: DatabaseSync`, `auditQuery({kullanici, islem, bas, bit, metin, limit}) → {toplam, kayitlar, islemler, kullanicilar}`, `auditAll() → kayıt[]` (yedek/Excel için). `store.audit` dizisi **kaldırılır**; `app.js` ve `backup.js` bu iki fonksiyona geçer. `moveTo` kaldırılır (Task 3 yerine `ortakKlasor` getirir).
- Kalıcılık: `state` → `belge` tablosunda `ad='siparis'` (JSON). `saveNow` = `INSERT OR REPLACE`. `log` = doğrudan `INSERT INTO islem_kaydi` (sütun eşleşmesi: `at→zaman, user→kullanici, userName→kullanici_ad, action→islem, target→hedef, before/after→JSON metin, detail→ayrinti`); dönen nesne eski alan adlarını taşır (arayüz değişmez).
- Taşıma: `load()` sırasında `belge` boşsa ve `dataDir/veri.json` varsa → içe al, `islem-kaydi.jsonl` satırlarını aktar, iki dosyayı `dataDir/eski-veri/` içine taşı, işlem kaydına `VERİ TAŞINDI` yaz.

- [ ] **Step 1: Testleri yaz** — `store.test.js` (geçici klasörde):
  - `bos_baslangic`: yeni klasörde `load()` → `state.lines` boş, `fkt.db` oluştu.
  - `kaydet_yeniden_ac`: satır ekle, `saveNow()`, yeni `Store` ile `load()` → satır var.
  - `json_tasima`: hazır `veri.json` (2 satır, 1 kullanıcı) + `islem-kaydi.jsonl` (3 kayıt) → `load()` sonrası 2 satır, 1 kullanıcı, `auditQuery({}).toplam` = 4 (3 + `VERİ TAŞINDI`), dosyalar `eski-veri/` altında.
  - `tasima_ikinci_acilista_tekrarlanmaz`: aynı klasörde ikinci `load()` → toplam kayıt hâlâ 4.
  - `audit_filtre`: `kullanici`, `islem`, `metin` (Türkçe büyük/küçük harf duyarsız: "irs-2" "IRS-2" bulur), `bas/bit` tarih filtreleri.
- [ ] **Step 2: Çalıştır** → FAIL.
- [ ] **Step 3: `store.js`'i yeniden yaz; `app.js`'teki `/api/islem-kaydi` ve `/api/islem-kaydi/excel` rotalarını `auditQuery`/`auditAll`'a geçir; `backup.js` içindeki `this.store.audit` kullanımlarını `auditAll()` ile değiştir.**
- [ ] **Step 4: Birim testleri + mevcut kabul testi** — `node --test test/unit && node test/kabul.js` → PASS, `SONUÇ: 78/78`.
- [ ] **Step 5: Commit** — `feat(store): kalıcılık SQLite, JSON'dan otomatik taşıma`

### Task 3: Yerel/ortak klasör ayrımı ve 15 dakikalık yedek

**Files:**
- Modify: `app/lib/paths.js`, `app/server.js`, `app/lib/discovery.js`, `app/lib/backup.js`, `app/lib/app.js` (yerel ayarlar rotası), `app/public/app.js` (`adminConn`, sihirbaz adım 1)
- Test: `app/test/unit/backup.test.js`

**Interfaces:**
- `LocalConfig.data`: `veriKlasoru` (varsayılan `<yerel>/veri`, yerel disk), **yeni** `ortakKlasor` (varsayılan boş = `<yerel>/ortak`). Eski kurulumda `veriKlasoru` bir ağ yolu (`\\` ile başlayan ya da `fs.statSync` ile erişilen ağ sürücüsü tespit edilemiyorsa yalnız `\\`) ise: değer `ortakKlasor`'a taşınır, `veriKlasoru` yerel varsayılana döner, oradaki `veri.json` Task 2 taşımasıyla içe alınır.
- `Registration` ve `findServer` `ortakKlasor`'u kullanır.
- `Backup`: `dir` = `<ortakKlasor>/yedekler`; `create(reason, user) → dosyaYolu` (`VACUUM INTO '<dir>/yedek_<zaman>_<reason>.db'`); `startTimers()` (15 dk aralık + günlük); `prune()` — 15 dk yedeklerinden son 96'sı, günlüklerden son `yedekSakla`; `restore(buf, user)` — `.db` (SQLite başlığı "SQLite format 3") veya eski `.json.gz` biçimi; önce `create('geri-yukleme-oncesi')`; `.db` geri yüklemede bağlantı kapatılır, dosya değiştirilir, `openDb` ile yeniden açılır, oturumlar korunur (Task 2'deki kural). `buffer()` → indirme için yeni bir `VACUUM INTO` geçici dosyasının içeriği. `reset` davranışı değişmez.
- `/api/yerel-ayarlar` `ortakKlasor` alanını kabul eder (yazılabilirlik kontrolü), `veriKlasoru` değişikliği reddedilir ("yerel diskte kalmalı; taşımak için yedek alıp yeni bilgisayarda geri yükleyin").

- [ ] **Step 1: Testleri yaz** — `backup.test.js`:
  - `yedek_ac_ve_say`: 3 satırlı store → `create('elle')` → dosya `openDb` ile açılır, `belge` içinde 3 satır.
  - `yedek_yazim_sirasinda_tutarli`: yedek alırken aynı anda 200 `log()` çağrısı → yedek açılır, `PRAGMA integrity_check` = `ok`.
  - `db_geri_yukle`: yedek al, satırları sil, `restore(yedekBuf)` → 3 satır geri, `geri-yukleme-oncesi` yedeği var, mevcut oturum token'ı hâlâ geçerli.
  - `eski_json_gz_geri_yukle`: önceki sürümün `.json.gz` biçimi (testte üretilir) → içe alınır.
  - `prune_sinirlar`: 100 adet sahte `_15dk` yedeği → `prune()` sonrası 96.
  - `ag_yolu_ortak_klasore_tasinir`: `veriKlasoru: '\\\\SUNUCU\\Ortak\\veri'` olan yerel ayarlar → `LocalConfig` yüklendikten sonra `ortakKlasor` bu değer, `veriKlasoru` yerel.
- [ ] **Step 2: Çalıştır** → FAIL.
- [ ] **Step 3: Uygula.** Sunucu açılışında `backup.startTimers()`; kayıt (`sunucu.json`) ortak klasöre.
- [ ] **Step 4: `node --test test/unit && node test/kabul.js`** → PASS (kabul testindeki yedek bölümü `.db` indirilip geri yüklenecek şekilde güncellenir; kontrol sayısı aynı kalır).
- [ ] **Step 5: Commit** — `feat(yedek): VACUUM INTO, 15 dk yedek, ortak klasör ayrımı`

### Task 4: Stok kaynağı bu sistem — ERP stok tablosu karşılaştırması

**Files:**
- Modify: `app/lib/ops.js` (`importStock`), `app/lib/files.js`, `app/lib/app.js`, `app/public/app.js` (Dosyalar ekranı), `app/test/kabul.js`
- Test: `app/test/unit/stok-karsilastirma.test.js`

**Interfaces:**
- `importStock(store, user, totals, meta, mode)`: `mode` yalnız `'baslangic'` (hiç stok hareketi yokken) veya `'karsilastir'`. Hareket varken gelen her stok tablosu `karsilastir` olur ve **hareket üretmez**; dönen sonuç `{mod:'karsilastir', farklar:[{kod, ad, sistem, erp, fark}], esit:number}` (fark ≠ 0 olanlar, |fark| büyükten küçüğe).
- Dosya kaydı durumu: `'KARŞILAŞTIRMA'`; sonuç dosya kaydında saklanır.
- Yeni rota `POST /api/dosya/:id/stok-onay` body `{kodlar: string[]}` (rol: planlama veya yönetici) → seçilen her kod için `SAYIM` hareketi (`qty = erp − mevcut`), not: "ERP stok tablosu <dosya> onayı"; işlem kaydı `STOK FARKI ONAYLANDI`. Aynı kod aynı dosyadan ikinci kez onaylanamaz.
- Dosyalar ekranı: `KARŞILAŞTIRMA` dosyasında fark tablosu (Kod, Ad, Sistem, ERP, Fark, ☐ seç) + "Seçilenleri uygula". `ONAY BEKLİYOR` durumu ve "sayım/ekleme olarak işle" düğmeleri kaldırılır.

- [ ] **Step 1: Testleri yaz:**
  - `ilk_tablo_baslangic`: hareket yokken → `BASLANGIC` hareketleri, stok = DEPO toplamı.
  - `sonraki_tablo_hareket_uretmez`: üretim girişi sonrası ikinci tablo → hareket sayısı değişmez, `farklar` beklenen fark değerlerini içerir.
  - `onay_secilenleri_esitler`: 2 koddan 1'i onaylanır → yalnız o kodun stoğu ERP değerine eşit, diğeri değişmez.
  - `ikinci_onay_reddedilir`: aynı kod tekrar → 400.
- [ ] **Step 2: FAIL gör.**
- [ ] **Step 3: Uygula.** `kabul.js` 12. bölümdeki "onaya bekletildi" kontrolünü "KARŞILAŞTIRMA durumunda, hareket üretmedi" olarak güncelle.
- [ ] **Step 4: `node --test test/unit && node test/kabul.js`** → PASS.
- [ ] **Step 5: Commit** — `feat(stok): ERP stok tablosu yalnız karşılaştırma üretir`

### Task 5: Roller ve yetki matrisi

**Files:**
- Modify: `app/lib/auth.js`, `app/lib/app.js` (rota tanımı ve kontrol), `app/public/app.js` (kullanıcı formu rol listesi)
- Test: `app/test/unit/yetki.test.js`

**Interfaces:**
- `ROLES = { yonetici:'Yönetici', planlama:'Planlama', kullanici:'Kullanıcı', kalite:'Kalite', bakim:'Bakım', depo:'Depo/Sevkiyat', operator:'Operatör', izleyici:'İzleyici' }`.
- Mevcut rota seviyeleri için `RANK = { izleyici:1, operator:1, kalite:2, bakim:2, depo:2, kullanici:2, planlama:2, yonetici:3 }` (mevcut rotalar değişmeden çalışır).
- `MODULLER = ['siparis','tanim','uretim','kalip','bakim','personel','kasa','kalite','stok','sevkiyat','rapor','yonetim']`.
- `yetkili(store, user, modul, eylem: 'gor'|'yaz'): boolean` — yönetici her zaman true; diğerleri `yetki` tablosundan, yoksa `VARSAYILAN_YETKI[rol][modul]` (`'yaz'` ⊃ `'gor'`). Varsayılanlar: planlama: tanim/siparis/uretim/stok/rapor yaz, diğerleri gör; kullanici: siparis/sevkiyat/stok/uretim yaz, tanim gör; kalite: kalite yaz, tanim/uretim gör; bakim: bakim/kalip yaz, tanim gör; depo: stok/sevkiyat/kasa yaz, tanim gör; operator: hiçbiri (atölye arayüzü Aşama 2); izleyici: tümü gör (yonetim hariç).
- Rota tanımına modül yetkisi: `R(method, pattern, { modul, eylem }, handler)` biçimi de kabul edilir; mevcut string rol biçimi çalışmaya devam eder.
- `GET /api/yetki` (yönetici) → `{roller, moduller, matris: {rol: {modul: 'yok'|'gor'|'yaz'}}}`; `PUT /api/yetki` body aynı `matris` → `yetki` tablosuna yazılır, işlem kaydı `YETKİ DEĞİŞTİ` (önce→sonra yalnız değişen hücreler).

- [ ] **Step 1: Testleri yaz:** `varsayilan_matris` (planlama tanim yaz true, depo tanim yaz false), `yonetici_her_zaman`, `matris_degisikligi_uygulanir` (depo tanim yaz → true), `eski_roller_calisir` (kullanici rolü mevcut `kullanici` seviyeli rotada 200).
- [ ] **Step 2: FAIL gör.**
- [ ] **Step 3: Uygula.**
- [ ] **Step 4: `node --test test/unit && node test/kabul.js`** → PASS.
- [ ] **Step 5: Commit** — `feat(yetki): yeni roller ve modül yetki matrisi`

### Task 6: Ana veri şeması, migration ve genel servis

**Files:**
- Create: `app/lib/migrations/002-tanimlar.sql`, `app/lib/tanim/sema.js`, `app/lib/tanim/servis.js`
- Test: `app/test/unit/tanim-servis.test.js`

**Tablolar** (her tabloda ayrıca `id INTEGER PRIMARY KEY`, `aktif INTEGER DEFAULT 1`, `olusturma TEXT`, `guncelleme TEXT`, `guncelleyen TEXT`, `surum INTEGER DEFAULT 1`; **tekil anahtar** kalın):

| Varlık (`ad`) | Sütunlar |
|---|---|
| `alan` | **kod**, ad, sira INTEGER |
| `makine_grubu` | **kod**, ad, alan_id→alan |
| `makine` | **kod**, ad, grup_id→makine_grubu, alan_id→alan, sayac_var INTEGER(0/1), durum ∈ {CALISIYOR, ARIZALI, BAKIMDA, PASIF}, notlar |
| `urun` | **kod**, ad, tip ∈ {HAMMADDE, YARI_MAMUL, MAMUL}, birim, resim_no, rvz |
| `recete` | **ust_id→urun + alt_id→urun**, miktar REAL>0, birim, fire_payi REAL (%) ≥0 |
| `rota_adim` | **urun_id→urun + sira INTEGER**, operasyon, alan_id→alan, grup_id→makine_grubu (boş olabilir), hazirlik_dk REAL≥0, birim_sure_dk REAL≥0 (boş = tanımsız), kalip_gerekli INTEGER, kontrol_adimi INTEGER |
| `kalip` | **kod**, ad, tip, omur_baski INTEGER>0, bakim_periyot_baski INTEGER (boş olabilir), baslangic_baski INTEGER≥0, sahibi ∈ {FKT, MUSTERI}, cari_id→cari (sahibi MUSTERI ise zorunlu), konum, durum ∈ {DEPODA, MAKINEDE, BAKIMDA, ARIZALI, HURDA} |
| `kalip_urun` | **kalip_id→kalip + urun_id→urun**, goz_sayisi INTEGER≥1, rota_sira INTEGER (hangi adımda) |
| `cari` | **kod**, ad, tur ∈ {MUSTERI, TEDARIKCI, DIGER} |
| `kasa_tipi` | **kod**, ad, olcu, kapasite INTEGER, depozito REAL (boş) |
| `kasa` | **barkod**, tip_id→kasa_tipi, durum ∈ {BOS, DOLU, HASARLI, KAYIP}, konum_tur ∈ {ALAN, CARI, DEPO}, konum_alan_id→alan, konum_cari_id→cari |
| `personel` | **sicil**, ad, alan_id→alan, vardiya_id→vardiya, giris_tarihi |
| `yetkinlik` | **personel_id→personel + grup_id→makine_grubu**, seviye ∈ {1,2,3} (1 öğrenci, 2 yetkin, 3 eğitmen) |
| `neden` | **tur + kod**, tur ∈ {FIRE, DURUS, KALITE_RED}, ad, planli INTEGER (yalnız DURUS), kisiye_yazilir INTEGER (DURUS; varsayılan 0) |
| `vardiya` | **kod**, ad, baslangic TEXT 'HH:MM', bitis TEXT 'HH:MM', mola_dk INTEGER≥0 |

**Interfaces:**
- `sema.js` → `VARLIKLAR: { [ad]: { tablo, baslik (Türkçe), alanlar: [{ ad, etiket, tip: 'metin'|'sayi'|'tamsayi'|'evethayir'|'secim'|'ref'|'saat'|'tarih', zorunlu?, secenekler?, ref?: varlikAd, refAlan?: 'kod' (Excel'de referans koduyla yazılır), min?, kosul? }], tekil: string[], ust?: { varlik, alan } (alt tablolar: recete→urun, rota_adim→urun, kalip_urun→kalip, yetkinlik→personel), modul: 'tanim' } }`.
- `servis.js`:
  - `listele(db, varlik, { ara?, aktif?, ustId? }) → kayit[]` (ref alanları ayrıca `<alan>_kod`, `<alan>_ad` ile döner).
  - `getir(db, varlik, id) → kayit`.
  - `kaydet(store, user, varlik, veri, { id?, beklenenSurum? }) → kayit` — doğrulama (zorunlu, tip, seçenek, min, ref var mı, tekil çakışma, koşullar), `surum` çakışmasında `OpError(409, {cakisma:true, mevcut})`, işlem kaydı `TANIM EKLENDİ|GÜNCELLENDİ` (önce→sonra yalnız değişen alanlar).
  - `sil(store, user, varlik, id)` — bağlı kayıt varsa `OpError(409, { bagli: [{varlik, adet}] })`, mesaj "Bu kayıt kullanılıyor; pasif yapabilirsiniz"; yoksa siler, işlem kaydı `TANIM SİLİNDİ`.
  - `receteDongusu(db, ustId, altId) → string[]|null` (döngü yolu kodları).
  - `normalizeKod(s) → string` (kırp, büyük harf `tr-TR` değil **en-US** büyük harf: "i"→"I"; ERP kodlarıyla aynı kural `util.normCode`).
- Kod normalizasyonu, sayı/tarih dönüşümü `lib/util.js`'teki `normCode`, `toNum`, `toISODate` ile yapılır.

- [ ] **Step 1: Testleri yaz** (`tanim-servis.test.js`, bellek içi `openDb(':memory:')`):
  - `zorunlu_ve_tip`: `makine` kodsuz → hata mesajı "Kod zorunlu"; `rota_adim.birim_sure_dk = -1` → "0 veya daha büyük olmalı".
  - `ref_yoksa_hata`: `makine.grup_id` olmayan grup → "Makine grubu bulunamadı".
  - `tekil_cakisma`: aynı `kalip.kod` iki kez → 409 değil 400 "Bu kod zaten var: K-01".
  - `surum_cakismasi`: iki kullanıcı aynı `beklenenSurum` ile güncelleme → ikincisi 409 `cakisma:true`.
  - `bagli_kayit_silinemez`: rotada kullanılan `makine_grubu` silinemez, `bagli` = `[{varlik:'rota_adim', adet:1}]`; `aktif=0` yapılabilir.
  - `recete_dongu_reddedilir`: A→B, B→C kayıtlıyken C→A → hata "Döngü: C → A → B → C".
  - `rota_sira_tekil`: aynı ürün aynı sıra → "Bu üründe 20. sıra zaten var".
  - `kalip_musteri_cari_zorunlu`: `sahibi=MUSTERI`, `cari_id` boş → hata.
  - `islem_kaydi_degisen_alanlar`: güncellemede `once`/`sonra` yalnız değişen alanları içerir.
- [ ] **Step 2: FAIL gör.**
- [ ] **Step 3: `002-tanimlar.sql` (FOREIGN KEY'ler, tekil indeksler, CHECK'ler), `sema.js`, `servis.js`'i yaz.** SQL CHECK'ler son savunma hattıdır; kullanıcıya giden Türkçe mesajları servis üretir.
- [ ] **Step 4: Testler** → PASS.
- [ ] **Step 5: Commit** — `feat(tanim): ana veri şeması ve genel servis`

### Task 7: Excel şablonu ve toplu yükleme (önizleme → uygula)

**Files:**
- Create: `app/lib/tanim/excel.js`
- Test: `app/test/unit/tanim-excel.test.js`

**Interfaces:**
- `sablon(varlik) → Promise<Buffer>` — sayfa 1 `Veri`: başlıklar = alan `etiket`leri (ref alanlarda "… Kodu"), zorunlu başlıklar kalın + `*`; sayfa 2 `Açıklama`: her sütunun tipi, seçenekleri, örneği. Seçim alanlarına Excel veri doğrulama listesi.
- `onizle(db, varlik, buf) → { satirlar: [{ excelSatir, islem: 'EKLE'|'GUNCELLE'|'AYNI'|'HATA', veri, hatalar: string[] }], ozet: { ekle, guncelle, ayni, hata } }` — başlıklar `normHead` ile eşleşir (etiket veya alan adı), referanslar kodla çözülür, satırlar tekil anahtarla mevcut kayıtla karşılaştırılır; aynı dosyada tekrar eden tekil anahtar → ikinci satır HATA "Dosyada tekrar (satır N)".
- `uygula(store, user, varlik, buf, { hataliSatirlariAtla: boolean }) → ozet` — tek `tx` içinde; hata varsa ve `hataliSatirlariAtla` false ise hiçbir şey yazılmaz. İşlem kaydı `TANIM İÇE AKTARILDI` (dosya adı, özet).
- Alt varlıklar (recete, rota_adim, kalip_urun, yetkinlik) üst kodu sütunuyla gelir (ör. "Ürün Kodu", "Sıra").
- Yükleme sırası önerisi şablon açıklamasında: alan → makine grubu → makine → ürün → reçete → rota → cari → kalıp → kalıp-ürün → kasa tipi → kasa → vardiya → personel → yetkinlik → neden.

- [ ] **Step 1: Testleri yaz:**
  - `sablon_baslik_ve_dogrulama`: `makine` şablonu → başlıklar `Kod*, Ad*, Makine Grubu Kodu*, Alan Kodu*, Sayaç Var, Durum, Notlar`; `Durum` sütununda liste doğrulaması.
  - `onizle_ekle_guncelle_ayni_hata`: 4 satır (yeni, değişen, aynı, ref'i olmayan) → özet `{ekle:1, guncelle:1, ayni:1, hata:1}`, hata metni "Makine grubu bulunamadı: ABK-9".
  - `kod_normalize`: `" abk-01 "` ve `"ABK-01"` aynı kayıt sayılır; `"1.234,5"` → 1234.5; Excel tarih hücresi → `YYYY-MM-DD`.
  - `ayni_dosya_iki_kez`: `uygula` iki kez → kayıt sayısı değişmez, ikinci özet `{ayni: n}`.
  - `hatada_hicbir_sey_yazilmaz`: 1 hatalı satır, `hataliSatirlariAtla:false` → kayıt sayısı değişmez; `true` → geçerliler yazılır.
  - `dosyada_tekrar`: aynı kod iki satırda → ikinci HATA.
- [ ] **Step 2: FAIL gör.**
- [ ] **Step 3: Uygula** (exceljs; okuma için mevcut `import-excel.js` içindeki `cellVal` yardımcı fonksiyonu dışa açılır ve kullanılır).
- [ ] **Step 4: PASS.**
- [ ] **Step 5: Commit** — `feat(tanim): Excel şablon ve önizlemeli toplu yükleme`

### Task 8: Tanım REST uçları

**Files:**
- Create: `app/lib/tanim/rotalar.js`; Modify: `app/lib/app.js` (kayıt), `snapshot` değişmez
- Test: `app/test/unit/tanim-api.test.js` (sunucuyu `createApp` ile bellek içinde kurar, rastgele port)

**Interfaces** (hepsi modül `tanim`; okuma `gor`, yazma `yaz`):
- `GET /api/tanim` → `{ varliklar: [{ ad, baslik, alanlar, tekil, ust }] }` (arayüz şemayı buradan alır).
- `GET /api/tanim/:varlik?ara=&aktif=&ust=` → `{ kayitlar }`
- `POST /api/tanim/:varlik` (body veri) → `{ kayit }`; `PUT /api/tanim/:varlik/:id` (body `{veri, surum}`) → `{ kayit }`; `DELETE /api/tanim/:varlik/:id` → `{ ok }` / 409 `{ bagli }`.
- `GET /api/tanim/:varlik/sablon` → xlsx (`Content-Disposition: <Başlık>_sablon.xlsx`).
- `POST /api/tanim/:varlik/onizle` (ham gövde, `x-dosya-adi`) → önizleme; `POST /api/tanim/:varlik/uygula?atla=1` → özet.
- `GET /api/tanim/:varlik/excel` → mevcut kayıtların şablon biçiminde dışa aktarımı (doldur-geri-yükle döngüsü).
- Her değişiklikte `store.changed('tanim')` (SSE ile istemciler tazelenir).

- [ ] **Step 1: Testleri yaz:** `izleyici_okur_yazamaz` (GET 200, POST 403), `planlama_yazar`, `bilinmeyen_varlik_404`, `disa_aktar_geri_yukle_ayni` (excel → onizle → hepsi AYNI), `sse_tanim_degisti` (POST sonrası `degisti` olayı `kind:'tanim'`).
- [ ] **Step 2: FAIL gör.** **Step 3: Uygula.** **Step 4: PASS.**
- [ ] **Step 5: Commit** — `feat(tanim): REST uçları`

### Task 9: Tanımlar arayüzü

**Files:**
- Create: `app/public/screens/tanimlar.js`; Modify: `app/public/index.html` (script), `app/public/app.js` (NAV, `SCREENS` kaydı, `adminUsers` rol listesi, yetki matrisi sekmesi), `app/public/styles.css`
- Test: `app/test/ui-asama1.js` (Playwright)

**Davranış:**
- Menüde yeni grup **Tanımlar**: Alanlar, Makineler (gruplar sekmesiyle), Ürünler, Rotalar, Reçeteler, Kalıplar, Kasalar (tipler sekmesiyle), Cariler, Personel (yetkinlik sekmesiyle), Nedenler, Vardiyalar. Rota `#/tanim/<varlik>`.
- Genel liste ekranı: mevcut `tbl()` bileşeni; sütunlar şemadan; "Pasifleri göster" kutusu; satır tıklayınca form (modal) — alan tipine göre input/select/ref seçici (datalist, kod + ad); kaydette 409 `cakisma` → mevcut çakışma penceresi deseni; silmede 409 `bagli` → "Kullanılıyor: 3 rota adımı. Pasif yapılsın mı?".
- Üstte: "Şablon indir", "Excel'den yükle" (global dosya seçici → önizleme modalı: özet + hata satırları tablosu + "Hatalıları atlayarak uygula"/"Uygula"), "Excel'e aktar".
- **Rota düzenleyici** (`#/tanim/rota_adim`): solda ürün seçimi, sağda adımlar tablosu (sıra, operasyon, alan, makine grubu, hazırlık, birim süre, kalıp gerekli, kontrol); yukarı/aşağı ile sıra değiştirme (sıra 10'ar artar); birim süresi boş adımlar "◷ süre tanımsız" rozetiyle.
- **Reçete görünümü** (`#/tanim/recete`): ürün seç → çok seviyeli ağaç (girintili liste, her seviyede miktar × üst miktar), alt ürün ekle/çıkar.
- **Kalıp ekranı**: liste sütunlarında Ömür (baskı), Başlangıç baskı, Ürettiği ürünler (göz sayısıyla). (Ömür yüzdesi Aşama 3.)
- **Yetki matrisi** (Yönetim → "Yetkiler" sekmesi): rol × modül tablosu, hücre select `yok/gör/yaz`, kaydet.
- Operatör rolü web arayüzüne girince: "Atölye ekranı Aşama 2'de gelecek" bilgisi + çıkış (Aşama 2'de `/atolye`).
- Yetkisi `gor` olan kullanıcıda düzenle/sil/yükle düğmeleri görünmez.

- [ ] **Step 1: UI testini yaz** (`ui-asama1.js`): yönetici girişi → Alanlar'a 3 kayıt formla; Makineler şablonu indir (indirme olayı, dosya adı `Makineler_sablon.xlsx`); örnek `makine.xlsx` yükle → önizlemede `ekle` sayısı görünür → uygula → listede kayıt sayısı; rota düzenleyicide adım ekle + sırasını değiştir; reçete ağacında 2 seviye görünür; izleyici kullanıcıda "Excel'den yükle" düğmesi yok; telefon görünümünde `scrollWidth` ≤ 390; sayfa hatası (pageerror) yok.
- [ ] **Step 2: Çalıştır** → FAIL. `NODE_PATH=$(npm root -g) node test/ui-asama1.js`
- [ ] **Step 3: Uygula.**
- [ ] **Step 4: PASS** + mevcut `test/smoke-ui.js` PASS.
- [ ] **Step 5: Commit** — `feat(arayuz): tanımlar ekranları, rota/reçete düzenleyici, yetki matrisi`

### Task 10: Örnek ana veri, Aşama 1 kabul testi, paket ve kılavuz

**Files:**
- Create: `tools/ornek_tanim_uret.py`, `app/test/kabul-asama1.js`, `fkt-takip/ornek-veri/tanimlar/*.xlsx`
- Modify: `tools/paketle.sh` (test/ hariç, migrations dahil), `fkt-takip/paket/KULLANIM.txt` (Tanımlar, ortak klasör, 15 dk yedek, stok karşılaştırma), `app/test/ekran-goruntusu.js` + `tools/kilavuz_sunum.py` (Tanımlar slaytları), `fkt-takip/paket/KABUL-RAPORU.md`

**Örnek veri** (gerçek veriler gelene kadar; kod sistemi mevcut örneklerle uyumlu): 8 alan (Kesim, Büküm, Kaynak, Boya, Döşeme, Montaj, Kalite, Paket/Depo), 6 makine grubu, 12 makine, mevcut 12 malzeme + 6 hammadde + `KLT-2000-01` komple koltuk (3 seviyeli reçete), her ürüne rota, 10 kalıp (2'si müşteri malı), 3 kasa tipi + 50 kasa, 4 cari, 2 vardiya, 30 personel + yetkinlikler, 12 neden (fire/duruş/red). Bir dosyada kasıtlı 2 hatalı satır (`makine_hatali.xlsx`).

**Kabul testi** (`kabul-asama1.js`, HTTP, `test/kabul.js` yapısında, rapor çıktılı):
1. Eski sürüm veri klasörü (JSON) ile açılış → 63 satır, kullanıcılar, işlem kaydı korunmuş; `eski-veri/` oluşmuş.
2. 15 tanım dosyası şablon sırasıyla yüklenir → her biri beklenen ekle sayısı; ikinci yükleme → hepsi AYNI.
3. Hatalı dosya → önizleme 2 HATA, satır numaraları doğru; atlanarak uygula → geçerliler yazıldı.
4. Bağlı kayıt silme 409, döngüsel reçete reddi, yetki: depo rolü tanım yazamaz → matriste açılınca yazar.
5. Yedek: 15 dk zamanlayıcı testte 2 sn'ye düşürülür (`FKT_YEDEK_ARALIK_MS`) → `.db` yedeği oluşur, açılır, geri yüklenir.
6. ERP stok tablosu ikinci kez → KARŞILAŞTIRMA, hareket yok; onaylanan kod eşitlenir.
7. Mevcut `test/kabul.js` → 78/78.

- [ ] **Step 1: Örnek veri üreticisini ve kabul testini yaz.**
- [ ] **Step 2: Çalıştır** → tümü PASS: `node --test test/unit && node test/kabul.js && node test/kabul-asama1.js ../ornek-veri ../paket/KABUL-RAPORU-ASAMA1.md && NODE_PATH=$(npm root -g) node test/ui-asama1.js`
- [ ] **Step 3: Ekran görüntüleri + kılavuz** — `node test/ekran-goruntusu.js ../paket/ekran && python3 ../tools/kilavuz_sunum.py ../paket/ekran ../paket/Kullanim_Kilavuzu.pptx` (+ PDF), gözle kontrol.
- [ ] **Step 4: Paket** — `bash tools/paketle.sh && bash tools/tek-exe.sh`; paket içindeki `program/app` ile `FKT_ROOT=<geçici> node program/app/server.js` açılıp `/api/ping` yanıt verir.
- [ ] **Step 5: Commit + push** — `feat: Aşama 1 kabul testi, örnek ana veri, paket`
