# -*- coding: utf-8 -*-
"""Ornek (sentetik) veri ureticisi.
Gercek dosyalar gelene kadar, tarif edilen formatlarda test verisi uretir:
  - Genel gorunum (ERP dokumu) 17.11.2026 ve 18.11.2026
  - Stok tablosu
  - FKT Siparis Mektubu PDF'leri (tek sayfa, cok sayfa, ongoru)
Kullanim: python3 ornek_veri_uret.py <cikti_klasoru>
"""
import sys, os, random, json, datetime as dt
from openpyxl import Workbook
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

OUT = sys.argv[1] if len(sys.argv) > 1 else "ornek-veri"
os.makedirs(OUT, exist_ok=True)
random.seed(42)
pdfmetrics.registerFont(TTFont("DV", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"))
pdfmetrics.registerFont(TTFont("DVB", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"))

UNVAN = "ÇELİKLER METAL SANAYİ VE TİCARET A.Ş."
D = lambda s: dt.datetime.strptime(s, "%d.%m.%Y")

MALZ = [
    ("K12-4410-001", "Oturak iskeleti çelik boru Ø22 sol", "Z-4410-01", "C"),
    ("K12-4410-002", "Oturak iskeleti çelik boru Ø22 sağ", "Z-4410-02", "C"),
    ("K12-5120-010", "Sırt dayama sacı 1,5 mm galvaniz", "Z-5120-10", "B"),
    ("K12-5120-011", "Sırt dayama takviye braketi", "Z-5120-11", "A"),
    ("K12-6001-100", "Kol dayama mafsal pimi Ø8x45", "Z-6001-100", "D"),
    ("K12-6001-101", "Kol dayama yatak burcu", "Z-6001-101", "A"),
    ("K12-7300-005", "Ayak bağlantı plakası 4 delikli", "Z-7300-05", "E"),
    ("K12-7300-006", "Ayak bağlantı plakası 6 delikli uzun tip ağır hizmet", "Z-7300-06", "B"),
    ("K12-8800-020", "Emniyet kemeri ankraj braketi M10", "Z-8800-20", "F"),
    ("K12-8800-021", "Emniyet kemeri ankraj pulu", "Z-8800-21", "A"),
    ("K12-9050-300", "Koltuk ray profili 1200 mm", "Z-9050-300", "C"),
    ("K12-9050-301", "Koltuk ray profili 800 mm", "Z-9050-301", "C"),
]
FIYAT = {m[0]: round(random.uniform(1.2, 48.0), 2) for m in MALZ}

# --- Genel gorunum 17.11.2026 -------------------------------------------
# (evrak, evrak_tarihi, kod, istenen, siparis, gelen)
GG17 = [
    ("SP26-0410", "20.10.2026", "K12-4410-001", "05.11.2026", 400, 250),
    ("SP26-0410", "20.10.2026", "K12-4410-002", "05.11.2026", 400, 400 - 60),
    ("SP26-0410", "20.10.2026", "K12-5120-010", "12.11.2026", 300, 100),
    ("SP26-0411", "27.10.2026", "K12-6001-100", "16.11.2026", 2000, 1500),
    ("SP26-0411", "27.10.2026", "K12-6001-101", "16.11.2026", 2000, 0),
    ("SP26-0412", "03.11.2026", "K12-4410-001", "20.11.2026", 500, 0),
    ("SP26-0412", "03.11.2026", "K12-4410-001", "04.12.2026", 500, 0),
    ("SP26-0412", "03.11.2026", "K12-7300-005", "24.11.2026", 800, 0),
    ("SP26-0413", "05.11.2026", "K12-5120-010", "25.11.2026", 600, 0),
    ("SP26-0413", "05.11.2026", "K12-5120-011", "25.11.2026", 600, 200),
    ("SP26-0414", "07.11.2026", "K12-8800-020", "18.11.2026", 1200, 0),
    ("SP26-0414", "07.11.2026", "K12-8800-021", "18.11.2026", 2400, 2400 - 400),
    ("SP26-0415", "10.11.2026", "K12-9050-300", "01.12.2026", 150, 0),
    ("SP26-0415", "10.11.2026", "K12-9050-301", "01.12.2026", 150, 0),
    ("SP26-0416", "12.11.2026", "K12-7300-006", "10.12.2026", 350, 0),
    ("SP26-0416", "12.11.2026", "K12-4410-002", "10.12.2026", 450, 0),
    ("SP26-0417", "14.11.2026", "K12-6001-100", "15.12.2026", 3000, 0),
    ("SP26-0417", "14.11.2026", "K12-8800-020", "08.12.2026", 900, 0),
    ("SP26-0418", "16.11.2026", "K12-5120-010", "22.12.2026", 400, 0),
    ("SP26-0418", "16.11.2026", "K12-9050-300", "29.12.2026", 200, 0),
]
NAME = {m[0]: m[1] for m in MALZ}

GG_HEAD = ["Ünvanı", "Malzeme Kodu", "Malzeme Adı", "Evrak No", "Evrak Tarihi",
           "İstenilen Teslim Tarihi", "Teslim Tarihi", "Birim", "Sipariş Miktarı",
           "Gelen Miktar", "Kalan Miktar"]


def write_gg(rows, fname):
    wb = Workbook(); ws = wb.active; ws.title = "Sayfa1"
    ws.append(GG_HEAD)
    for ev, et, kod, ist, sip, gel in rows:
        teslim = D(ist) if gel >= sip else None
        ws.append([UNVAN, kod, NAME[kod], ev, D(et), D(ist), teslim, "ADET", sip, gel, sip - gel])
        for c in (5, 6, 7):
            ws.cell(ws.max_row, c).number_format = "DD.MM.YYYY"
    wb.save(os.path.join(OUT, fname))


write_gg(GG17, "ÇELİKLER 12B 17.11.2026.xlsx")

# --- Genel gorunum 18.11.2026 -------------------------------------------
GG18 = []
for r in GG17:
    ev, et, kod, ist, sip, gel = r
    if ev == "SP26-0414" and kod == "K12-8800-021":
        continue  # listeden cikti (tamamen teslim alindi)
    if ev == "SP26-0410" and kod == "K12-4410-001":
        r = (ev, et, kod, ist, sip, gel + 100)  # gelen +100
    if ev == "SP26-0411" and kod == "K12-6001-101":
        r = (ev, et, kod, ist, sip, gel + 500)  # gelen +500
    GG18.append(r)
# PDF ile once gelen siparisin ERP'ye dusmesi
GG18.append(("SP26-0420", "17.11.2026", "K12-9050-301", "14.12.2026", 120, 0))
GG18.append(("SP26-0420", "17.11.2026", "K12-5120-011", "14.12.2026", 250, 0))
write_gg(GG18, "ÇELİKLER 12B 18.11.2026.xlsx")
# Daha eski tarihli dosya (atlanmali)
write_gg(GG17[:5], "ÇELİKLER 12B 15.11.2026.xlsx")

# --- Stok tablosu ----------------------------------------------------------
STOK = []
depo_toplam = {}
for kod, _, _, _ in MALZ:
    if kod in ("K12-9050-301", "K12-7300-006"):
        continue  # stokta hic yok
    n = random.randint(1, 3)
    for i in range(n):
        ev = "SP26-04%02d" % random.randint(0, 18)
        sip = random.choice([200, 300, 500, 1000])
        depo = random.choice([0, 40, 75, 120, 150, 300, 600])
        STOK.append((ev, kod, NAME[kod], "%02d.11.2026" % random.randint(1, 28), sip, depo, sip - depo))
        depo_toplam[kod] = depo_toplam.get(kod, 0) + depo
wb = Workbook(); ws = wb.active; ws.title = "STOK"
ws.append(["Evrak No", "Malzeme Kodu", "Malzeme Adı", "Teslim Tarihi", "SİPARİŞ", "DEPO", "KALAN"])
for ev, kod, ad, tt, sip, depo, kal in STOK:
    ws.append([ev, kod, ad, D(tt), sip, depo, kal])
    ws.cell(ws.max_row, 4).number_format = "DD.MM.YYYY"
wb.save(os.path.join(OUT, "STOK TABLOSU 17.11.2026.xlsx"))


# --- PDF -------------------------------------------------------------------
def tr_num(x, dec=2):
    s = f"{x:,.{dec}f}"
    return s.replace(",", "X").replace(".", ",").replace("X", ".")


COLS = [("Pos", 28, 22), ("Ürün No", 52, 70), ("Malzeme Adı", 124, 120), ("Miktar", 246, 40),
        ("Birim", 290, 28), ("İstenilen Tarih", 320, 52), ("Net Fiyat", 374, 40),
        ("Net Toplam", 416, 48), ("Resim No", 466, 52), ("Rvz", 520, 18), ("Açıklama", 540, 50)]


def wrap(text, width, font, size, c):
    words, lines, cur = text.split(), [], ""
    for w in words:
        t = (cur + " " + w).strip()
        if c.stringWidth(t, font, size) <= width:
            cur = t
        else:
            lines.append(cur); cur = w
    if cur:
        lines.append(cur)
    return lines


def make_pdf(fname, siparis_no, tarih, sevk, ongoru, rows):
    c = canvas.Canvas(os.path.join(OUT, fname), pagesize=A4)
    W, H = A4
    per_page = 18
    pages = [rows[i:i + per_page] for i in range(0, len(rows), per_page)]
    total = 0.0
    for pi, page in enumerate(pages):
        c.setFont("DVB", 14); c.drawString(28, H - 40, "FKT Kiel Seating Solutions")
        c.setFont("DVB", 12); c.drawRightString(W - 28, H - 40, "SİPARİŞ MEKTUBU")
        c.setFont("DV", 8)
        c.drawString(28, H - 60, "Tedarikçi:"); c.drawString(80, H - 60, UNVAN)
        c.drawString(80, H - 70, "Organize Sanayi Bölgesi 12. Cad. No:5 Nilüfer / BURSA")
        c.drawString(330, H - 60, "Sipariş No:"); c.drawString(410, H - 60, siparis_no)
        c.drawString(330, H - 70, "Sipariş Tarihi:"); c.drawString(410, H - 70, tarih)
        c.drawString(330, H - 80, "Sipariş"); c.rect(370, H - 81, 7, 7)
        c.drawString(390, H - 80, "Öngörü"); c.rect(425, H - 81, 7, 7)
        c.setFont("DVB", 8); c.drawString(ongoru and 426 or 371, H - 80, "X"); c.setFont("DV", 8)
        c.drawString(330, H - 90, "Sevk Tarihi:"); c.drawString(410, H - 90, sevk)
        c.drawString(330, H - 100, "İlgili Kişi:"); c.drawString(410, H - 100, "Ayşe Yılmaz (Satın Alma)")
        y = H - 125
        c.setFont("DVB", 6.5)
        for name, x, w in COLS:
            c.drawString(x, y, name)
        c.line(26, y - 3, W - 26, y - 3)
        y -= 13
        c.setFont("DV", 6.5)
        for r in page:
            pos, kod, ad, mik, ist, fiyat, resim, rvz, acik = r
            top = mik * fiyat; total += top
            name_lines = wrap(ad, 118, "DV", 6.5, c)
            c.drawString(28, y, str(pos)); c.drawString(52, y, kod)
            for k, ln in enumerate(name_lines):
                c.drawString(124, y - k * 8, ln)
            c.drawRightString(284, y, tr_num(mik, 0)); c.drawString(290, y, "ADET")
            c.drawString(320, y, ist); c.drawRightString(412, y, tr_num(fiyat))
            c.drawRightString(462, y, tr_num(top)); c.drawString(466, y, resim)
            c.drawString(522, y, rvz); c.drawString(540, y, acik)
            y -= 8 * max(1, len(name_lines)) + 4
        if pi == len(pages) - 1:
            c.line(26, y + 2, W - 26, y + 2)
            c.setFont("DVB", 7.5); c.drawString(330, y - 10, "Toplam (EUR):")
            c.drawRightString(462, y - 10, tr_num(total))
        # Imza ve dipnot (satir sanilmamali)
        c.setFont("DV", 6.5)
        c.drawString(28, 120, "Hazırlayan")
        c.drawString(220, 120, "Onaylayan")
        c.drawString(400, 120, "Tedarikçi Onayı (Kaşe / İmza)")
        c.drawString(28, 108, "A. Yılmaz  12.11.2026"); c.drawString(220, 108, "M. Demir  12.11.2026")
        c.setFont("DV", 5.5)
        c.drawString(28, 80, "1   Bu sipariş FKT Genel Satın Alma Koşulları (Rev. 7, 01.01.2026) kapsamındadır; teyit 2 iş günü içinde verilmelidir.")
        c.drawString(28, 72, "2   Teslimatta irsaliye üzerinde sipariş no ve pozisyon no belirtilmelidir. 100 adetten fazla kolilerde etiket zorunludur.")
        c.drawString(28, 64, "FKT Kiel Koltuk Sistemleri San. ve Tic. A.Ş.  -  Mersis: 0123456789000015  -  Tel: +90 224 000 00 00")
        c.drawRightString(W - 28, 40, f"Sayfa {pi + 1} / {len(pages)}")
        c.showPage()
    c.save()
    return round(total, 2)


def row(pos, kod, mik, ist, acik=""):
    m = [x for x in MALZ if x[0] == kod][0]
    return (pos, kod, m[1], mik, ist, FIYAT[kod], m[2], m[3], acik)


# 1) Tek sayfa - GG'de olan siparis (SP26-0412) - zenginlestirme
p1 = [row(10, "K12-4410-001", 500, "20.11.2026"), row(20, "K12-4410-001", 500, "04.12.2026", "2. parti"),
      row(30, "K12-7300-005", 800, "24.11.2026")]
t1 = make_pdf("Siparis_SP26-0412.pdf", "SP26-0412", "03.11.2026", "20.11.2026", False, p1)

# 2) Cok sayfali - GG'de olmayan siparis (SP26-0420)
p2 = []
kodlar = [m[0] for m in MALZ]
dates = ["14.12.2026", "21.12.2026", "28.12.2026", "04.01.2027", "11.01.2027"]
for i in range(40):
    kod = kodlar[i % len(kodlar)]
    p2.append(row((i + 1) * 10, kod, random.choice([50, 100, 120, 150, 200, 250, 500]),
                  dates[i // 9], "Acil" if i % 13 == 0 else ""))
# GG 18.11'de gorunecek iki satiri sabitle
p2[10] = row(110, "K12-9050-301", 120, "14.12.2026")  # index 10 -> kod 9050-301 zaten
p2[3] = row(40, "K12-5120-011", 250, "14.12.2026")
t2 = make_pdf("Siparis_SP26-0420.pdf", "SP26-0420", "17.11.2026", "14.12.2026", False, p2)

# 3) Ongoru
p3 = [row(10, "K12-6001-100", 4000, "15.02.2027"), row(20, "K12-6001-101", 4000, "15.02.2027"),
      row(30, "K12-9050-300", 300, "01.03.2027")]
t3 = make_pdf("Ongoru_SP26-0421.pdf", "SP26-0421", "18.11.2026", "15.02.2027", True, p3)

beklenen = {
    "Siparis_SP26-0412.pdf": {"siparisNo": "SP26-0412", "satir": len(p1), "toplam": t1, "ongoru": False},
    "Siparis_SP26-0420.pdf": {"siparisNo": "SP26-0420", "satir": len(p2), "toplam": t2, "ongoru": False,
                              "miktarToplam": sum(r[3] for r in p2)},
    "Ongoru_SP26-0421.pdf": {"siparisNo": "SP26-0421", "satir": len(p3), "toplam": t3, "ongoru": True},
    "stokDepoToplam": depo_toplam,
}
with open(os.path.join(OUT, "beklenen.json"), "w", encoding="utf-8") as f:
    json.dump(beklenen, f, ensure_ascii=False, indent=1)
print(json.dumps(beklenen, ensure_ascii=False, indent=1))
