# FKT Fabrika Yönetim Sistemi — Tasarım

Tarih: 20.11.2026 · Durum: onaylandı (20.11.2026) · Temel: `fkt-takip/` (mevcut sipariş takip sistemi)

## 1. Amaç ve neden

FKT'de (Kiel Seating Solutions, otobüs koltuğu) üretim bugün tamamen kâğıtla yönetiliyor: bir ürün kaç operasyondan
geçiyorsa her alana ayrı kâğıt veriliyor ve iş bu kâğıtlarla izleniyor. Hangi işin nerede olduğu, ne kadar fire
verildiği, kalıbın kaç baskı yaptığı, kimin ne kadar ürettiği ancak kâğıtlar toplanıp okunarak bilinebiliyor.

Hedef: fabrikayı **siparişten sevkiyata kadar** tek sistemde izlemek. Alanlardaki kâğıtların yerini tablet /
barkodla girilen kayıtlar alır; makine, rota, kalıp (envanter, baskı adedi, ömür), kasa, personel ve verimlilik
aynı veriden beslenir. Mevcut tedarikçi sipariş takibi (genel görünüm + PDF + FIFO stok + sevkiyat/etiket) bu
sistemin bir parçası olarak kalır.

Kullanıcılar: Malzeme Yönetimi ve Planlama (sahibi), planlama ekibi, alan operatörleri (tablet), kalite, bakım,
depo/sevkiyat, fabrika yönetimi (izleme).

## 2. Hedefler

- Alan kâğıtlarını kaldırmak: her iş emrinin her operasyonu sistemde başlar/biter; sağlam, fire, duruş girilir.
- Tanımlar: ürün, reçete (çok seviyeli), rota, makine, kalıp, kasa tipi, personel, neden kodları — Excel'den toplu
  yükleme ve ekrandan düzenleme.
- Kalıp ömrü: her kalıbın toplam baskı adedi, ömür yüzdesi, bakım uyarısı ve yeri anlık bilinir.
- Personel verimliliği ve fire oranı kişi / alan / makine bazında, operatörün kendi girişlerinden hesaplanır.
- Kasa takibi: barkodlu kasaların yeri ve içeriği, müşteride/tedarikçide bekleyen kasa bakiyesi.
- Yönetim panosu: geciken emirler, darboğaz alan, OEE, fire, kritik stok, ömrü dolan kalıplar.
- Kurulumsuz, internetsiz Windows çalışma; tarayıcı/tablet/telefondan erişim (mevcut ilkeler korunur).

## 3. Kapsam dışı (şimdilik)

- Muhasebe, fatura, maaş bordrosu, e-fatura/e-irsaliye entegrasyonu.
- ERP'ye geri yazma (ERP'den yalnızca okunur: genel görünüm dökümü).
- Makine PLC'lerinden canlı veri çekme (sayaç elle veya tablet girişiyle; arayüz ileride eklenebilecek şekilde).
- Personel kartlı giriş-çıkış (PDKS) donanımı; devam bilgisi elle veya PDKS Excel dökümünden alınır.
- Çok tesisli yapı.

## 4. Başarısızlık sayılacak durumlar (anti-hedefler)

- Operatör için kâğıttan daha yavaş olması: bir üretim girişi tabletten **3 dokunuş / 10 saniye** içinde bitmeli.
  Operatör giriş yapmayı bırakırsa tüm sistem çöker.
- Verinin güvenilmez olması: aynı giriş iki kez sayılırsa, kalıp baskısı veya stok sessizce yanlışlanırsa.
- Verimlilik ekranının "ceza aracı" gibi algılanması: standart süresi tanımlı olmayan iş verimliliğe katılmaz,
  duruşlar (malzeme yok, arıza) kişiye yazılmaz.
- Mevcut sipariş takip özelliklerinin bozulması.

## 5. Kısıtlar

