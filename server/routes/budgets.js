'use strict';

const express = require('express');
const { all, get, run } = require('../db');
const { wrap, fail, toInt, toAmount, monthRange } = require('../util');

const router = express.Router();

function currentPeriod(query) {
  const now = new Date();
  const year = toInt(query.year, now.getFullYear());
  const month = toInt(query.month, now.getMonth() + 1);
  return monthRange(year, month);
}

router.get('/', wrap((req, res) => {
  const { year, month, start, end } = currentPeriod(req.query);
  const budgets = all(
    `SELECT b.*, c.name AS category_name, c.icon AS category_icon, c.color AS category_color
     FROM budgets b LEFT JOIN categories c ON c.id = b.category_id AND c.user_id = b.user_id
     WHERE b.user_id = ? AND b.year = ? AND b.month = ?
     ORDER BY b.category_id = 0 DESC, b.amount DESC`,
    [req.user.id, year, month]
  );
  const spentRows = all(
    `SELECT category_id, SUM(amount) AS spent FROM transactions
     WHERE user_id = ? AND type = 'expense' AND occurred_at BETWEEN ? AND ?
     GROUP BY category_id`,
    [req.user.id, start, end]
  );
  const spentMap = new Map(spentRows.map((r) => [r.category_id, Number(r.spent)]));
  const totalSpent = spentRows.reduce((s, r) => s + Number(r.spent), 0);

  const items = budgets.map((b) => {
    const spent = b.category_id === 0 ? totalSpent : (spentMap.get(b.category_id) || 0);
    const ratio = b.amount > 0 ? spent / b.amount : 0;
    return {
      ...b,
      categoryName: b.category_id === 0 ? '总预算' : (b.category_name || '已删除分类'),
      categoryIcon: b.category_id === 0 ? '🎯' : (b.category_icon || '🏷️'),
      categoryColor: b.category_id === 0 ? '#0f766e' : (b.category_color || '#64748b'),
      spent: Math.round(spent * 100) / 100,
      remaining: Math.round((b.amount - spent) * 100) / 100,
      ratio: Math.round(ratio * 1000) / 10,
      status: ratio > 1 ? 'over' : ratio >= 0.8 ? 'warn' : 'safe'
    };
  });
  const overall = items.find((b) => b.category_id === 0) || null;
  res.json({
    year, month, items,
    overall,
    totalSpent: Math.round(totalSpent * 100) / 100,
    totalBudget: overall ? overall.amount : items.reduce((s, b) => s + b.amount, 0),
    categoryBudgetSum: items.filter((b) => b.category_id !== 0).reduce((s, b) => s + b.amount, 0)
  });
}));

router.post('/', wrap((req, res) => {
  const { year, month, amount } = req.body || {};
  const categoryId = toInt(req.body?.categoryId, 0);
  const range = monthRange(year, month);
  const value = toAmount(amount, '预算金额');
  if (categoryId !== 0) {
    const cat = get("SELECT * FROM categories WHERE id = ? AND user_id = ? AND type = 'expense'",
      [categoryId, req.user.id]);
    if (!cat) fail(400, '预算只能绑定到支出分类');
  }
  run(
    `INSERT INTO budgets (user_id, category_id, year, month, amount) VALUES (?,?,?,?,?)
     ON CONFLICT (user_id, category_id, year, month) DO UPDATE SET amount = excluded.amount`,
    [req.user.id, categoryId, range.year, range.month, value]
  );
  const item = get(
    'SELECT * FROM budgets WHERE user_id = ? AND category_id = ? AND year = ? AND month = ?',
    [req.user.id, categoryId, range.year, range.month]
  );
  res.status(201).json({ item });
}));

router.patch('/:id', wrap((req, res) => {
  const id = toInt(req.params.id);
  const row = get('SELECT * FROM budgets WHERE id = ? AND user_id = ?', [id, req.user.id]);
  if (!row) fail(404, '预算不存在');
  const amount = toAmount(req.body?.amount, '预算金额');
  run('UPDATE budgets SET amount = ? WHERE id = ?', [amount, id]);
  res.json({ item: get('SELECT * FROM budgets WHERE id = ?', [id]) });
}));

router.delete('/:id', wrap((req, res) => {
  const id = toInt(req.params.id);
  if (!get('SELECT id FROM budgets WHERE id = ? AND user_id = ?', [id, req.user.id])) fail(404, '预算不存在');
  run('DELETE FROM budgets WHERE id = ?', [id]);
  res.json({ ok: true });
}));

/** 预算建议：取最近 3 个完整月份的分类平均支出 */
router.get('/suggest', wrap((req, res) => {
  const now = new Date();
  const endMonth = new Date(now.getFullYear(), now.getMonth(), 1); // 不含本月
  const startMonth = new Date(endMonth.getFullYear(), endMonth.getMonth() - 3, 1);
  const start = `${startMonth.getFullYear()}-${String(startMonth.getMonth() + 1).padStart(2, '0')}-01`;
  const end = `${endMonth.getFullYear()}-${String(endMonth.getMonth() + 1).padStart(2, '0')}-01`;

  const rows = all(
    `SELECT c.id, c.name, c.icon, c.color, ROUND(SUM(t.amount) / 3.0, 2) AS avg
     FROM transactions t JOIN categories c ON c.id = t.category_id
     WHERE t.user_id = ? AND t.type = 'expense' AND t.occurred_at >= ? AND t.occurred_at < ?
     GROUP BY c.id ORDER BY avg DESC`,
    [req.user.id, start, end]
  );
  const total = rows.reduce((s, r) => s + Number(r.avg), 0);
  res.json({ items: rows, total: Math.round(total * 100) / 100, basedOn: { start, end } });
}));

module.exports = router;