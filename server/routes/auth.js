'use strict';

const express = require('express');
const { get, run, createDefaults } = require('../db');
const { hashPassword, verifyPassword, signToken, requireAuth, publicUser } = require('../auth');
const { wrap, fail } = require('../util');

const router = express.Router();

function validateCredentials(username, password) {
  if (!/^[A-Za-z0-9_\u4e00-\u9fa5]{3,20}$/.test(String(username || ''))) {
    fail(400, '用户名需为 3–20 位字母、数字、下划线或中文');
  }
  if (String(password || '').length < 6) fail(400, '密码至少 6 位');
}

router.post('/register', wrap((req, res) => {
  const { username, password } = req.body || {};
  const email = String(req.body?.email || '').trim();
  validateCredentials(username, password);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, '邮箱格式不正确');
  if (get('SELECT id FROM users WHERE username = ?', [username])) fail(409, '该用户名已被注册');

  const { salt, hash } = hashPassword(password);
  const { id } = run(
    'INSERT INTO users (username, email, password_hash, salt) VALUES (?,?,?,?)',
    [username, email, hash, salt]
  );
  createDefaults(id);
  const user = get('SELECT * FROM users WHERE id = ?', [id]);
  res.status(201).json({ token: signToken(id), user: publicUser(user) });
}));

router.post('/login', wrap((req, res) => {
  const { username, password } = req.body || {};
  const user = get('SELECT * FROM users WHERE username = ? OR email = ?', [username, username]);
  if (!user || !verifyPassword(password || '', user.salt, user.password_hash)) {
    fail(401, '用户名或密码错误');
  }
  res.json({ token: signToken(user.id), user: publicUser(user) });
}));

router.get('/me', requireAuth, (req, res) => {
  const stats = get(
    `SELECT COUNT(*) AS txCount,
            COALESCE(SUM(CASE WHEN type='expense' THEN amount END),0) AS expense,
            COALESCE(SUM(CASE WHEN type='income' THEN amount END),0) AS income
     FROM transactions WHERE user_id = ?`,
    [req.user.id]
  );
  res.json({
    user: publicUser(req.user),
    stats,
    accounts: get('SELECT COUNT(*) AS n FROM accounts WHERE user_id = ?', [req.user.id]).n,
    categories: get('SELECT COUNT(*) AS n FROM categories WHERE user_id = ?', [req.user.id]).n
  });
});

router.patch('/me', requireAuth, wrap((req, res) => {
  const { email, currency, theme } = req.body || {};
  const allowedCurrency = ['CNY', 'USD', 'EUR', 'JPY', 'HKD', 'GBP'];
  if (email !== undefined && email !== '' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    fail(400, '邮箱格式不正确');
  }
  if (currency !== undefined && !allowedCurrency.includes(currency)) fail(400, '不支持的币种');
  if (theme !== undefined && !['light', 'dark'].includes(theme)) fail(400, '主题只能是 light 或 dark');
  run(
    `UPDATE users SET email = COALESCE(?, email), currency = COALESCE(?, currency), theme = COALESCE(?, theme)
     WHERE id = ?`,
    [email ?? null, currency ?? null, theme ?? null, req.user.id]
  );
  res.json({ user: publicUser(get('SELECT * FROM users WHERE id = ?', [req.user.id])) });
}));

router.post('/password', requireAuth, wrap((req, res) => {
  const { oldPassword, newPassword } = req.body || {};
  if (!verifyPassword(oldPassword || '', req.user.salt, req.user.password_hash)) fail(400, '原密码不正确');
  if (String(newPassword || '').length < 6) fail(400, '新密码至少 6 位');
  const { salt, hash } = hashPassword(newPassword);
  run('UPDATE users SET salt = ?, password_hash = ? WHERE id = ?', [salt, hash, req.user.id]);
  res.json({ ok: true });
}));

router.delete('/me', requireAuth, wrap((req, res) => {
  run('DELETE FROM users WHERE id = ?', [req.user.id]);
  res.json({ ok: true });
}));

module.exports = router;