- Windows, internetsiz, kurulum yok: resmi `node.exe` + `BASLAT.bat` (mevcut paketleme korunur).
- Tek sunucu bilgisayar, istemciler tarayıcıdan (PC, tablet, telefon). Aynı anda ~30–60 cihaz varsayımı.
- Arayüz Türkçe; renk tek başına anlam taşımaz (mevcut kural).
- Yetki kontrolü sunucuda.

## 6. Yaklaşımlar (seçilen: A)

| | Yaklaşım | Artı | Eksi |
|---|---|---|---|
| **A ✓** | Mevcut uygulamayı büyütmek; veri katmanını JSON'dan SQLite'a taşımak, modüler yapı | Kurulumsuz/internetsiz kalır; fabrikaya özel (kalıp ömrü, kasa) doğrudan yazılır; mevcut özellikler korunur | Tüm modüller sıfırdan yazılır, süre uzun |
| B | Odoo / ERPNext uyarlamak | Reçete, rota, bakım, İK modülleri hazır | Sunucu kurulumu ve bakımı; kalıp/kasa/Türkçe atölye ekranı yine özel geliştirme; fabrikaya değil yazılıma uyulur |
| C | PostgreSQL + BT yönetimli sunucu uygulaması | En sağlam, en ölçeklenebilir | BT desteği ve sunucu ister, başlangıç uzun |

A seçildi (kullanıcı kararı). İleride C'ye geçiş için veri katmanı tek bir modülde toplanır (SQL ile, ORM'siz).

## 7. Mimari

- **Çalışma ortamı:** Node 22 (paketteki resmi node.exe), yerleşik `node:sqlite` (ek modül/derleme yok).
  *Builder'a: deneysel uyarısı açılışta susturulur; Node 22.23'te API mevcut ve test edildi.*
- **Veritabanı:** tek dosya `fkt.db`, **sunucu bilgisayarın yerel diskinde** (ağ klasöründe SQLite güvenli değil).
  WAL modu. Yalnızca sunucu süreci yazar. Ortak ağ klasörü: sunucu kaydı (`sunucu.json`), izlenen klasör,
  otomatik yedekler. *Bu, mevcut "veri klasörü ortak ağda" kuralını değiştirir; kullanıcıya bildirilecek.*
- **Taşıma:** ilk açılışta mevcut `veri.json` + `islem-kaydi.jsonl` varsa SQLite'a aktarılır, eski dosyalar
  `eski-veri/` klasörüne yedeklenir. Mevcut kabul testi (78 kontrol) taşıma sonrası da geçmelidir.
- **Sunucu yapısı:** `lib/db.js` (bağlantı, şema sürümleri/migration), `lib/modules/<modul>/` (her modül: şema,
  servis fonksiyonları, rotalar, testler). Mevcut `ops.js`, `engine.js` sipariş modülüne taşınır.
- **Arayüz:** mevcut tek sayfa uygulama genişler; ekran sayısı arttığı için `public/screens/<modul>.js` dosyalarına
  bölünür (derleme aracı yok, düz `<script>`). Ayrı, sade **Atölye arayüzü** `/atolye` (büyük düğmeler, tablet).
- **Canlı güncelleme, çakışma uyarısı, işlem kaydı, yedek/geri yükleme, roller, keşif:** mevcut altyapı korunur;
  işlem kaydı tablosu tüm modüllerde kullanılır.
- **Kimlik:** her kayıt `kim`, `ne zaman` taşır. Operatör girişleri hem tableti kullanan hesaptan hem de seçilen /
  okutulan **personel sicilinden** bilinir (paylaşılan tablet senaryosu).

## 8. Veri modeli (tüm modüller, özet)

Ana veriler:
- `urun` (kod, ad, tip: hammadde/yarı mamul/mamul, birim, resim no, rvz, aktif)
- `recete` (üst ürün, alt ürün, miktar, birim, fire payı %) — çok seviyeli
- `rota` + `rota_adim` (ürün, sıra, operasyon, makine grubu, hazırlık dk, birim süre dk/adet, gerekli kalıp tipi
  / kalıp, kalıp göz sayısı, kontrol adımı mı)
