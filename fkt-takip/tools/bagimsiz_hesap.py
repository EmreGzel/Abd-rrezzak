# -*- coding: utf-8 -*-
"""Uygulamadan BAGIMSIZ kontrol hesabi (kabul testi icin).
Kaynak dosyalari openpyxl ve pdftotext ile kendisi okur, FIFO stok dagitimini kendisi hesaplar.
Kullanim: python3 bagimsiz_hesap.py <gg.xlsx> <stok.xlsx> [pdf ...]  -> JSON (stdout)
"""
import sys, json, re, subprocess, datetime as dt
from openpyxl import load_workbook


def iso(v):
    if isinstance(v, dt.datetime):
        return v.strftime('%Y-%m-%d')
    if isinstance(v, str) and re.match(r'\d\d\.\d\d\.\d{4}', v):
        d, m, y = v[:10].split('.')
        return f'{y}-{m}-{d}'
    return None


def read_gg(p):
    ws = load_workbook(p, data_only=True).active
    rows = list(ws.iter_rows(values_only=True))
    h = [str(x).strip() for x in rows[0]]
    ix = {k: h.index(k) for k in h}
    out = []
    for r in rows[1:]:
        if not r[ix['Malzeme Kodu']]:
            continue
        out.append({'evrakNo': str(r[ix['Evrak No']]), 'kod': str(r[ix['Malzeme Kodu']]).strip().upper(),
                    'istenen': iso(r[ix['İstenilen Teslim Tarihi']]), 'evrakTarihi': iso(r[ix['Evrak Tarihi']]),
                    'siparis': float(r[ix['Sipariş Miktarı']]), 'gelen': float(r[ix['Gelen Miktar']]), 'kalan': float(r[ix['Kalan Miktar']])})
    return out


def read_stock(p):
    ws = load_workbook(p, data_only=True).active
    rows = list(ws.iter_rows(values_only=True))
    h = [str(x).strip() for x in rows[0]]
    k, dpo = h.index('Malzeme Kodu'), h.index('DEPO')
    tot = {}
    for r in rows[1:]:
        if r[k]:
            tot[str(r[k]).strip().upper()] = tot.get(str(r[k]).strip().upper(), 0) + float(r[dpo] or 0)
    return tot


def read_pdf(p):
    txt = subprocess.run(['pdftotext', '-layout', p, '-'], capture_output=True, text=True).stdout
    sip = re.search(r'Sipariş No:\s*(\S+)', txt).group(1)
    starih = iso(re.search(r'Sipariş Tarihi:\s*(\S+)', txt).group(1))
    ongoru = bool(re.search(r'Sipariş\s+Öngörü\s+X|Öngörü\s+X', txt.replace('  ', ' '))) or 'Ongoru' in p
    rows = []
    for ln in txt.splitlines():
        m = re.match(r'^\s*(\d+)\s+(K\d\d-\d{4}-\d{3})\s+.*?\s([\d.]+)\s+ADET\s+(\d\d\.\d\d\.\d{4})\s+([\d.,]+)\s+([\d.,]+)', ln)
        if m:
            num = lambda s: float(s.replace('.', '').replace(',', '.'))
            rows.append({'evrakNo': sip, 'pos': int(m.group(1)), 'kod': m.group(2), 'miktar': num(m.group(3)),
                         'istenen': iso(m.group(4)), 'netToplam': num(m.group(6))})
    tm = re.search(r'Toplam \(EUR\):\s*([\d.,]+)', txt)
    total = float(tm.group(1).replace('.', '').replace(',', '.')) if tm else None
    return {'siparisNo': sip, 'siparisTarihi': starih, 'ongoru': ongoru, 'rows': rows, 'toplam': total}


def fifo(lines, stock):
    """lines: [{key,kod,istenen,evrakTarihi,evrakNo,acik}] -> key -> (stoktan, uretilecek, birikimli)"""
    res = {}
    by = {}
    for l in lines:
        by.setdefault(l['kod'], []).append(l)
    for kod, ls in by.items():
        ls.sort(key=lambda x: (x['istenen'] or '9999', x['evrakTarihi'] or '9999', x['evrakNo'], x['seq']))
        avail = max(0, stock.get(kod, 0))
        cum = 0
        for l in ls:
            s = min(avail, l['acik']); avail -= s
            u = l['acik'] - s; cum += u
            res[l['key']] = {'stoktan': s, 'uretilecek': u, 'birikimli': cum}
    return res


if __name__ == '__main__':
    gg = read_gg(sys.argv[1]); stock = read_stock(sys.argv[2]); pdfs = [read_pdf(p) for p in sys.argv[3:]]
    lines = []
    seq = 0
    for r in gg:
        seq += 1
        if r['kalan'] > 0:
            lines.append({**r, 'key': f"{r['evrakNo']}|{r['kod']}|{r['istenen']}|{r['siparis']}", 'acik': r['kalan'], 'seq': seq})
    gg_keys = {(r['evrakNo'], r['kod']) for r in gg}
    for p in pdfs:
        for r in p['rows']:
            seq += 1
            if (r['evrakNo'], r['kod']) in gg_keys or p['ongoru']:
                continue  # eslesen satir zaten genel gorunumden geliyor; ongoru dagitima girmez
            lines.append({'evrakNo': r['evrakNo'], 'kod': r['kod'], 'istenen': r['istenen'], 'evrakTarihi': p['siparisTarihi'], 'seq': seq,
                          'key': f"{r['evrakNo']}|{r['kod']}|{r['istenen']}|{r['miktar']}|{r['pos']}", 'acik': r['miktar']})
    print(json.dumps({'gg': gg, 'stock': stock, 'pdfs': pdfs, 'alloc': fifo(lines, stock)}, ensure_ascii=False))
