'use strict';

const express = require('express');
const { all, get, run, tx, applyBalance } = require('../db');
const { wrap, fail, isValidDate, toAmount, toInt, monthRange, toCSV, parseCSV } = require('../util');

const router = express.Router();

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

function snapshot(userId, query = {}) {
  const { clause, params } = buildFilter(userId, query);
  const transactions = all(
    `SELECT t.id, t.occurred_at, t.type, c.name AS category, a.name AS account, t.amount, t.note
     FROM transactions t JOIN categories c ON c.id = t.category_id JOIN accounts a ON a.id = t.account_id
     WHERE ${clause} ORDER BY t.occurred_at, t.id`,
    params
  );
  return {
    app: 'shiguang-ledger',
    version: 1,
    exportedAt: new Date().toISOString(),
    range: query.month ? { month: query.month } : (query.from && query.to ? { from: query.from, to: query.to } : null),
    accounts: all('SELECT id, name, type, balance, icon, color FROM accounts WHERE user_id = ? ORDER BY sort', [userId]),
    categories: all('SELECT id, name, type, icon, color FROM categories WHERE user_id = ? ORDER BY type, sort', [userId]),
    transactions,
    budgets: all(
      `SELECT b.year, b.month, b.amount, CASE WHEN b.category_id = 0 THEN NULL ELSE c.name END AS category
       FROM budgets b LEFT JOIN categories c ON c.id = b.category_id WHERE b.user_id = ?`,
      [userId]
    ),
    recurring: all(
      `SELECT r.name, r.type, r.amount, r.frequency, r.next_run, r.auto_post, r.enabled,
              a.name AS account, c.name AS category
       FROM recurring_bills r JOIN accounts a ON a.id = r.account_id
       JOIN categories c ON c.id = r.category_id WHERE r.user_id = ?`,
      [userId]
    )
  };
}

router.get('/export', wrap((req, res) => {
  const data = snapshot(req.user.id, req.query);

  if (req.query.format === 'csv') {
    const rows = data.transactions.map((t) => [
      t.occurred_at, t.type === 'income' ? '收入' : '支出', t.category, t.account, t.amount, t.note
    ]);
    const csv = toCSV(['日期', '类型', '分类', '账户', '金额', '备注'], rows);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="ledger-${Date.now()}.csv"`);
    return res.send(csv);
  }

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="ledger-${Date.now()}.json"`);
  res.send(JSON.stringify(data, null, 2));
}));

router.get('/backup', wrap((req, res) => {
  res.json({ snapshot: snapshot(req.user.id, {}), createdAt: new Date().toISOString() });
}));

function ensureCategory(userId, name, type, cache) {
  const key = `${type}:${name}`;
  if (cache.categories.has(key)) return cache.categories.get(key);
  let row = get('SELECT * FROM categories WHERE user_id = ? AND name = ? AND type = ?', [userId, name, type]);
  if (!row) {
    const icons = { 餐饮: '🍜', 交通: '🚇', 购物: '🛍️', 居住: '🏠', 娱乐: '🎮', 工资: '💰', 其他: '🧾' };
    const sort = get('SELECT COALESCE(MAX(sort),0)+1 AS s FROM categories WHERE user_id = ? AND type = ?', [userId, type]).s;
    const { id } = run(
      'INSERT INTO categories (user_id, name, type, icon, color, sort) VALUES (?,?,?,?,?,?)',
      [userId, name, type, icons[name] || '🏷️', type === 'income' ? '#10b981' : '#64748b', sort]
    );
    row = get('SELECT * FROM categories WHERE id = ?', [id]);
  }
  cache.categories.set(key, row);
  return row;
}

function ensureAccount(userId, name, cache) {
  if (cache.accounts.has(name)) return cache.accounts.get(name);
  let row = get('SELECT * FROM accounts WHERE user_id = ? AND name = ?', [userId, name]);
  if (!row) {
    const sort = get('SELECT COALESCE(MAX(sort),0)+1 AS s FROM accounts WHERE user_id = ?', [userId]).s;
    const { id } = run(
      "INSERT INTO accounts (user_id, name, type, balance, icon, color, sort) VALUES (?,?,?,?,?,?,?)",
      [userId, name, 'debit', 0, '💳', '#4f7cff', sort]
    );
    row = get('SELECT * FROM accounts WHERE id = ?', [id]);
  }
  cache.accounts.set(name, row);
  return row;
}

function insertTx(userId, { date, type, category, account, amount, note }) {
  const cache = insertTx.cache;
  const cat = ensureCategory(userId, category || '其他', type, cache);
  const acc = ensureAccount(userId, account || '默认账户', cache);
  const value = toAmount(amount);
  const id = run(
    `INSERT INTO transactions (user_id, account_id, category_id, type, amount, note, occurred_at)
     VALUES (?,?,?,?,?,?,?)`,
    [userId, acc.id, cat.id, type, value, String(note || '').slice(0, 200), date]
  );
  applyBalance(acc.id, type === 'income' ? value : -value);
  return id;
}

/** 兼容 2024/1/5、2024-01-05、2024.1.5 等写法 */
function normalizeDate(value) {
  const match = String(value || '').trim().match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (!match) return '';
  const date = `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}`;
  return isValidDate(date) ? date : '';
}

