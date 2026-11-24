'use strict';

const express = require('express');
const { all, get, run, applyBalance, advance, processRecurring, todayStr } = require('../db');
const { wrap, fail, toInt, toAmount, isValidDate } = require('../util');

const router = express.Router();

const SELECT = `
  SELECT r.*, a.name AS account_name, a.icon AS account_icon,
         c.name AS category_name, c.icon AS category_icon, c.color AS category_color
  FROM recurring_bills r
  JOIN accounts a ON a.id = r.account_id
  JOIN categories c ON c.id = r.category_id`;

function withDaysLeft(row) {
  const today = new Date(`${todayStr()}T00:00:00`);
  const next = new Date(`${row.next_run}T00:00:00`);
  return { ...row, daysLeft: Math.round((next - today) / 86400000) };
}

router.get('/', wrap((req, res) => {
  processRecurring(req.user.id);
  const items = all(`${SELECT} WHERE r.user_id = ? ORDER BY r.enabled DESC, r.next_run ASC`, [req.user.id])
    .map(withDaysLeft);
  res.json({
    items,
    summary: {
      active: items.filter((i) => i.enabled).length,
      monthlyExpense: items.filter((i) => i.enabled && i.type === 'expense' && i.frequency === 'monthly')
        .reduce((s, i) => s + i.amount, 0)
    }
  });
}));

router.post('/', wrap((req, res) => {
  const p = validate(req.body || {}, req.user.id);
  const { id } = run(
    `INSERT INTO recurring_bills (user_id, account_id, category_id, name, type, amount, frequency, next_run, auto_post, enabled)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
    [req.user.id, p.account.id, p.category.id, p.name, p.type, p.amount, p.frequency, p.nextRun,
      p.autoPost ? 1 : 0, p.enabled ? 1 : 0]
  );
  res.status(201).json({ item: withDaysLeft(get(`${SELECT} WHERE r.id = ?`, [id])) });
}));

router.patch('/:id', wrap((req, res) => {
  const id = toInt(req.params.id);
  const old = get('SELECT * FROM recurring_bills WHERE id = ? AND user_id = ?', [id, req.user.id]);
  if (!old) fail(404, '定期账单不存在');
  const merged = {
    accountId: req.body.accountId ?? old.account_id,
    categoryId: req.body.categoryId ?? old.category_id,
    name: req.body.name ?? old.name,
    type: req.body.type ?? old.type,
    amount: req.body.amount ?? old.amount,
    frequency: req.body.frequency ?? old.frequency,
    nextRun: req.body.nextRun ?? old.next_run,
    autoPost: req.body.autoPost ?? old.auto_post,
    enabled: req.body.enabled ?? old.enabled
  };
  const p = validate(merged, req.user.id);
  run(
    `UPDATE recurring_bills SET account_id=?, category_id=?, name=?, type=?, amount=?, frequency=?,
       next_run=?, auto_post=?, enabled=? WHERE id=?`,
    [p.account.id, p.category.id, p.name, p.type, p.amount, p.frequency, p.nextRun,
      p.autoPost ? 1 : 0, p.enabled ? 1 : 0, id]
  );
  res.json({ item: withDaysLeft(get(`${SELECT} WHERE r.id = ?`, [id])) });
}));

router.delete('/:id', wrap((req, res) => {
  const id = toInt(req.params.id);
  if (!get('SELECT id FROM recurring_bills WHERE id = ? AND user_id = ?', [id, req.user.id])) {
    fail(404, '定期账单不存在');
  }
  run('DELETE FROM recurring_bills WHERE id = ?', [id]);
  res.json({ ok: true });
}));

/** 手动“立即入账”一期 */
router.post('/:id/run', wrap((req, res) => {
  const id = toInt(req.params.id);
  const bill = get('SELECT * FROM recurring_bills WHERE id = ? AND user_id = ?', [id, req.user.id]);
  if (!bill) fail(404, '定期账单不存在');
  const date = bill.next_run;
  run(
    `INSERT INTO transactions (user_id, account_id, category_id, type, amount, note, occurred_at)
     VALUES (?,?,?,?,?,?,?)`,
    [bill.user_id, bill.account_id, bill.category_id, bill.type, bill.amount, `${bill.name}（手动入账）`, date]
  );
  applyBalance(bill.account_id, bill.type === 'income' ? bill.amount : -bill.amount);
  const next = advance(bill.next_run, bill.frequency);
  run('UPDATE recurring_bills SET next_run = ?, last_run = ? WHERE id = ?', [next, todayStr(), id]);
  res.json({ ok: true, postedAt: date, nextRun: next });
}));

/** 手动触发一次到期扫描 */
router.post('/process', wrap((req, res) => {
  res.json({ posted: processRecurring(req.user.id) });
}));

function validate(body, userId) {
  const account = get('SELECT * FROM accounts WHERE id = ? AND user_id = ?', [toInt(body.accountId), userId]);
  if (!account) fail(400, '账户不存在');
  const category = get('SELECT * FROM categories WHERE id = ? AND user_id = ?', [toInt(body.categoryId), userId]);
  if (!category) fail(400, '分类不存在');
  const name = String(body.name || '').trim();
  if (!name) fail(400, '账单名称不能为空');
  const amount = toAmount(body.amount);
  const type = body.type || category.type;
  if (type !== category.type) fail(400, '收支类型与所选分类不一致');
  const frequency = body.frequency || 'monthly';
  if (!['weekly', 'monthly', 'yearly'].includes(frequency)) fail(400, '周期不合法');
  if (!isValidDate(body.nextRun)) fail(400, '下次入账日期格式应为 YYYY-MM-DD');
  return {
    account, category, name, amount, type, frequency, nextRun: body.nextRun,
    autoPost: body.autoPost !== false && body.autoPost !== 0,
    enabled: body.enabled !== false && body.enabled !== 0
  };
}

module.exports = router;