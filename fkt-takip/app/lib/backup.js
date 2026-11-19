'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { emptyState } = require('./store');
const { verifyPassword } = require('./auth');
const { OpError } = require('./ops');
const { today } = require('./util');

const FORMAT = 'fkt-siparis-takip-yedek';

class Backup {
  constructor(store) { this.store = store; this.timer = null; }
  get dir() { return path.join(this.store.dataDir, 'yedekler'); }

  buffer() {
    const payload = { format: FORMAT, version: 1, at: new Date().toISOString(), state: { ...this.store.state, sessions: {} }, audit: this.store.audit };
    return zlib.gzipSync(Buffer.from(JSON.stringify(payload)));
  }

  create(reason = 'elle', user) {
    fs.mkdirSync(this.dir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
    const file = path.join(this.dir, `yedek_${stamp}_${reason}.json.gz`);
    fs.writeFileSync(file, this.buffer());
    this.prune();
    if (user !== undefined) this.store.log(user, 'YEDEK ALINDI', path.basename(file), null, null, reason);
    return file;
  }

  list() {
    try {
      return fs.readdirSync(this.dir).filter((f) => f.endsWith('.json.gz')).sort().reverse()
        .map((f) => { const s = fs.statSync(path.join(this.dir, f)); return { ad: f, boyut: s.size, tarih: s.mtime.toISOString() }; });
    } catch { return []; }
  }

  prune() {
    const keep = Math.max(3, this.store.state.settings.yedekSakla || 30);
    const auto = this.list().filter((b) => b.ad.includes('_gunluk'));
    for (const b of auto.slice(keep)) { try { fs.unlinkSync(path.join(this.dir, b.ad)); } catch { /* yok */ } }
  }

  /** Gunluk otomatik yedek: bugun alinmadiysa al */
  daily() {
    const t = today();
    const has = this.list().some((b) => b.ad.includes('_gunluk') && b.tarih.slice(0, 10) === t);
    const hhmm = new Date().toTimeString().slice(0, 5);
    if (!has && hhmm >= (this.store.state.settings.gunlukYedekSaat || '00:00')) { this.create('gunluk', null); this.store.log(null, 'GÜNLÜK YEDEK', '', null, null); }
  }
  startDaily() { this.daily(); this.timer = setInterval(() => { try { this.daily(); } catch (e) { console.error('Günlük yedek hatası', e.message); } }, 10 * 60 * 1000); this.timer.unref(); }

  parse(buf) {
    let txt;
    try { txt = buf[0] === 0x1f && buf[1] === 0x8b ? zlib.gunzipSync(buf).toString('utf8') : buf.toString('utf8'); } catch { throw new OpError('Yedek dosyası açılamadı'); }
    let j; try { j = JSON.parse(txt); } catch { throw new OpError('Yedek dosyası geçersiz'); }
    if (j.format !== FORMAT || !j.state || !Array.isArray(j.state.lines)) throw new OpError('Bu dosya bir FKT Sipariş Takip yedeği değil');
    return j;
  }

  restore(buf, user) {
    const j = this.parse(buf);
    const pre = this.create('geri-yukleme-oncesi', user);
    const sessions = {};
    for (const [t, s] of Object.entries(this.store.state.sessions)) if (j.state.users.some((u) => u.id === s.userId && u.active)) sessions[t] = s;
    j.state.sessions = sessions;
    const audit = j.audit || [];
    this.store.replaceAll(j.state, audit);
    this.store.log(user, 'YEDEKTEN GERİ YÜKLENDİ', '', null, { yedekTarihi: j.at, satir: j.state.lines.length }, `Önceki durum yedeklendi: ${path.basename(pre)}`);
    return { yedekTarihi: j.at, satir: j.state.lines.length, oncekiYedek: path.basename(pre) };
  }

  reset(user, { mode, confirm, password }) {
    if (confirm !== 'SIFIRLA') throw new OpError('Onay için SIFIRLA yazmalısınız');
    const u = this.store.state.users.find((x) => x.id === user.id);
    if (!verifyPassword(password, u)) throw new OpError('Şifre yanlış', 403);
    if (!['operasyon', 'hepsi'].includes(mode)) throw new OpError('Geçersiz sıfırlama türü');
    const pre = this.create('sifirlama-oncesi', user);
    const st = this.store.state;
    const fresh = emptyState();
    if (mode === 'operasyon') {
      fresh.users = st.users; fresh.sessions = st.sessions; fresh.settings = { ...st.settings };
      this.store.replaceAll(fresh, null);
      this.store.log(user, 'SİSTEM SIFIRLANDI', 'operasyon verisi', null, null, `Önce yedek: ${path.basename(pre)}`);
    } else {
      this.store.replaceAll(fresh, []);
      this.store.log(null, 'SİSTEM SIFIRLANDI', 'her şey', null, null, `${user.username} tarafından. Önce yedek: ${path.basename(pre)}`);
    }
    return { mod: mode, oncekiYedek: path.basename(pre) };
  }
}

module.exports = { Backup };