router.post('/import', wrap((req, res) => {
  const { format = 'json', data } = req.body || {};
  if (!data) fail(400, '缺少导入内容');

  let payload;
  try {
    payload = format === 'csv' ? null : (typeof data === 'string' ? JSON.parse(data) : data);
  } catch {
    fail(400, 'JSON 解析失败，请检查文件格式');
  }

  const result = { transactions: 0, accounts: 0, categories: 0, budgets: 0, recurring: 0, skipped: 0 };
  insertTx.cache = {
    categories: new Map(all('SELECT * FROM categories WHERE user_id = ?', [req.user.id])
      .map((c) => [`${c.type}:${c.name}`, c])),
    accounts: new Map(all('SELECT * FROM accounts WHERE user_id = ?', [req.user.id]).map((a) => [a.name, a]))
  };

  if (format === 'csv') {
    const rows = parseCSV(String(data));
    if (rows.length < 2) fail(400, 'CSV 内容为空');
    const header = rows[0].map((h) => String(h).trim());
    const idx = (names) => header.findIndex((h) => names.includes(h));
    const iDate = idx(['日期', 'date', 'occurredAt']);
    const iType = idx(['类型', 'type']);
    const iCat = idx(['分类', 'category']);
    const iAcc = idx(['账户', 'account']);
    const iAmount = idx(['金额', 'amount']);
    const iNote = idx(['备注', 'note']);
    if (iDate < 0 || iType < 0 || iAmount < 0) fail(400, 'CSV 缺少日期 / 类型 / 金额列');
    tx(() => {
      for (const row of rows.slice(1)) {
        const typeRaw = String(row[iType] || '').trim();
        const type = /收入|income/i.test(typeRaw) ? 'income' : 'expense';
        const date = normalizeDate(row[iDate]);
        if (!date) { result.skipped += 1; continue; }
        try {
          insertTx(req.user.id, {
            date, type,
            category: iCat >= 0 ? String(row[iCat] || '').trim() : '其他',
            account: iAcc >= 0 ? String(row[iAcc] || '').trim() : '默认账户',
            amount: String(row[iAmount] || '').replace(/[^\d.-]/g, ''),
            note: iNote >= 0 ? row[iNote] : ''
          });
          result.transactions += 1;
        } catch { result.skipped += 1; }
      }
    });
  } else {
    if (!Array.isArray(payload?.transactions)) fail(400, 'JSON 中缺少 transactions 数组');
    tx(() => {
      for (const t of payload.transactions) {
        const type = t.type === 'income' ? 'income' : 'expense';
        const date = normalizeDate(t.date || t.occurred_at || t.occurredAt);
        if (!date) { result.skipped += 1; continue; }
        try {
          insertTx(req.user.id, {
            date, type,
            category: t.category || '其他',
            account: t.account || '默认账户',
            amount: t.amount,
            note: t.note || ''
          });
          result.transactions += 1;
        } catch { result.skipped += 1; }
      }

      // 预算（按 年 + 月 + 分类名 合并，重复则覆盖金额）
      for (const b of payload.budgets || []) {
        const year = toInt(b.year);
        const month = toInt(b.month);
        const amount = Number(b.amount);
        if (!year || !month || !(amount > 0)) continue;
        let categoryId = 0;
        if (b.category) {
          const cat = get(
            "SELECT id FROM categories WHERE user_id = ? AND name = ? AND type = 'expense'",
            [req.user.id, b.category]
          );
          if (!cat) continue;
          categoryId = cat.id;
        }
        run(
          `INSERT INTO budgets (user_id, category_id, year, month, amount) VALUES (?,?,?,?,?)
           ON CONFLICT (user_id, category_id, year, month) DO UPDATE SET amount = excluded.amount`,
          [req.user.id, categoryId, year, month, Math.round(amount * 100) / 100]
        );
        result.budgets += 1;
      }

      // 定期账单（同名同日期视为已存在，避免重复导入）
      for (const r of payload.recurring || []) {
        const nextRun = normalizeDate(r.next_run || r.nextRun);
        const amount = Number(r.amount);
        if (!nextRun || !(amount > 0)) continue;
        const account = ensureAccount(req.user.id, r.account || '默认账户', insertTx.cache);
        const type = r.type === 'income' ? 'income' : 'expense';
        const category = ensureCategory(req.user.id, r.category || '其他', type, insertTx.cache);
        if (get('SELECT id FROM recurring_bills WHERE user_id = ? AND name = ? AND next_run = ?',
          [req.user.id, r.name || '定期账单', nextRun])) continue;
        run(
          `INSERT INTO recurring_bills (user_id, account_id, category_id, name, type, amount, frequency, next_run, auto_post, enabled)
           VALUES (?,?,?,?,?,?,?,?,?,?)`,
          [req.user.id, account.id, category.id, String(r.name || '定期账单').slice(0, 30), type, amount,
            ['weekly', 'monthly', 'yearly'].includes(r.frequency) ? r.frequency : 'monthly',
            nextRun, r.auto_post === 0 ? 0 : 1, r.enabled === 0 ? 0 : 1]
        );
        result.recurring += 1;
      }
    });
    result.accounts = insertTx.cache.accounts.size;
    result.categories = insertTx.cache.categories.size;
  }

  result.accountsCreated = result.accounts;
  res.json({ ok: true, result });
}));

router.post('/wipe', wrap((req, res) => {
  if (req.body?.confirm !== 'DELETE') fail(400, '请输入 DELETE 以确认清空');
  tx(() => {
    run('DELETE FROM transactions WHERE user_id = ?', [req.user.id]);
    run('DELETE FROM budgets WHERE user_id = ?', [req.user.id]);
    run('DELETE FROM recurring_bills WHERE user_id = ?', [req.user.id]);
    run('UPDATE accounts SET balance = 0 WHERE user_id = ?', [req.user.id]);
  });
  res.json({ ok: true });
}));

module.exports = router;