- `makine_grubu` (ör. Abkant, Robot Kaynak) ve `makine` (kod, ad, grup, alan, durum, vardiya takvimi, sayaç var mı)
- `alan` (Kesim, Büküm, Kaynak, Boya, Döşeme, Montaj, Kalite, Paket/Depo — tanımlanabilir)
- `kalip` (kalıp no, ad, tip, ürettiği ürün(ler) ve göz sayısı, ömür limiti (baskı), bakım periyodu (baskı),
  başlangıç baskı sayısı, sahibi (FKT/müşteri), konum, durum: depoda/makinede/bakımda/arızalı/hurda)
- `kasa_tipi` (kod, ad, ölçü, kapasite, depozito var mı) ve `kasa` (barkod, tip, durum, konum)
- `personel` (sicil, ad, alan, vardiya, aktif) + `yetkinlik` (personel × makine grubu/operasyon, seviye)
- `neden` (tür: fire / duruş / kalite red; kod; ad; duruş planlı mı)
- `vardiya` (ad, başlangıç, bitiş, mola dk)

Hareket verileri:
- `is_emri` (no, ürün, miktar, termin, kaynak sipariş satırı, durum) + `is_emri_adim` (rota adımının kopyası:
  plan makine, plan kalıp, durum)
- `uretim_kaydi` (iş emri adımı, makine, kalıp, personel, vardiya, başlangıç, bitiş, sağlam, fire, fire nedeni,
  baskı adedi, giriş yapan cihaz/hesap) — **tüm verimlilik, kalıp baskısı ve ilerleme bu tablodan türetilir**
- `durus_kaydi` (makine, başlangıç, bitiş, neden, personel, iş emri adımı opsiyonel)
- `kalip_hareket` (kalıp, nereden, nereye, zaman, kim) ve `kalip_bakim` (tür, baskı sayacı, yapılan iş, kim)
- `makine_bakim` (periyodik/arıza, plan tarihi, yapılma, süre)
- `stok_hareket` (ürün, lot, miktar ±, tür, referans) — mevcut stok hareketlerinin genellemesi
- `kasa_hareket` (kasa, nereden, nereye, içerik: ürün+miktar+iş emri/sevkiyat, zaman)
- `devam` (personel, tarih, vardiya, giriş, çıkış, izin türü)
- `kalite_kayit` (tür: giriş/proses/final, ürün/lot/iş emri, sonuç, red miktarı, neden)
- Mevcut: sipariş satırları, sevkiyatlar, dosyalar, kullanıcılar, işlem kaydı.

Türetilen ölçüler:
- **Operasyon ilerlemesi:** adım *n*'in "gelen"i = adım *n−1*'in sağlamı (ilk adımda iş emri miktarı). Bekleyen =
  gelen − sağlam − fire. Fire sonraki adıma geçmez.
- **Kalıp baskı adedi:** üretim kaydında baskı girilmişse o; yoksa ⌈(sağlam + fire) ÷ göz sayısı⌉. Kalıp toplamı
  = başlangıç baskı + Σ baskı. Ömür % = toplam ÷ ömür limiti. Bakıma kalan = periyot − son bakımdan beri baskı.
  Uyarı eşikleri: %80 sarı, %95 kırmızı, bakım periyodu dolunca "bakım gerekli" (kalıp makineye takılmaya çalışılırsa uyarı).
- **Personel verimliliği** (dönem): Σ(sağlam × birim süre + hazırlık payı) ÷ Σ(fiili çalışma süresi − kişiye
  yazılmayan duruşlar). Standart süresi olmayan işler hariç tutulur ve ayrıca gösterilir.
