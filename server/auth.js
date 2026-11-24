'use strict';

const crypto = require('node:crypto');
const { SECRET } = require('./config');

const TOKEN_TTL = 7 * 24 * 3600 * 1000; // 7 天

/** scrypt 加盐哈希，返回 { salt, hash } */
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return { salt, hash };
}

function verifyPassword(password, salt, expected) {
  const hash = crypto.scryptSync(String(password), salt, 64);
  const target = Buffer.from(expected, 'hex');
  return hash.length === target.length && crypto.timingSafeEqual(hash, target);
}

const b64url = (buf) => Buffer.from(buf).toString('base64url');

/** 无状态 Token：payload.signature（HMAC-SHA256） */
function signToken(userId) {
  const payload = b64url(JSON.stringify({ uid: userId, exp: Date.now() + TOKEN_TTL }));
  const sig = crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(token) {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  const expect = crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
  const a = Buffer.from(sig || '');
  const b = Buffer.from(expect);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data.uid || !data.exp || data.exp < Date.now()) return null;
    return data;
  } catch {
    return null;
  }
}

function publicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    currency: row.currency,
    theme: row.theme,
    createdAt: row.created_at
  };
}

/** Express 中间件：解析 Bearer Token 并挂载 req.user */
function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : (req.query.token || '');
  const data = verifyToken(token);
  if (!data) {
    return res.status(401).json({ error: '登录已过期，请重新登录' });
  }
  const { get } = require('./db');
  const user = get('SELECT * FROM users WHERE id = ?', [data.uid]);
  if (!user) return res.status(401).json({ error: '用户不存在' });
  req.user = user;
  next();
}

module.exports = { hashPassword, verifyPassword, signToken, verifyToken, requireAuth, publicUser };