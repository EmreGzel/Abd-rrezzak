'use strict';
const crypto = require('crypto');
const { id } = require('./util');
const { OpError } = require('./ops');

const ROLES = { yonetici: 'Yönetici', kullanici: 'Kullanıcı', izleyici: 'İzleyici' };
const RANK = { izleyici: 1, kullanici: 2, yonetici: 3 };
const SESSION_IDLE_MS = 7 * 24 * 3600 * 1000;

function hashPassword(pw, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(String(pw), salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
  return { salt, hash, algo: 'scrypt' };
}
function verifyPassword(pw, user) {
  if (!user || !user.hash) return false;
  const h = crypto.scryptSync(String(pw), user.salt, 64, { N: 16384, r: 8, p: 1 });
  const ref = Buffer.from(user.hash, 'hex');
  return h.length === ref.length && crypto.timingSafeEqual(h, ref);
}
const publicUser = (u) => u && ({ id: u.id, username: u.username, name: u.name, role: u.role, roleName: ROLES[u.role], active: u.active, createdAt: u.createdAt, lastLogin: u.lastLogin || null });

function validatePw(pw) { if (!pw || String(pw).length < 6) throw new OpError('Şifre en az 6 karakter olmalı'); }
function validUsername(u) { if (!/^[a-zA-Z0-9._-]{3,32}$/.test(u || '')) throw new OpError('Kullanıcı adı 3-32 karakter; harf, rakam, nokta, tire'); }

class Auth {
  constructor(store) { this.store = store; this.fails = new Map(); }
  get users() { return this.store.state.users; }
  needsSetup() { return !this.users.some((u) => u.role === 'yonetici' && u.active); }

  createUser(actor, { username, name, role, password }) {
    username = String(username || '').trim().toLowerCase();
    validUsername(username); validatePw(password);
    if (!ROLES[role]) throw new OpError('Geçersiz rol');
    if (this.users.some((u) => u.username === username)) throw new OpError('Bu kullanıcı adı zaten var');
    const u = { id: id('u'), username, name: String(name || username).trim(), role, active: true, createdAt: new Date().toISOString(), ...hashPassword(password) };
    this.users.push(u);
    this.store.log(actor, 'KULLANICI EKLENDİ', username, null, { ad: u.name, rol: ROLES[role] });
    this.store.changed('kullanici');
    return publicUser(u);
  }

  updateUser(actor, uid, { name, role, active }) {
    const u = this.users.find((x) => x.id === uid);
    if (!u) throw new OpError('Kullanıcı bulunamadı', 404);
    const before = { ad: u.name, rol: ROLES[u.role], aktif: u.active };
    if (role && !ROLES[role]) throw new OpError('Geçersiz rol');
    const nextRole = role || u.role; const nextActive = active === undefined ? u.active : !!active;
    if (u.role === 'yonetici' && (nextRole !== 'yonetici' || !nextActive) && this.users.filter((x) => x.role === 'yonetici' && x.active).length <= 1) throw new OpError('Son aktif yönetici pasif yapılamaz veya rolü değiştirilemez');
    if (name !== undefined) u.name = String(name).trim() || u.name;
    u.role = nextRole; u.active = nextActive;
    if (!u.active) this.killSessions(u.id);
    this.store.log(actor, 'KULLANICI DÜZENLENDİ', u.username, before, { ad: u.name, rol: ROLES[u.role], aktif: u.active });
    this.store.changed('kullanici');
    return publicUser(u);
  }

  deleteUser(actor, uid) {
    const u = this.users.find((x) => x.id === uid);
    if (!u) throw new OpError('Kullanıcı bulunamadı', 404);
    if (actor.id === uid) throw new OpError('Kendi hesabınızı silemezsiniz');
    if (u.role === 'yonetici' && this.users.filter((x) => x.role === 'yonetici' && x.active).length <= 1 && u.active) throw new OpError('Son aktif yönetici silinemez');
    this.store.state.users = this.users.filter((x) => x.id !== uid);
    this.killSessions(uid);
    this.store.log(actor, 'KULLANICI SİLİNDİ', u.username, { ad: u.name, rol: ROLES[u.role] }, null);
    this.store.changed('kullanici');
  }

  resetPassword(actor, uid, password) {
    const u = this.users.find((x) => x.id === uid);
    if (!u) throw new OpError('Kullanıcı bulunamadı', 404);
    validatePw(password);
    Object.assign(u, hashPassword(password));
    this.killSessions(uid);
    this.store.log(actor, 'ŞİFRE SIFIRLANDI', u.username, null, null);
    this.store.changed('kullanici');
  }

  changeOwnPassword(user, oldPw, newPw) {
    const u = this.users.find((x) => x.id === user.id);
    if (!verifyPassword(oldPw, u)) throw new OpError('Mevcut şifre yanlış', 403);
    validatePw(newPw);
    Object.assign(u, hashPassword(newPw));
    this.store.log(user, 'ŞİFRE DEĞİŞTİRİLDİ', u.username, null, null);
    this.store.changed('kullanici');
  }

  login(username, password, ip, ua) {
    const key = String(username || '').toLowerCase() + '|' + ip;
    const f = this.fails.get(key) || { n: 0, until: 0 };
    if (f.until > Date.now()) throw new OpError('Çok fazla hatalı deneme. 1 dakika sonra tekrar deneyin.', 429);
    const u = this.users.find((x) => x.username === String(username || '').trim().toLowerCase());
    if (!u || !verifyPassword(password, u)) {
      f.n++; if (f.n >= 5) { f.until = Date.now() + 60000; f.n = 0; }
      this.fails.set(key, f);
      this.store.log(null, 'HATALI GİRİŞ', String(username || ''), null, null, ip);
      throw new OpError('Kullanıcı adı veya şifre hatalı', 401);
    }
    if (!u.active) throw new OpError('Hesap pasif. Yöneticinize başvurun.', 403);
    this.fails.delete(key);
    const token = crypto.randomBytes(32).toString('hex');
    this.store.state.sessions[token] = { userId: u.id, createdAt: new Date().toISOString(), lastSeen: Date.now(), ip, ua: String(ua || '').slice(0, 120) };
    u.lastLogin = new Date().toISOString();
    this.store.log(u, 'GİRİŞ', u.username, null, null, ip);
    this.store.changed('oturum');
    return { token, user: publicUser(u) };
  }

  logout(token, user) {
    delete this.store.state.sessions[token];
    if (user) this.store.log(user, 'ÇIKIŞ', user.username, null, null);
    this.store.changed('oturum');
  }

  killSessions(uid) {
    const s = this.store.state.sessions;
    let n = 0;
    for (const [t, v] of Object.entries(s)) if (v.userId === uid) { delete s[t]; n++; }
    return n;
  }

  fromToken(token) {
    if (!token) return null;
    const s = this.store.state.sessions[token];
    if (!s) return null;
    if (Date.now() - s.lastSeen > SESSION_IDLE_MS) { delete this.store.state.sessions[token]; return null; }
    const u = this.users.find((x) => x.id === s.userId);
    if (!u || !u.active) return null;
    s.lastSeen = Date.now();
    return u;
  }

  static can(user, need) { return !!user && RANK[user.role] >= RANK[need]; }
}

module.exports = { Auth, ROLES, RANK, publicUser, verifyPassword, hashPassword };