- **Fire oranı:** fire ÷ (sağlam + fire); kişi, makine, kalıp, ürün, neden bazında.
- **OEE** (makine, dönem): kullanılabilirlik (planlı süre − duruş) ÷ planlı süre × performans (Σ sağlam+fire ×
  birim süre ÷ çalışma süresi) × kalite (sağlam ÷ toplam).
- **Kasa bakiyesi:** konum = son hareketin "nereye"si; müşteri/tedarikçi bazında dışarıdaki kasa sayısı ve süresi.

## 9. Aşamalar (her biri sahada tek başına kullanılabilir)

1. **Temel + Tanımlar:** SQLite'a geçiş ve taşıma; ürün, reçete, rota, alan, makine grubu/makine, kalıp, kasa tipi
   ve kasa, personel ve yetkinlik, neden kodları, vardiya. Her biri için liste/düzenleme ekranı, **Excel şablonu
   indir → doldur → yükle** (önizleme, hata satırları gösterilir, aynı dosya tekrar yüklenince çoğalmaz).
2. **İş emri + Atölye:** emir açma (plandaki eksikten veya elle), rotadan iş kartı oluşturma, A4 iş kartı (Code128 +
   adım listesi), `/atolye` tablet arayüzü (alan/makine seç → iş kartını okut veya listeden seç → başla / sağlam +
   fire + neden / duruş başlat-bitir), alan kuyrukları, iş emri × operasyon tablosu. Son adımın sağlamı mamul
   stoğuna girer (mevcut FIFO dağıtımına bağlanır). Reçete tüketimi: emir başlarken ya da adım tamamlanınca
   hammadde stoktan düşer (*varsayım: ilk adım başlarken, reçete × emir miktarı*).
3. **Kalıp + Makine bakım + Duruş:** kalıp baskı ve ömür ekranları, kalıp hareketleri (depo↔makine↔bakımhane),
   bakım kayıtları, makine bakım planı, duruş analizi.
4. **Personel:** devam (elle / PDKS Excel), vardiya planı, verimlilik ve fire raporları, yetkinlik matrisi
   (yetkisi olmayan personel makinede iş başlatınca uyarı).
5. **Kasa takibi:** kasa barkodları ve etiketleri, doldur/boşalt/sevk/iade hareketleri, sevkiyata kasa bağlama,
   müşteride bekleyen kasa raporu.
6. **Kalite + Planlama + Panolar:** giriş/proses/final kontrol, karantina, lot izlenebilirliği; kapasite yükü
   (alan/makine bazında kaç günlük iş), darboğaz; OEE ve yönetim panosu; tüm modüllerin Excel çıktısı.

Her aşamanın kendi kabul testi olur (mevcut `test/kabul.js` yaklaşımı: örnek veriyle API üzerinden + bağımsız hesap)
ve tarayıcı testi (Playwright, telefon + tablet görünümü).

## 10. Roller

Mevcut üç rol genişler: **Yönetici**, **Planlama** (tanımlar, emir, plan), **Operatör** (yalnızca atölye arayüzü,
kendi alanı), **Kalite**, **Bakım**, **Depo/Sevkiyat**, **İzleyici**. Rol × modül yetki tablosu sunucuda tek yerde
tanımlanır ve yöneticiden düzenlenebilir.

## 11. Kullanıcının verdiği kararlar

- Yaklaşım A (mevcut sistemi büyütmek).
- Kapsam: makine, rota, kalıp envanteri, baskı adedi, kalıp ömrü, kasa, sipariş, personel yönetimi ve verimliliği —
  "tam kapsamlı, siparişten sonuna kadar".
- Mevcut kurallar (internetsiz, kurulumsuz, Türkçe, renk tek başına anlam taşımaz, sunucu tarafı yetki, işlem kaydı).

## 12. Benim varsayımlarım (düzeltilebilir)

