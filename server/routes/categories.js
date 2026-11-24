'use strict';

const express = require('express');
const { all, get, run, tx, applyBalance } = require('../db');
const { wrap, fail, toInt, sanitizeColor } = require('../util');

const router = express.Router();

router.get('/', wrap((req, res) => {
  const type = req.query.type;
  const params = [req.user.id];
  let sql = `SELECT c.*, COUNT(t.id) AS tx_count,
                    COALESCE(SUM(t.amount),0) AS total_amount
             FROM categories c LEFT JOIN transactions t ON t.category_id = c.id
             WHERE c.user_id = ?`;
  if (type === 'income' || type === 'expense') {
    sql += ' AND c.type = ?';
    params.push(type);
  }
  sql += ' GROUP BY c.id ORDER BY c.type, c.sort, c.id';
  res.json({ items: all(sql, params) });
}));

router.post('/', wrap((req, res) => {
  const { name, type, icon = '🏷️' } = req.body || {};
  if (!String(name || '').trim()) fail(400, '分类名称不能为空');
  if (!['income', 'expense'].includes(type)) fail(400, '分类类型不合法');
  if (get('SELECT id FROM categories WHERE user_id = ? AND name = ? AND type = ?', [req.user.id, String(name).trim(), type])) {
    fail(409, '同类型下已存在同名分类');
  }
  const color = sanitizeColor(req.body?.color);
  const sort = get('SELECT COALESCE(MAX(sort),0)+1 AS s FROM categories WHERE user_id = ? AND type = ?', [req.user.id, type]).s;
  const { id } = run(
    'INSERT INTO categories (user_id, name, type, icon, color, sort) VALUES (?,?,?,?,?,?)',
    [req.user.id, String(name).trim(), type, String(icon).slice(0, 8), color, sort]
  );
  res.status(201).json({ item: get('SELECT * FROM categories WHERE id = ?', [id]) });
}));

router.patch('/:id', wrap((req, res) => {
  const id = toInt(req.params.id);
  const cat = get('SELECT * FROM categories WHERE id = ? AND user_id = ?', [id, req.user.id]);
  if (!cat) fail(404, '分类不存在');
  const { name, icon, color, type } = req.body || {};
  if (type !== undefined && type !== cat.type) {
    const used = get('SELECT COUNT(*) AS n FROM transactions WHERE category_id = ?', [id]).n;
    if (used > 0) fail(409, '该分类已有流水，不能修改收支类型');
  }
  if (type !== undefined && !['income', 'expense'].includes(type)) fail(400, '分类类型不合法');
  const safeColor = color === undefined ? null : sanitizeColor(color);
  run(
    'UPDATE categories SET name = COALESCE(?, name), icon = COALESCE(?, icon), color = COALESCE(?, color), type = COALESCE(?, type) WHERE id = ?',
    [name?.trim() || null, icon !== undefined ? String(icon).slice(0, 8) : null, safeColor, type ?? null, id]
  );
  res.json({ item: get('SELECT * FROM categories WHERE id = ?', [id]) });
}));

/** 拖拽排序：一次提交完整的 id 顺序 */
router.put('/order', wrap((req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(toInt) : null;
  if (!ids || !ids.length) fail(400, '缺少排序数组 ids');
  const owned = all('SELECT id FROM categories WHERE user_id = ?', [req.user.id]).map((r) => r.id);
  if (ids.some((id) => !owned.includes(id))) fail(400, '包含不属于当前用户的分类');
  tx(() => ids.forEach((id, index) => run('UPDATE categories SET sort = ? WHERE id = ?', [index, id])));
  res.json({ ok: true, order: ids });
}));

router.delete('/:id', wrap((req, res) => {
  const id = toInt(req.params.id);
  const cat = get('SELECT * FROM categories WHERE id = ? AND user_id = ?', [id, req.user.id]);
  if (!cat) fail(404, '分类不存在');
  const count = get('SELECT COUNT(*) AS n FROM transactions WHERE category_id = ?', [id]).n;
  if (count > 0 && req.query.force !== '1') {
    fail(409, `该分类下还有 ${count} 笔流水，确认删除将一并移除，请携带 force=1`);
  }
  const affected = all(
    'SELECT account_id, type, amount FROM transactions WHERE category_id = ? AND user_id = ?',
    [id, req.user.id]
  );
  tx(() => {
    // 删除流水前先把账户余额回滚，避免账户余额与实际流水不一致
    for (const t of affected) {
      applyBalance(t.account_id, t.type === 'income' ? -t.amount : t.amount);
    }
    run('DELETE FROM budgets WHERE user_id = ? AND category_id = ?', [req.user.id, id]);
    run('DELETE FROM categories WHERE id = ?', [id]);
  });
  res.json({ ok: true, removedTransactions: count, adjustedAccounts: new Set(affected.map((t) => t.account_id)).size });
}));

module.exports = router;