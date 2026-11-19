# Kabul testi raporu

Tarih: 19.11.2026 17:29:01  
Veri: ornek-veri  
Sonuç: **78/78 kontrol geçti**

## Kurulum ve kullanıcılar

- ✅ İlk yönetici oluşturuldu
- ✅ İkinci kez ilk-yönetici kurulumu reddedildi

## 1) Genel görünüm içe aktarma — kaynak Excel ile birebir

- ✅ Genel görünüm dosyası işlendi — {"eklenen":20,"guncellenen":0,"kapanan":0,"yenidenAcilan":0,"cikan":0,"pdfBirlesen":0,"gelenDusum":0,"cikanDusum":0,"netlenenElle":0,"toplamSatir":20,"ilkYukleme":true}
- ✅ Stok tablosu işlendi (başlangıç)
- ✅ Satır sayısı kaynakla aynı — 20 / 20
- ✅ Her satırda evrak, kod, tarihler, sipariş/gelen/kalan miktarları birebir — 0 uyuşmazlık
- ✅ Sipariş / gelen / kalan toplamları birebir — kalan 12910
- ✅ Stok = DEPO’nun malzeme kodu bazında toplamı (bağımsız) — K12-4410-001:300 K12-4410-002:940 K12-5120-010:40 K12-5120-011:150 K12-6001-100:120 K12-6001-101:1050 K12-7300-005:120 K12-8800-020:225 K12-8800-021:40 K12-9050-300:900

## 2) Stok dağıtımı (FIFO) — bağımsız hesapla

- ✅ Tüm açık satırlarda stoktan / üretilecek / birikimli eşit (20 satır)

## 3) Sipariş mektubu PDF’leri

- ✅ Siparis_SP26-0412.pdf: 3 satır okundu (bağımsız okuma: 3)
- ✅ Siparis_SP26-0412.pdf: satır toplamı 65490 = PDF Toplam 65490
- ✅ Siparis_SP26-0420.pdf: 40 satır okundu (bağımsız okuma: 40)
- ✅ Siparis_SP26-0420.pdf: satır toplamı 133634.3 = PDF Toplam 133634.3
- ✅ Ongoru_SP26-0421.pdf: 3 satır okundu (bağımsız okuma: 3)
- ✅ Ongoru_SP26-0421.pdf: satır toplamı 277589 = PDF Toplam 277589
- ✅ Çok sayfalı PDF (3 sayfa) tüm satırları alındı; imza/dipnot satır sayılmadı — 40 satır, sayfalar 1,2,3
- ✅ Pozisyonlar 10..400 eksiksiz
- ✅ İki satıra bölünen malzeme adı birleştirildi — Ayak bağlantı plakası 6 delikli uzun tip ağır hizmet
- ✅ Genel görünümdeki sipariş (SP26-0412) eşleşti: 3 satır, yeni satır eklenmedi — K12-4410-001 pos10, K12-4410-001 pos20, K12-7300-005 pos30
- ✅ Eşleşen satır fiyat, resim no, revizyonla zenginleşti
- ✅ Aynı kod iki tarihte: tarih ile doğru eşleşti
- ✅ Olmayan sipariş “genel görünümde yok” olarak eklendi
- ✅ Öngörü PDF’i ÖNGÖRÜ olarak işaretlendi ve dağıtıma girmedi
- ✅ Aynı PDF’ler tekrar okununca satır çoğalmadı — 63 → 63
- ✅ Aynı genel görünüm tekrar okununca atlandı — Aynı içerik daha önce işlendi (ÇELİKLER 12B 17.11.2026.xlsx)
- ✅ PDF satırları dahil FIFO dağıtımı bağımsız hesapla aynı (60 satır)

## 4) Excel çıktısı (ERP formatı, PDF satırları en altta)

- ✅ İlk 11 sütun ERP başlıklarıyla aynı — Ünvanı, Malzeme Kodu, Malzeme Adı, Evrak No, Evrak Tarihi, İstenilen Teslim Tarihi, Teslim Tarihi, Birim, Sipariş Miktarı, Gelen Miktar, Kalan Miktar
- ✅ İlk 20 satır ERP sırasıyla aynı; PDF satırları en altta — 63 satır
- ✅ Diğer sayfalar var — Genel Görünüm, Üretim, Lojistik, Üretim Emirleri, Stok, Stok Hareketleri, Sevkiyatlar

## 5) Elle sevkiyat ve ertesi günün genel görünümü

- ✅ Sevkiyat en erken terminli siparişe işlendi — [{"lineId":"s9d1bbd7fd0a9","evrakNo":"SP26-0410","istenen":"2026-11-05","qty":60,"pos":null}]
- ✅ Sevkiyat stoktan düştü (300 → 240) — 240
- ✅ Aynı irsaliye + malzeme ikinci kez düşülmedi (uyarı) — Bu irsaliye (IRS-1) ile bu malzeme zaten SV-2026-0001 numarasıyla işlenmiş. Aynı sevkiyat iki kez düşülmez.
- ✅ Koli bilgisi: 3 koli × 100 (son koli 50) kabul edildi
- ✅ Tutarsız koli bilgisi (2 × 100 < 250) reddedildi
- ✅ Gelen +100 (60’ı elle sevkle netlendi): stoktan yalnızca 40 düştü — 240 → 200
- ✅ Gelen +500: stoktan 500 düştü — 1050 → 550
- ✅ Listeden çıkan satır: ayrılmış stok (40) düştü ve satır KAPANDI — 40 → 0
- ✅ Diğer malzemelerin stoğu değişmedi
- ✅ Gelen/kalan güncel değerleri yazıldı
- ✅ PDF ile önce gelen SP26-0420 satırları ERP’ye düşünce birleşti (çoğalmadı)
- ✅ Yeni gün sonrası dağıtım FIFO kuralına uyuyor
- ✅ Daha eski tarihli genel görünüm (15.11) atlandı — Daha eski tarihli dosya (2026-11-15); en son işlenen 2026-11-18