- "Kasa" = ürünlerin taşındığı, müşteriye gidip dönen kasa/sandık (koltuk iskeleti değil).
- Baskı adedi varsayılan olarak üretim girişinden hesaplanır; sayacı olan makinede sayaç değeri de girilebilir.
- Yapım sırası 9. bölümdeki gibidir.
- Veritabanı sunucu bilgisayarın yerel diskinde, yedekler ortak klasörde.
- Operatör girişleri iş emri adımı bazındadır (her parça/seri numarası ayrı izlenmez; lot bazında izlenebilirlik).

## 13. Builder'a bırakılanlar

Tablo/sütun adlarının ayrıntısı, ekran yerleşimleri (mevcut tasarım dili korunarak), migration aracı, test verisi
üreticisi, Excel şablonlarının sütun sırası, indeksler, sayfa bölme.

## 14. Değerlendirme sonrası kararlarım (builder check)

- **Kısmi akış:** adım *n*, adım *n−1* bitmeden başlayabilir; yalnızca gelmiş (sağlam) miktar kadar iş yapılabilir.
- **Kalite reddi ve tamir:** kontrol adımında red edilen miktar ya fire olur ya da **karantina** olarak bekler;
  karantinadan "tamir sonrası sağlam" (aynı adıma sağlam olarak döner) veya "hurda" (fire) olarak çıkar.
  Tamir ayrı bir rota adımı olarak izlenmez (ilk sürüm).
- **Lot:** hammadde için mal kabulde girilen tedarikçi lotu / irsaliye; üretilen ürün için iş emri numarası.
  Aşama 2'ye basit **mal kabul** ekranı eklenir (ürün, miktar, lot, irsaliye) — tüketim buradan düşer.
- **Mevcut UE- emirleri:** taşıma sırasında tek adımlı ("Genel üretim") iş emrine dönüştürülür, geçmişleri korunur.
- **Ürün kodu:** `urun.kod` = ERP "Malzeme Kodu" (sipariş satırlarıyla aynı anahtar).

## 15. Kullanıcının onayladığı kararlar (20.11.2026, "önerilerine uygun şekilde")

1. **Stok kaynağı bu sistemdir.** ERP stok tablosu yalnızca karşılaştırma için yüklenir: fark raporu üretir,
   kullanıcı satır satır onaylamadan stoğu değiştirmez. (Mevcut "SAYIM/eşitle" otomatik davranışı kaldırılır;
   ilk kurulumdaki başlangıç stoğu yüklemesi kalır.)
2. **Atölye:** tablet alana/makineye aittir (cihaz hesabı, rol Operatör); operatör **sicil kartını okutur**
   (Code128 sicil kartı sistemden basılır). Ayrı **USB/Bluetooth barkod okuyucu** (klavye gibi çalışır);
   kamera ile okuma yok. **Ekip çalışması** desteklenir: bir üretim kaydında birden fazla personel olabilir,
   sağlam/fire/süre ekipteki kişilere **eşit** bölünür. Bu yüzden `uretim_kaydi_personel` ara tablosu eklenir.
3. **Çok seviyeli ürün:** her yarı mamul **kendi iş emriyle** üretilir ve ara stoğa girer; üst ürünün emri
   alt parçaları stoktan tüketir. Planlama eksiği seviye seviye açar (üst ürünün eksiği → alt parça ihtiyacı).
4. **Sunucu:** sabit, sürekli açık bir sunucu bilgisayar (rol "Her zaman sunucu" önerilir). Veritabanı yedeği
   **15 dakikada bir** ortak klasöre (çalışma sırasında tutarlı kopya: SQLite `VACUUM INTO` / backup API) +
   günlük yedek. Sunucu bozulursa başka bilgisayar son yedekten açılır (en fazla ~15 dk veri kaybı).
   Otomatik keşif/istemci davranışı korunur.

Benim kararlarım (kullanıcı bu konularda öneri bekledi):

