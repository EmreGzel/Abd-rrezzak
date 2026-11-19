# -*- coding: utf-8 -*-
"""Gercek ekran goruntuleriyle kullanim kilavuzu sunumu (PPTX). Kullanim: python3 kilavuz_sunum.py <ekran_klasoru> <cikti.pptx>"""
import sys, os
from pptx import Presentation
from pptx.util import Emu, Pt, Cm
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN
from PIL import Image

SH, OUT = sys.argv[1], sys.argv[2]
NAVY = RGBColor(0x1F, 0x4E, 0x78); INK = RGBColor(0x1B, 0x24, 0x30); MUTED = RGBColor(0x5D, 0x6B, 0x7C); GOLD = RGBColor(0xFF, 0xD1, 0x66)
prs = Presentation(); prs.slide_width = Cm(33.867); prs.slide_height = Cm(19.05)
W, H = prs.slide_width, prs.slide_height
BLANK = prs.slide_layouts[6]


def text(slide, x, y, w, h, lines, size=14, color=INK, bold=False, bullets=False):
    tb = slide.shapes.add_textbox(x, y, w, h); tf = tb.text_frame; tf.word_wrap = True
    for i, ln in enumerate(lines):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        r = p.add_run(); r.text = ('•  ' if bullets else '') + ln
        r.font.size = Pt(size); r.font.color.rgb = color; r.font.bold = bold; r.font.name = 'Segoe UI'
        p.space_after = Pt(8 if bullets else 2)
    return tb


def header(slide, title, num):
    bar = slide.shapes.add_shape(1, 0, 0, W, Cm(2.2)); bar.fill.solid(); bar.fill.fore_color.rgb = NAVY; bar.line.fill.background()
    text(slide, Cm(1), Cm(0.45), Cm(28), Cm(1.4), [title], 24, RGBColor(255, 255, 255), True)
    text(slide, W - Cm(4), Cm(0.6), Cm(3.2), Cm(1), [str(num)], 12, GOLD, True).text_frame.paragraphs[0].alignment = PP_ALIGN.RIGHT


