'use strict';

const express = require('express');
const { all, get } = require('../db');
const { wrap, toInt, monthRange, pad } = require('../util');

const router = express.Router();

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

router.get('/summary', wrap((req, res) => {
  const now = new Date();
  const year = toInt(req.query.year, now.getFullYear());
  const month = toInt(req.query.month, now.getMonth() + 1);
  const { start, end, days } = monthRange(year, month);

  const totals = get(
    `SELECT COUNT(*) AS count,
            COALESCE(SUM(CASE WHEN type='income' THEN amount END),0) AS income,
            COALESCE(SUM(CASE WHEN type='expense' THEN amount END),0) AS expense
     FROM transactions WHERE user_id = ? AND occurred_at BETWEEN ? AND ?`,
    [req.user.id, start, end]
  );

  const prevDate = new Date(year, month - 2, 1);
  const prev = monthRange(prevDate.getFullYear(), prevDate.getMonth() + 1);
  const prevTotals = get(
    `SELECT COALESCE(SUM(CASE WHEN type='income' THEN amount END),0) AS income,
            COALESCE(SUM(CASE WHEN type='expense' THEN amount END),0) AS expense
     FROM transactions WHERE user_id = ? AND occurred_at BETWEEN ? AND ?`,
    [req.user.id, prev.start, prev.end]
  );

  const dayRows = all(
    `SELECT occurred_at AS date,
            COALESCE(SUM(CASE WHEN type='income' THEN amount END),0) AS income,
            COALESCE(SUM(CASE WHEN type='expense' THEN amount END),0) AS expense,
            COUNT(*) AS count
     FROM transactions WHERE user_id = ? AND occurred_at BETWEEN ? AND ?
     GROUP BY occurred_at`,
    [req.user.id, start, end]
  );
  const dayMap = new Map(dayRows.map((d) => [d.date, d]));
  const daily = Array.from({ length: days }, (_, i) => {
    const date = `${year}-${pad(month)}-${pad(i + 1)}`;
    const row = dayMap.get(date);
    return { date, day: i + 1, income: r2(row?.income), expense: r2(row?.expense), count: row?.count || 0 };
  });

  const byCategory = (type) => {
    const rows = all(
      `SELECT c.id, c.name, c.icon, c.color, ROUND(SUM(t.amount),2) AS total, COUNT(*) AS count
       FROM transactions t JOIN categories c ON c.id = t.category_id
       WHERE t.user_id = ? AND t.type = ? AND t.occurred_at BETWEEN ? AND ?
       GROUP BY c.id ORDER BY total DESC`,
      [req.user.id, type, start, end]
    );
    const sum = rows.reduce((s, r) => s + Number(r.total), 0) || 1;
    return rows.map((r) => ({ ...r, percent: Math.round((r.total / sum) * 1000) / 10 }));
  };

  const accounts = all(
    `SELECT id, name, type, icon, color, balance FROM accounts
     WHERE user_id = ? AND archived = 0 ORDER BY sort, id`,
    [req.user.id]
  );
  const positive = accounts.reduce((s, a) => s + Math.max(0, Number(a.balance)), 0) || 1;
  const accountStats = accounts.map((a) => ({ ...a, share: Math.round((Math.max(0, a.balance) / positive) * 1000) / 10 }));

  const recent = all(
    `SELECT t.*, c.name AS category_name, c.icon AS category_icon, c.color AS category_color,
            a.name AS account_name, a.icon AS account_icon
     FROM transactions t JOIN categories c ON c.id = t.category_id JOIN accounts a ON a.id = t.account_id
     WHERE t.user_id = ? ORDER BY t.occurred_at DESC, t.id DESC LIMIT 6`,
    [req.user.id]
  );

  const trendMap = new Map(all(
    `SELECT substr(occurred_at,1,7) AS ym,
            COALESCE(SUM(CASE WHEN type='income' THEN amount END),0) AS income,
            COALESCE(SUM(CASE WHEN type='expense' THEN amount END),0) AS expense
     FROM transactions WHERE user_id = ? GROUP BY ym`,
    [req.user.id]
  ).map((r) => [r.ym, r]));
  const trend = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(year, month - 1 - i, 1);
    const ym = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
    const row = trendMap.get(ym);
    trend.push({
      month: ym,
      label: `${d.getMonth() + 1}月`,
      income: r2(row?.income),
      expense: r2(row?.expense)
    });
  }

  const weekday = Array.from({ length: 7 }, (_, i) => ({ weekday: i, expense: 0, count: 0 }));
  for (const d of dayRows) {
    const wd = new Date(`${d.date}T00:00:00`).getDay();
    weekday[wd].expense = r2(weekday[wd].expense + Number(d.expense));
    weekday[wd].count += d.count;
  }

  const topNotes = all(
    `SELECT note, ROUND(SUM(amount),2) AS total, COUNT(*) AS count FROM transactions
     WHERE user_id = ? AND type='expense' AND occurred_at BETWEEN ? AND ? AND note <> ''
     GROUP BY note ORDER BY total DESC LIMIT 5`,
    [req.user.id, start, end]
  );

  const budget = get(
    'SELECT amount FROM budgets WHERE user_id = ? AND category_id = 0 AND year = ? AND month = ?',
    [req.user.id, year, month]
  );

  const expense = r2(totals.expense);
  const income = r2(totals.income);
  res.json({
    period: { year, month, start, end, days },
    totals: {
      income, expense, net: r2(income - expense), count: totals.count,
      avgDaily: r2(expense / days),
      savingsRate: income > 0 ? Math.round(((income - expense) / income) * 1000) / 10 : 0
    },
    previous: { income: r2(prevTotals.income), expense: r2(prevTotals.expense) },
    delta: {
      income: prevTotals.income ? Math.round(((income - prevTotals.income) / prevTotals.income) * 1000) / 10 : null,
      expense: prevTotals.expense ? Math.round(((expense - prevTotals.expense) / prevTotals.expense) * 1000) / 10 : null
    },
    daily,
    expenseByCategory: byCategory('expense'),
    incomeByCategory: byCategory('income'),
    accounts: accountStats,
    accountTotal: r2(positive),
    recent,
    trend,
    weekday,
    topNotes,
    budget: budget
      ? { amount: r2(budget.amount), spent: expense, ratio: Math.round((expense / budget.amount) * 1000) / 10 }
      : null
  });
}));

router.get('/calendar', wrap((req, res) => {
  const now = new Date();
  const year = toInt(req.query.year, now.getFullYear());
  const month = toInt(req.query.month, now.getMonth() + 1);
  const { start, end } = monthRange(year, month);
  const rows = all(
    `SELECT occurred_at AS date,
            COALESCE(SUM(CASE WHEN type='income' THEN amount END),0) AS income,
            COALESCE(SUM(CASE WHEN type='expense' THEN amount END),0) AS expense,
            COUNT(*) AS count
     FROM transactions WHERE user_id = ? AND occurred_at BETWEEN ? AND ?
     GROUP BY occurred_at`,
    [req.user.id, start, end]
  );
  res.json({ year, month, days: rows, firstWeekday: new Date(year, month - 1, 1).getDay() });
}));

module.exports = router;