## 6) Üretim emri ve stok

- ✅ Kısmi üretim girişi stoğa eklendi ve emir ÜRETİMDE
- ✅ Emir miktarına ulaşınca TAMAMLANDI
- ✅ Geçersiz durum geçişi reddedildi

## 7) Stok düşüm kuralı ayardan kapatılabilir

- ✅ Kural kapalıyken sevkiyat stoktan düşmedi

## 8) Roller ve sunucu tarafı yetki

- ✅ Oturumsuz istek 401
- ✅ İzleyici veriyi görebilir
- ✅ İzleyici sevkiyat giremez (403)
- ✅ İzleyici dosya yükleyemez (403)
- ✅ Kullanıcı, kullanıcı ekleyemez (403)
- ✅ Kullanıcı yedek indiremez / sıfırlayamaz (403)
- ✅ Hatalı şifre reddedildi
- ✅ Pasif yapılan kullanıcının oturumu kapandı
- ✅ Pasif kullanıcı giriş yapamaz
- ✅ Şifreler dosyada hash’li (scrypt), düz metin yok

## 9) Aynı anda çalışma: çakışma uyarısı

- ✅ İlk yazan kaydetti
- ✅ Aynı alana eşzamanlı ikinci yazım çakışma (409) verdi, kimin yazdığı bildirildi — Çakışma: "Not" alanı siz düzenlerken ayse tarafından değiştirildi.
- ✅ Bilerek üzerine yazınca kaydedildi; son değiştiren güncellendi
- ✅ Farklı alan çakışmadan yazıldı
- ✅ Çevrimiçi kişiler ve “düzenliyor” bilgisi görünüyor

## 10) İşlem kaydı

- ✅ Kim/ne/önce→sonra kaydedildi ve kullanıcı+işlem filtresi çalışıyor
- ✅ Metinle filtre
- ✅ İşlem kaydı Excel’e aktarıldı

## 11) Yedek, sıfırlama, geri yükleme

- ✅ Yedek indirildi — 8586 bayt
- ✅ Yanlış onay metniyle sıfırlama reddedildi
- ✅ Yanlış şifreyle sıfırlama reddedildi
- ✅ Operasyon verisi sıfırlandı, kullanıcılar kaldı
- ✅ Sıfırlamadan önce otomatik yedek alındı
- ✅ Yedekten geri yüklendi (satır ve hareketler geri geldi) — 63 satır, 17 hareket
- ✅ Geri yüklemeden önce de otomatik yedek alındı
- ✅ Bozuk dosya geri yüklemesi reddedildi
- ✅ Günlük otomatik yedek alındı (açılışta, saat 02:00 sonrası)
- ✅ “Her şey” sıfırlaması: ilk yönetici kurulumuna dönüldü

## 12) İzlenen klasör

- ✅ Klasördeki 5 dosya kendiliğinden işlendi — 5 dosya, 63 satır
- ✅ İkinci taramada değişmeyen dosyalar tekrar işlenmedi
- ✅ Yeni gelen dosya işlendi
- ✅ Stok varken gelen yeni stok tablosu onaya bekletildi

## 13) Arayüz testleri (Playwright, gerçek tarayıcı — test/ekran-goruntusu.js, test/smoke-ui.js)

- ✅ İlk yönetici → sihirbaz (klasörler → genel görünüm → stok → 3 PDF) tarayıcıdan tamamlandı; 17 ekran JS hatasız açıldı
- ✅ Etiket barkodu yazılımla okundu (zxing-cpp, A4 baskı görüntüsü): 2 Code128=K12-4410-002, Code128=K12-4410-002 — beklenen K12-4410-002
- ✅ Telefon görünümü (iPhone 13 öykünmesi): sayfa genişliği 390 px = ekran genişliği, yatay kaydırma yok; tablolar karta dönüşüyor
- ✅ İki ayrı oturumla aynı nota eşzamanlı yazım: ikinci kişiye çakışma penceresi çıktı (27-cakisma-uyarisi.png)
- ⚠️ Fiziksel barkod okuyucuyla ve gerçek Windows bilgisayarda test edilmedi (bu ortamda yok) — teslimde sizin yapmanız gerekiyor
- ⚠️ Testler örnek (sentetik) dosyalarla yapıldı; gerçek ÇELİKLER genel görünümü, stok tablosu ve FKT PDF'leriyle tekrar çalıştırılmalı:
  dosyaları sihirbazdan / Dosyalar ekranından yükleyip satır sayılarını, "toplam tutuyor" sonucunu ve stokları kaynakla karşılaştırın. Otomatik test (fkt-takip/app/test/kabul.js) depoda; dosya adları ornek-veri ile aynı yapılarak çalıştırılabilir.
