'use strict';

const express = require('express');
const { all, get, run, tx, applyBalance } = require('../db');
const { wrap, fail, toInt, toAmount, isValidDate, monthRange, clampPaging } = require('../util');

const router = express.Router();

const BASE_SELECT = `
  SELECT t.*, c.name AS category_name, c.icon AS category_icon, c.color AS category_color,
         a.name AS account_name, a.icon AS account_icon, a.color AS account_color
  FROM transactions t
  JOIN categories c ON c.id = t.category_id
  JOIN accounts a   ON a.id = t.account_id`;

/** 组装筛选条件，列表与汇总共用 */
function buildFilter(userId, query) {
  const where = ['t.user_id = ?'];
  const params = [userId];

  if (query.month && /^\d{4}-\d{2}$/.test(query.month)) {
    const [y, m] = query.month.split('-').map(Number);
    const range = monthRange(y, m);
    where.push('t.occurred_at BETWEEN ? AND ?');
    params.push(range.start, range.end);
  }
  if (isValidDate(query.from)) { where.push('t.occurred_at >= ?'); params.push(query.from); }
  if (isValidDate(query.to)) { where.push('t.occurred_at <= ?'); params.push(query.to); }
  if (['income', 'expense'].includes(query.type)) { where.push('t.type = ?'); params.push(query.type); }
  if (query.categoryId) { where.push('t.category_id = ?'); params.push(toInt(query.categoryId)); }
  if (query.accountId) { where.push('t.account_id = ?'); params.push(toInt(query.accountId)); }
  if (query.q && String(query.q).trim()) {
    const kw = `%${String(query.q).trim()}%`;
    where.push('(t.note LIKE ? OR c.name LIKE ? OR a.name LIKE ?)');
    params.push(kw, kw, kw);
  }
  if (query.min !== undefined && query.min !== '') { where.push('t.amount >= ?'); params.push(Number(query.min) || 0); }
  if (query.max !== undefined && query.max !== '') { where.push('t.amount <= ?'); params.push(Number(query.max) || 1e9); }
  return { clause: where.join(' AND '), params };
}

const SORTS = {
  date_desc: 't.occurred_at DESC, t.id DESC',
  date_asc: 't.occurred_at ASC, t.id ASC',
  amount_desc: 't.amount DESC, t.id DESC',
  amount_asc: 't.amount ASC, t.id ASC'
};

router.get('/', wrap((req, res) => {
  const { clause, params } = buildFilter(req.user.id, req.query);
  const { page, pageSize, offset } = clampPaging(req.query);
  const order = SORTS[req.query.sort] || SORTS.date_desc;

  const summary = get(
    `SELECT COUNT(*) AS count,
            COALESCE(SUM(CASE WHEN t.type='income' THEN t.amount END),0) AS income,
            COALESCE(SUM(CASE WHEN t.type='expense' THEN t.amount END),0) AS expense
     FROM transactions t JOIN categories c ON c.id = t.category_id
     JOIN accounts a ON a.id = t.account_id
     WHERE ${clause}`,
    params
  );
  const total = summary.count;
  const items = all(`${BASE_SELECT} WHERE ${clause} ORDER BY ${order} LIMIT ? OFFSET ?`,
    [...params, pageSize, offset]);

  res.json({
    items,
    page,
    pageSize,
    total,
    pages: Math.max(1, Math.ceil(total / pageSize)),
    summary: {
      count: total,
      income: summary.income,
      expense: summary.expense,
      net: Math.round((summary.income - summary.expense) * 100) / 100
    }
  });
}));

router.get('/years', wrap((req, res) => {
  const rows = all(
    "SELECT DISTINCT substr(occurred_at,1,4) AS year FROM transactions WHERE user_id = ? ORDER BY year DESC",
    [req.user.id]
  );
  res.json({ years: rows.map((r) => Number(r.year)) });
}));

router.get('/:id', wrap((req, res) => {
  const item = get(`${BASE_SELECT} WHERE t.id = ? AND t.user_id = ?`, [toInt(req.params.id), req.user.id]);
  if (!item) fail(404, '账单不存在');
  res.json({ item });
}));

function readPayload(body, userId) {
  const account = get('SELECT * FROM accounts WHERE id = ? AND user_id = ?', [toInt(body.accountId), userId]);
  if (!account) fail(400, '账户不存在');
  const category = get('SELECT * FROM categories WHERE id = ? AND user_id = ?', [toInt(body.categoryId), userId]);
  if (!category) fail(400, '分类不存在');
  const amount = toAmount(body.amount);
  const type = body.type || category.type;
  if (!['income', 'expense'].includes(type)) fail(400, '收支类型不合法');
  if (type !== category.type) fail(400, '收支类型与所选分类不一致');
  if (!isValidDate(body.occurredAt)) fail(400, '日期格式应为 YYYY-MM-DD');
  return { account, category, amount, type, occurredAt: body.occurredAt, note: String(body.note || '').slice(0, 200) };
}

router.post('/', wrap((req, res) => {
  const p = readPayload(req.body || {}, req.user.id);
  const id = tx(() => {
    const r = run(
      `INSERT INTO transactions (user_id, account_id, category_id, type, amount, note, occurred_at)
       VALUES (?,?,?,?,?,?,?)`,
      [req.user.id, p.account.id, p.category.id, p.type, p.amount, p.note, p.occurredAt]
    );
    applyBalance(p.account.id, p.type === 'income' ? p.amount : -p.amount);
    return r.id;
  });
  res.status(201).json({ item: get(`${BASE_SELECT} WHERE t.id = ?`, [id]) });
}));

router.patch('/:id', wrap((req, res) => {
  const id = toInt(req.params.id);
  const old = get('SELECT * FROM transactions WHERE id = ? AND user_id = ?', [id, req.user.id]);
  if (!old) fail(404, '账单不存在');
  const merged = {
    accountId: req.body.accountId ?? old.account_id,
    categoryId: req.body.categoryId ?? old.category_id,
    amount: req.body.amount ?? old.amount,
    type: req.body.type ?? old.type,
    occurredAt: req.body.occurredAt ?? old.occurred_at,
    note: req.body.note ?? old.note
  };
  const p = readPayload(merged, req.user.id);

  tx(() => {
    applyBalance(old.account_id, old.type === 'income' ? -old.amount : old.amount);
    run(
      `UPDATE transactions SET account_id = ?, category_id = ?, type = ?, amount = ?, note = ?,
         occurred_at = ?, updated_at = datetime('now','localtime') WHERE id = ?`,
      [p.account.id, p.category.id, p.type, p.amount, p.note, p.occurredAt, id]
    );
    applyBalance(p.account.id, p.type === 'income' ? p.amount : -p.amount);
  });
  res.json({ item: get(`${BASE_SELECT} WHERE t.id = ?`, [id]) });
}));

router.delete('/:id', wrap((req, res) => {
  const id = toInt(req.params.id);
  const old = get('SELECT * FROM transactions WHERE id = ? AND user_id = ?', [id, req.user.id]);
  if (!old) fail(404, '账单不存在');
  tx(() => {
    run('DELETE FROM transactions WHERE id = ?', [id]);
    applyBalance(old.account_id, old.type === 'income' ? -old.amount : old.amount);
  });
  res.json({ ok: true });
}));

module.exports = router;