def pic(slide, path, x, y, maxw, maxh):
    im = Image.open(path); r = im.width / im.height
    w, h = maxw, int(maxw / r)
    if h > maxh: h = maxh; w = int(maxh * r)
    slide.shapes.add_picture(path, x + (maxw - w) // 2, y, w, h)
    return w, h


n = [0]
def slide(title, imgs, bullets, imgw=0.66):
    n[0] += 1
    s = prs.slides.add_slide(BLANK); header(s, title, n[0])
    top = Cm(2.8); avail_h = H - top - Cm(0.8)
    iw = int(W * imgw); x = Cm(0.8)
    if imgs:
        each = (iw - Cm(0.4) * (len(imgs) - 1)) // len(imgs)
        for i, im in enumerate(imgs):
            pic(s, os.path.join(SH, im + '.png'), x + i * (each + Cm(0.4)), top, each, avail_h)
        text(s, x + iw + Cm(0.6), top, W - iw - Cm(2.2), avail_h, bullets, 13, INK, bullets=True)
    else:
        text(s, Cm(1.5), top, W - Cm(3), avail_h, bullets, 16, INK, bullets=True)
    return s


# Kapak
s = prs.slides.add_slide(BLANK)
bg = s.shapes.add_shape(1, 0, 0, W, H); bg.fill.solid(); bg.fill.fore_color.rgb = NAVY; bg.line.fill.background()
text(s, Cm(2), Cm(5), Cm(30), Cm(3), ['FKT Sipariş Takip'], 44, RGBColor(255, 255, 255), True)
text(s, Cm(2), Cm(8), Cm(30), Cm(2), ['Kullanım kılavuzu — ekranlar ne işe yarar?'], 22, GOLD)
text(s, Cm(2), Cm(11), Cm(30), Cm(4), ['Tedarikçi sipariş takibi · stok → üretim → sevkiyat akışı tek yerden', 'Kiel Seating Solutions · Malzeme Yönetimi ve Planlama',
                                       'Ekran görüntüleri programın kendisinden, örnek (sentetik) veriyle alınmıştır.'], 14, RGBColor(0xDF, 0xE9, 0xF3))

slide('Akış: elle yazma yok', [], [
    'Genel görünüm (ERP dökümü), sipariş mektubu PDF’leri ve stok tablosu izlenen klasöre konur veya Dosyalar ekranından yüklenir.',
    'PDF satırı genel görünümde Evrak No + Malzeme Kodu (+ istenen tarih / miktar) ile aranır: bulunursa fiyat, resim no, revizyon eklenir; bulunmazsa “GENEL GÖRÜNÜMDE YOK” etiketiyle listeye eklenir. Aynı dosya tekrar okunursa satır çoğalmaz.',
    'Her malzemenin stoğu açık siparişlere en erken istenen tarihten başlayarak (FIFO) dağıtılır: stoktan karşılanan, üretilecek (eksik), birikimli üretilecek.',
    'Eksikler Üretim ekranına düşer → üretim emri → üretim girişi stoğa eklenir → sevkiyat + etiket → ertesi gün genel görünüm gelen miktarı günceller.',
    'Durumlar: GECİKTİ ⚠ · 7 GÜN İÇİNDE ⏱ · BEKLİYOR ◷ · HAZIR ✓ · KAPANDI ■ · ÖNGÖRÜ ◇. Stok: VAR ● · KISMİ ½ · YOK ○. Her durum renk + simge + yazı ile gösterilir.',
])
slide('İlk açılış: yönetici hesabı', ['01-ilk-yonetici'], [
    'BASLAT.bat’a çift tıklayın; siyah pencere programdır, açık kalmalı. Tarayıcı kendiliğinden açılır.',
    'İlk açılışta yalnızca bir kez yönetici hesabı oluşturulur. Şifreler hash’lenerek saklanır.',
    'Sonra kurulum sihirbazı başlar.'])
slide('Sihirbaz 1 · Klasörler', ['02-sihirbaz-klasorler'], [
    'Veri klasörü: ekip birlikte çalışacaksa ortak ağ klasörü (ör. \\\\SUNUCU\\Ortak\\FKT-Takip\\veri).',
    'İzlenen klasör: buraya konan genel görünüm, stok tablosu ve PDF’ler her dakika kendiliğinden işlenir.',
    'İkisi de sonradan Yönetim ekranından değiştirilebilir.'])
slide('Sihirbaz 2-3 · Genel görünüm ve stok tablosu', ['03-sihirbaz-genel-gorunum'], [
    'Genel görünüm: ERP dökümü (Ünvanı … Kalan Miktar). Dosya adındaki tarih hangisinin daha yeni olduğunu belirler; eski tarihli dosya atlanır.',
    'Stok tablosu (bir kez): DEPO sütunu malzeme kodu bazında toplanır ve başlangıç stoğu yapılır. Evrak No–tarih eşleşmesi kullanılmaz.',
    'Sonuç satırı kaç satır okunduğunu, eklendiğini, güncellendiğini gösterir.'])
slide('Sihirbaz 4 · Sipariş mektubu PDF’leri', ['04-sihirbaz-pdf'], [
    'Tek veya çok sayfalı PDF’ler birlikte seçilebilir.',
    'Her PDF için: satır sayısı, eşleşen / eklenen satırlar ve “toplam tutuyor ✓” kontrolü (satır toplamları = PDF’teki Toplam).',
    'İmza ve dipnot metinleri satır sayılmaz; iki satıra bölünen malzeme adı birleştirilir.',
    'Öngörü işaretli PDF’ler ÖNGÖRÜ olarak eklenir; stok dağıtımına ve üretim listesine girmez.'])
slide('Özet', ['05-ozet'], [
    'Kutular: açık satır, gecikmiş, 7 gün içinde, stokta hazır, genel görünümde olmayan, toplam üretilecek. Kutuya tıklayınca ilgili liste açılır.',
    'Haftalık grafik: istenen tarihe göre her hafta stoktan karşılanan (düz yeşil) ve eksik (taralı kırmızı) miktar.',
    'Acil satırlar: gecikmiş ve 7 gün içinde eksiği olanlar.',
    'Sağda son genel görünüm, stok kuralı ve son işlenen dosyalar.'], 0.62)
slide('Tüm satırlar', ['06-tum-satirlar'], [
    'Her sipariş satırı: durum, evrak, malzeme, istenen tarih, sipariş / gelen / kalan, stoktan, üretilecek, birikimli, stok durumu.',
    'Takip durumu ve not satır üzerinde girilir; “Son değiştiren” kim ve ne zaman değiştirdiğini gösterir.',
    'Filtre: gecikmiş, 7 gün, hazır, öngörü, genel görünümde yok, kapanan… Arama kutusu kod, evrak, ad içinde arar. Başlığa tıklayınca sıralar.',
    'Sarı sol çizgi: PDF’ten gelen, genel görünümde olmayan satır.'])
slide('Satır detayı', ['07-satir-detay'], [
    'Detay: ERP alanları, PDF bilgisi (pos, fiyat, resim no, revizyon, açıklama, ilgili kişi), stok dağıtımı ve plan durumu.',
    '“Elle sevk (ERP’de henüz görünmeyen)”: girilmiş ama genel görünümde gelen olarak henüz görünmeyen sevkiyat; açık miktardan düşülür.',
    'Kullanıcılar satırı İPTAL olarak kapatabilir veya yeniden açabilir.'], 0.5)
slide('Siparişler (evrak bazında)', ['08-siparisler', '09-siparis-detay'], [
    'Her evrak için satır, açık, en erken termin, kalan, üretilecek, gecikmiş ve genel görünümde olmayan satır sayısı.',
    'Evraka tıklayınca pozisyon sırasıyla tüm satırları, fiyat, resim no ve revizyonuyla görürsünüz.'], 0.72)
slide('Dosyalar', ['10-dosyalar'], [
    'Sürükle-bırak veya “Dosya seç”. Tür (genel görünüm / stok / PDF) kendiliğinden tanınır.',
    'Her dosyanın sonucu: eklenen, güncellenen, listeden çıkan, PDF ile birleşen satırlar; gelen artışından ve listeden çıkandan düşülen stok.',
    'ATLANDI: aynı içerik zaten işlenmiş veya daha eski tarihli genel görünüm.',
    'Stok varken izlenen klasöre yeni stok tablosu gelirse “ONAY BEKLİYOR”: sayım (eşitle) mı ekleme mi olduğunu seçersiniz.'])
slide('Üretim · kalan iş', ['11-uretim-kalan-is'], [
    'Yalnızca stokla kapanmayan satırlar. Üstte malzeme bazında toplam, altta satır bazında FIFO sırası.',
    'Üretilecek = açık − stoktan. Birikimli = o malzemede o satıra kadar toplam eksik.',
    'Plan: EMİRDE / KISMEN EMİRDE / PLANLANMAMIŞ (açık emirlerin kalan miktarı en erken satırlardan başlayarak dağıtılır).',
    '“Emir aç” eksik miktarla üretim emri formunu doldurur.'])
slide('Üretim emri açma ve üretim girişi', ['12-emir-ac', '13-uretim-girisi'], [
    'Emir: malzeme, miktar, termin, not.',
    'Üretim girişi kısmi olabilir; girilen miktar hemen stoğa eklenir ve stok dağıtımı yeniden hesaplanır.',
    'Emir miktarına ulaşınca emir kendiliğinden Tamamlandı olur.'], 0.62)
slide('Üretim emirleri', ['14-uretim-emirleri'], [
    'Akış: Planlandı → Üretimde → Tamamlandı / İptal (geri: Üretimde → Planlandı).',
    'İlerleme çubuğu, termin, açan kişi.',
    '“Geçmiş” her emrin durum değişikliklerini ve üretim girişlerini kim / ne zaman ile gösterir.'])
slide('Lojistik · stok kapanışı', ['15-lojistik'], [
    'Malzeme bazında: stok, açık sipariş, karşılama yüzdesi.',
    'Stok yetiyor: stoğun tamamen karşıladığı son sipariş / tarih. Kısmi karşılanan: stoğun bittiği sipariş (karşılanan / açık).',
    'Stok bitiş tarihi: stoğun yetmediği ilk siparişin istenen tarihi.',
    'En eski açık sipariş ve kaç gündür açık olduğu.'])
slide('Sevkiyat girişi', ['16-sevkiyat-girisi'], [
    'Malzeme, miktar, tarih, irsaliye, koli adedi ve koli içi miktar.',
    'Kaydetmeden önce dağılım önizlemesi: sevkiyat en erken terminli açık siparişe işlenir (FIFO).',
    'Koli bilgisi miktarla uyuşmazsa uyarı verir. Aynı irsaliye + malzeme ikinci kez girilirse “aynı sevkiyat iki kez düşülmez” uyarısı.',
    'Stok kuralı açıksa sevk edilen miktar stoktan düşer.'], 0.5)
slide('Sevkiyat etiketi (A4’e iki etiket)', ['17-etiket-onizleme', '18-etiket-a4'], [
    'Koli bazında: KOLİ x/y, sevk no, tarih, irsaliye, gönderen / alıcı, malzeme kodu + Code128 barkod, bu kolideki miktar, toplam sevk, resim no / revizyon, dağıldığı siparişler, hazırlayan.',
    'Sayfanın üst ve alt yarısına birer etiket. Barkod bir okuyucu yazılımıyla doğrulandı (Code128 → malzeme kodu).',
    'Sevkiyatlar listesinde “Etiket” ile istediğiniz zaman yeniden basılır; basım sayısı kaydedilir.',
    'Gönderen / alıcı bilgisi Yönetim > Ayarlar’dan.'], 0.6)
slide('Sevkiyatlar', ['19-sevkiyatlar'], [
    'Tüm sevkiyatlar: dağıldığı siparişler, koli, irsaliye, hazırlayan.',
    'İptal: düşülen stok geri eklenir, siparişteki elle sevk miktarı geri alınır.',
    'Elle girilen sevkiyat ertesi gün genel görünümde Gelen artışı olarak görünürse, artış önce bu sevkiyatla netlenir; yalnızca fazlası stoktan düşer.'])
slide('Stok ve stok hareketleri', ['20-stok', '21-stok-hareketleri'], [
    'Stok: malzeme bazında stok, açık sipariş, ayrılan, serbest, eksik. Eksi stok ⚠ ile uyarılır.',
    'Elle stok girişi, çıkışı ve sayım (stoğu sayılan değere eşitler).',
    'Hareketler: başlangıç, sayım, üretim, sevkiyat, gelen artışı, listeden çıkan — kim, ne zaman, referans.'], 0.72)
slide('İşlem kaydı', ['22-islem-kaydi'], [
    'Kim, ne zaman, ne yaptı; önce → sonra değerleriyle.',
    'Kullanıcı, işlem türü, tarih aralığı ve metinle filtre.',
    '“Excel’e aktar” filtrelenmiş kaydı indirir.'])
slide('Kullanıcılar ve roller', ['23-kullanicilar'], [
    'Yönetici: her şey. Kullanıcı: işlem yapar (dosya, sevkiyat, üretim, stok, not). İzleyici: yalnızca görür.',
    'Yetki sunucu tarafında da kontrol edilir; izleyici bir işlem denerse reddedilir ve kayda geçer.',
    'Ekle, düzenle, sil, pasif yap, şifre sıfırla, oturumu kapat. Son aktif yönetici silinemez veya pasif yapılamaz.'])
slide('Ayarlar', ['24-ayarlar'], [
    'Stok düşüm kuralı (varsayılan açık).',
    'İzlenen klasör ve tarama aralığı.',
    'Etiket gönderen / alıcı bilgileri, firma adı.',
    'Günlük otomatik yedek saati ve kaç yedek tutulacağı.'], 0.6)
slide('Bağlantı, telefon (QR) ve ortak çalışma', ['25-baglanti-qr'], [
    'Aynı Wi-Fi’deki telefon QR kodu okutarak bağlanır.',
    'Açılışta program sırayla veri klasöründeki sunucu kaydına, son bilinen adrese, sonra ağ taramasına bakar; sunucu bulursa ona bağlanır, yoksa kendisi sunucu olur.',
    'Sabit sunucu için Rol = “Her zaman sunucu”; diğer bilgisayarlarda “Her zaman istemci” + sabit adres verilebilir.'])
slide('Yedek ve sıfırlama', ['26-yedek-sifirlama'], [
    'Her gün otomatik yedek. Elle yedek indir veya sunucuda yedek al.',
    'Yedekten geri yükleme: önce mevcut durum otomatik yedeklenir.',
    'Sıfırla: “Operasyon verisi” (kullanıcılar ve ayarlar kalır) veya “Her şey”. SIFIRLA yazıp şifreyle onaylanır; öncesinde otomatik yedek alınır.'])
slide('Aynı anda çalışma', ['27-cakisma-uyarisi', '28-cevrimici-son-degistiren'], [
    'Sağ üstte çevrimiçi kişiler; tıklayınca kim hangi ekranda görünür.',
    'Biri bir satırın notunu düzenlerken diğerlerinde “✎ X düzenliyor” görünür.',
    'Aynı alana aynı anda yazılırsa çakışma uyarısı: diğer kişinin değeri ve sizinki yan yana; “Onunkini koru” veya “Benimkini yaz”.',
    'Değişiklikler diğer ekranlara anında yansır.'], 0.72)
slide('Telefon görünümü', ['29-telefon-ozet', '30-telefon-satirlar', '31-telefon-menu'], [
    'Tablolar telefonda kartlara dönüşür; yatay kaydırma yok.',
    'Menü ☰ ile açılır.',
    'Depoda sevkiyat girişi ve etiket basımı telefondan veya tabletten yapılabilir.'], 0.66)
slide('Sorun giderme', [], [
    'Açılışta hata: pencere kapanmaz, hata ekranda kalır ve yerel\\log\\fkt-takip.log dosyasına yazılır. Program klasörüne yazılamıyorsa yerel klasör %APPDATA%\\FKT-Siparis-Takip olur.',
    'Telefon bağlanamıyor: aynı Wi-Fi, güvenlik duvarında node.exe için “Özel ağ” izni.',
    'Port kullanımda: program sıradaki portu dener; pencerede yazan adresi kullanın.',
    'PDF “Toplam TUTMUYOR”: Dosyalar ekranında ayrıntı; kaynak dosya veri\\yuklenen klasöründe saklanır.',
    'Antivirüs: program\\node.exe Node.js’in resmi, imzalı Windows dosyasıdır.'])
prs.save(OUT)
print('slaytlar:', len(prs.slides))
