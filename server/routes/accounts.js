'use strict';

const express = require('express');
const { all, get, run, tx } = require('../db');
const { wrap, fail, toInt, sanitizeColor } = require('../util');

const router = express.Router();
const TYPES = ['cash', 'debit', 'credit', 'ewallet'];

router.get('/', wrap((req, res) => {
  const rows = all(
    `SELECT a.*, COUNT(t.id) AS tx_count,
            COALESCE(SUM(CASE WHEN t.type='income' THEN t.amount END),0) AS total_income,
            COALESCE(SUM(CASE WHEN t.type='expense' THEN t.amount END),0) AS total_expense
     FROM accounts a LEFT JOIN transactions t ON t.account_id = a.id
     WHERE a.user_id = ? AND a.archived = 0
     GROUP BY a.id ORDER BY a.sort, a.id`,
    [req.user.id]
  );
  const total = rows.reduce((s, a) => s + Number(a.balance), 0);
  res.json({
    items: rows,
    total: Math.round(total * 100) / 100,
    typeStats: TYPES.map((type) => ({
      type,
      count: rows.filter((a) => a.type === type).length,
      total: rows.filter((a) => a.type === type).reduce((s, a) => s + Number(a.balance), 0)
    }))
  });
}));

router.post('/', wrap((req, res) => {
  const { name, type = 'debit', icon = '💳', balance = 0 } = req.body || {};
  if (!String(name || '').trim()) fail(400, '账户名称不能为空');
  if (!TYPES.includes(type)) fail(400, '账户类型不合法');
  const amount = Number(balance);
  if (!Number.isFinite(amount) || Math.abs(amount) > 1e9) fail(400, '初始余额不合法');
  const color = sanitizeColor(req.body?.color, '#4f7cff');
  const sort = get('SELECT COALESCE(MAX(sort),0)+1 AS s FROM accounts WHERE user_id = ?', [req.user.id]).s;
  const { id } = run(
    'INSERT INTO accounts (user_id, name, type, balance, icon, color, sort) VALUES (?,?,?,?,?,?,?)',
    [req.user.id, String(name).trim(), type, Math.round(amount * 100) / 100, String(icon).slice(0, 8), color, sort]
  );
  res.status(201).json({ item: get('SELECT * FROM accounts WHERE id = ?', [id]) });
}));

router.patch('/:id', wrap((req, res) => {
  const acc = get('SELECT * FROM accounts WHERE id = ? AND user_id = ?', [toInt(req.params.id), req.user.id]);
  if (!acc) fail(404, '账户不存在');
  const { name, type, icon, color, balance, sort } = req.body || {};
  if (type !== undefined && !TYPES.includes(type)) fail(400, '账户类型不合法');
  if (balance !== undefined && !Number.isFinite(Number(balance))) fail(400, '余额不合法');
  const safeColor = color === undefined ? null : sanitizeColor(color, '#4f7cff');
  run(
    `UPDATE accounts SET name = COALESCE(?, name), type = COALESCE(?, type), icon = COALESCE(?, icon),
       color = COALESCE(?, color), balance = COALESCE(?, balance), sort = COALESCE(?, sort)
     WHERE id = ?`,
    [name?.trim() || null, type ?? null, icon !== undefined ? String(icon).slice(0, 8) : null, safeColor,
      balance !== undefined ? Math.round(Number(balance) * 100) / 100 : null,
      sort !== undefined ? toInt(sort) : null, acc.id]
  );
  res.json({ item: get('SELECT * FROM accounts WHERE id = ?', [acc.id]) });
}));

router.delete('/:id', wrap((req, res) => {
  const id = toInt(req.params.id);
  const acc = get('SELECT * FROM accounts WHERE id = ? AND user_id = ?', [id, req.user.id]);
  if (!acc) fail(404, '账户不存在');
  const count = get('SELECT COUNT(*) AS n FROM transactions WHERE account_id = ?', [id]).n;
  if (count > 0 && req.query.force !== '1') {
    fail(409, `该账户下还有 ${count} 笔流水，确认删除将一并移除，请携带 force=1`);
  }
  tx(() => run('DELETE FROM accounts WHERE id = ?', [id]));
  res.json({ ok: true, removedTransactions: count });
}));

module.exports = router;