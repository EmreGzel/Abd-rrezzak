# FKT Sipariş Takip

Tedarikçi sipariş takibi: genel görünüm (ERP dökümü) + FKT sipariş mektubu PDF'leri + stok →
FIFO stok dağıtımı → üretim → sevkiyat/etiket. Windows'ta internetsiz, kurulumsuz çalışır
(resmi node.exe + BASLAT.bat), arayüz tarayıcıda.

| Klasör | İçerik |
|---|---|
| `app/` | Sunucu (`server.js`, `lib/`), arayüz (`public/`), testler (`test/`) |
| `paket/` | `BASLAT.bat`, `KULLANIM.txt`, kullanım kılavuzu (PPTX/PDF), ekran görüntüleri, kabul raporu |
| `ornek-veri/` | Sentetik örnek dosyalar (gerçek dosyalar gelene kadar) — `tools/ornek_veri_uret.py` |
| `tools/` | `paketle.sh` (Windows zip), `tek-exe.sh` (tek dosya alternatifi), `bagimsiz_hesap.py` (testteki bağımsız hesap), `kilavuz_sunum.py` |

Geliştirme: `cd app && npm ci && node server.js` · Kabul testi: `node test/kabul.js` (python3 + openpyxl + pdftotext gerekir)
· Paket: `bash tools/paketle.sh && bash tools/tek-exe.sh` → `../dist/`.