5. **Wi-Fi / bağlantısız çalışma:** ilk sürüm çevrimiçi çalışır. Her giriş istemcide üretilen tekil kimlikle
   gönderilir (sunucu aynı kimliği ikinci kez kaydetmez), bağlantı yoksa ekran kırmızı uyarı verir ve giriş
   cihazda bekletilip bağlantı gelince **otomatik tekrar gönderilir** (yerel kuyruk, cihaz başına). Bu,
   tam çevrimdışı çalışmanın küçük ve güvenli bir alt kümesidir.
6. **Ana veri:** mevcut Excel/ERP listeleri olduğu varsayılır; her tanım için indirilebilir Excel şablonu ve
   hata gösteren yükleme yapılır. Standart süre zorunlu değildir; tanımsızsa verimlilik/OEE o iş için
   hesaplanmaz ve sistem fiili süreleri toplayıp **"önerilen standart süre"** (son 30 günün medyanı) gösterir.
7. **Kasa:** kasalar FKT'nin malıdır; FKT içinde, tedarikçilerde ve müşterilerde dolaşabilir. Bunun için
   `cari` (müşteri/tedarikçi; kod, ad, tür) tablosu eklenir. Depozito takibi ilk sürümde yok (alan bırakılır).

## 16. Sunucu Raspberry Pi olacak (kullanıcı kararı, 20.11.2026) — taslak, onay bekliyor

Bu karar 5., 7. ve 15/4. bölümleri değiştirir:

- **Donanım (önerim):** Raspberry Pi 5 (8 GB), işletim sistemi ve veri **NVMe veya USB SSD** üzerinde (SD kart
  sürekli yazmada bozulur), **RTC pili** (internetsiz ortamda saat kaymasın; tüm kayıt zamanları buna bağlı),
  **UPS HAT** (elektrik kesintisinde güvenli kapanış), kablolu ağ + sabit IP, ikinci USB disk (yedek).
- **Yazılım:** Raspberry Pi OS Lite (64-bit), Node.js 22 resmi `linux-arm64` sürümü (programla birlikte gelir,
  internet gerekmez), uygulama **systemd servisi** (açılışta başlar, çökünce yeniden başlar). Veritabanı
  `node:sqlite`, SSD üzerinde.
- **Erişim:** cihazlarda program yok; tarayıcıdan `http://fkt.local` (mDNS) veya sabit IP; telefonlar QR ile.
  Windows paketi (BASLAT.bat, node.exe, tek exe) ve "sunucuyu bul, yoksa sunucu ol" keşfi **kaldırılır**;
  yerine Pi kurulum görüntüsü/betiği gelir. İstenirse Windows paketi yedek sunucu olarak kalabilir.
- **Dosya girişi:** Pi kendi Samba paylaşımını açar (`\\fkt\gelen`): ERP genel görünüm, PDF ve stok dosyaları
  buraya bırakılır ve izlenen klasör burasıdır. Yedekler 15 dakikada bir USB diske ve Windows ortak klasörüne.
- **Sistem ekranı:** sıcaklık, disk, bellek, saat senkronu, UPS durumu, yedekler, bağlı cihazlar; internetsiz
  güncelleme (imzalı paket yükle → önce yedek → yeniden başla → sorun olursa önceki sürüme dön); güvenli kapat.
- **Yedek sunucu:** aynı kurulumlu ikinci Pi (veya bir PC) hazırda bekler; son yedek yüklenerek ~15 dakikada
  devreye alınır.
- **Etkilenen plan görevleri (Aşama 1):** Görev 3 (ortak klasör/keşif → Pi paylaşımı + USB/SMB yedek hedefleri)
  ve Görev 10 (Windows paketi → Pi kurulum betiği + `linux-arm64` paketi) yeniden yazılır. Diğer görevler aynı.
- Örnek şablon: `docs/prototip/fabrika-sistemi-pi-ornek.html`.
