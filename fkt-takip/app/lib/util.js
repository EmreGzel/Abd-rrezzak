'use strict';
const crypto = require('crypto');

const pad = (n) => String(n).padStart(2, '0');

/** Her tarih degerini 'YYYY-MM-DD' metnine cevirir (Date, Excel seri no, dd.mm.yyyy, yyyy-mm-dd). */
function toISODate(v) {
  if (v == null || v === '') return null;
  if (v instanceof Date) {
    if (isNaN(v)) return null;
    // exceljs tarihleri UTC gece yarisi olarak verir
    return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`;
  }
  if (typeof v === 'number') {
    if (v > 20000 && v < 80000) { // Excel seri tarihi
      const d = new Date(Math.round((v - 25569) * 86400000));
      return toISODate(d);
    }
    return null;
  }
  if (typeof v === 'object' && v.result !== undefined) return toISODate(v.result);
  const s = String(v).trim();
  let m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})/);
  if (m) return `${m[3]}-${pad(+m[2])}-${pad(+m[1])}`;
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  return null;
}

function trDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}.${m}.${y}`;
}

/** Turkce sayi bicimi dahil sayiya cevirir: "1.234,50" -> 1234.5 */
function toNum(v) {
  if (v == null || v === '') return 0;
  if (typeof v === 'number') return v;
  if (typeof v === 'object' && v.result !== undefined) return toNum(v.result);
  let s = String(v).trim().replace(/\s/g, '');
  if (!s) return 0;
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s) || /^-?\d+,\d+$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
  const n = Number(s);
  return isNaN(n) ? 0 : n;
}

const round = (n, d = 3) => Math.round(n * 10 ** d) / 10 ** d;

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function daysBetween(aIso, bIso) {
  const a = Date.UTC(+aIso.slice(0, 4), +aIso.slice(5, 7) - 1, +aIso.slice(8, 10));
  const b = Date.UTC(+bIso.slice(0, 4), +bIso.slice(5, 7) - 1, +bIso.slice(8, 10));
  return Math.round((b - a) / 86400000);
}

function addDays(iso, n) {
  const d = new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10) + n));
  return d.toISOString().slice(0, 10);
}

/** Pazartesi baslangicli hafta anahtari */
function weekStart(iso) {
  const d = new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)));
  const wd = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - wd);
  return d.toISOString().slice(0, 10);
}

const id = (p = '') => p + crypto.randomBytes(6).toString('hex');

/** Basliklari karsilastirmak icin normallestirme (Turkce karakter, bosluk, buyuk/kucuk). */
function normHead(s) {
  return String(s == null ? '' : s)
    .toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i').replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u')
    .replace(/ö/g, 'o').replace(/ç/g, 'c').replace(/i̇/g, 'i')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

const normCode = (s) => String(s == null ? '' : s).trim().toUpperCase();

function sha1(buf) { return crypto.createHash('sha1').update(buf).digest('hex'); }

/** Dosya adindaki tarihi bulur: "ÇELİKLER 12B 17.11.2026.xlsx" -> 2026-11-17 */
function dateFromFileName(name) {
  const m = String(name).match(/(\d{1,2})[._-](\d{1,2})[._-](\d{4})/);
  if (m) return `${m[3]}-${pad(+m[2])}-${pad(+m[1])}`;
  const m2 = String(name).match(/(\d{4})[._-](\d{2})[._-](\d{2})/);
  if (m2) return `${m2[1]}-${m2[2]}-${m2[3]}`;
  return null;
}

module.exports = { toISODate, trDate, toNum, round, today, daysBetween, addDays, weekStart, id, normHead, normCode, sha1, dateFromFileName, pad };
