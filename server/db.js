'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const ROOT = path.join(__dirname, '..');
const DB_FILE = path.resolve(ROOT, process.env.DB_FILE || 'data/ledger.db');

fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });

const db = new DatabaseSync(DB_FILE);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');
db.exec(fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8'));

/* ------------------------------ 查询封装 ------------------------------ */
const all = (sql, params = []) => db.prepare(sql).all(...params);
const get = (sql, params = []) => db.prepare(sql).get(...params);
const run = (sql, params = []) => {
  const r = db.prepare(sql).run(...params);
  return { changes: Number(r.changes), id: Number(r.lastInsertRowid) };
};

function tx(fn) {
  db.exec('BEGIN');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

/* ------------------------------ 日期工具 ------------------------------ */
const pad = (n) => String(n).padStart(2, '0');
const fmtDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayStr = () => fmtDate(new Date());

function addMonthsClamped(dateStr, months) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const base = new Date(y, m - 1 + months, 1);
  const lastDay = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
  return `${base.getFullYear()}-${pad(base.getMonth() + 1)}-${pad(Math.min(d, lastDay))}`;
}

function advance(dateStr, frequency) {
  if (frequency === 'weekly') {
    const [y, m, d] = dateStr.split('-').map(Number);
    return fmtDate(new Date(y, m - 1, d + 7));
  }
  if (frequency === 'yearly') return addMonthsClamped(dateStr, 12);
  return addMonthsClamped(dateStr, 1);
}

/* ------------------------------ 账户余额 ------------------------------ */
function applyBalance(accountId, delta) {
  run('UPDATE accounts SET balance = ROUND(balance + ?, 2) WHERE id = ?', [delta, accountId]);
}

/* ------------------------------ 定时账单 ------------------------------ */
/**
 * 扫描到期定期账单并自动入账（服务端“定时任务”模拟）。
 * 每条账单可跨多期补记，最多补 24 期，避免异常数据死循环。
 */
function processRecurring(userId = null) {
  const today = todayStr();
  const rows = userId
    ? all('SELECT * FROM recurring_bills WHERE user_id = ? AND enabled = 1 AND auto_post = 1', [userId])
    : all('SELECT * FROM recurring_bills WHERE enabled = 1 AND auto_post = 1');

  const posted = [];
  for (const bill of rows) {
    let cursor = bill.next_run;
    let guard = 0;
    const batch = [];
    // 单条账单的「入账 + 余额 + 推进日期」放在同一事务中，避免中断造成重复入账
    tx(() => {
      while (cursor <= today && guard < 24) {
        const category = get('SELECT id, type FROM categories WHERE id = ?', [bill.category_id]);
        if (!category) break;
        const amount = Number(bill.amount);
        run(
          `INSERT INTO transactions (user_id, account_id, category_id, type, amount, note, occurred_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [bill.user_id, bill.account_id, bill.category_id, bill.type, amount, `${bill.name}（定期账单自动入账）`, cursor]
        );
        applyBalance(bill.account_id, bill.type === 'income' ? amount : -amount);
        batch.push({ name: bill.name, date: cursor, amount });
        cursor = advance(cursor, bill.frequency);
        guard += 1;
      }
      if (guard > 0) {
        run(
          'UPDATE recurring_bills SET next_run = ?, last_run = ? WHERE id = ?',
          [cursor, todayStr(), bill.id]
        );
      }
    });
    posted.push(...batch);
  }
  return posted;
}

/* ------------------------------ 演示数据 ------------------------------ */
const mulberry32 = (seed) => () => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const DEFAULT_EXPENSE = [
  ['餐饮', '🍜', '#f97316'], ['交通', '🚇', '#3b82f6'], ['购物', '🛍️', '#ec4899'],
  ['居住', '🏠', '#8b5cf6'], ['娱乐', '🎮', '#06b6d4'], ['医疗', '💊', '#ef4444'],
  ['学习', '📚', '#14b8a6'], ['通讯', '📱', '#6366f1'], ['人情', '🎁', '#f59e0b'],
  ['其他', '🧾', '#94a3b8']
];
const DEFAULT_INCOME = [
  ['工资', '💰', '#10b981'], ['奖金', '🏆', '#22c55e'], ['理财', '📈', '#0ea5e9'],
  ['兼职', '💼', '#84cc16'], ['红包', '🧧', '#f43f5e'], ['其他收入', '🪙', '#64748b']
];

const NOTES = {
  餐饮: ['楼下牛肉面', '公司食堂', '瑞幸咖啡', '和朋友吃火锅', '早餐豆浆油条', '外卖麻辣烫', '便利店饭团'],
  交通: ['地铁通勤', '公交卡充值', '打车回家', '共享单车月卡', '高铁票'],
  购物: ['超市采购', '换季衣服', '洗衣液和纸巾', '耳机', '日用品补货'],
  居住: ['房租', '水电费', '物业费', '宽带续费'],
  娱乐: ['电影票', '游戏点卡', '周末露营', '演出门票', '视频会员'],
  医疗: ['感冒药', '体检', '口腔检查'],
  学习: ['技术书', '网课', '考试报名费'],
  通讯: ['手机话费', '流量包'],
  人情: ['同事生日礼物', '同学婚礼红包', '给爸妈买礼物'],
  其他: ['杂项支出', '快递费']
};

function createDefaults(userId) {
  const accounts = [
    ['现金', 'cash', 860, '👛', '#f59e0b'],
    ['招商银行', 'debit', 12680.5, '💳', '#3b82f6'],
    ['支付宝', 'ewallet', 3260.8, '📱', '#06b6d4'],
    ['微信钱包', 'ewallet', 1580.2, '💬', '#22c55e']
  ];
  accounts.forEach((a, i) => {
    run('INSERT INTO accounts (user_id, name, type, balance, icon, color, sort) VALUES (?,?,?,?,?,?,?)',
      [userId, a[0], a[1], a[2], a[3], a[4], i]);
  });
  DEFAULT_EXPENSE.forEach((c, i) => {
    run('INSERT INTO categories (user_id, name, type, icon, color, sort) VALUES (?,?,?,?,?,?)',
      [userId, c[0], 'expense', c[1], c[2], i]);
  });
  DEFAULT_INCOME.forEach((c, i) => {
    run('INSERT INTO categories (user_id, name, type, icon, color, sort) VALUES (?,?,?,?,?,?)',
      [userId, c[0], 'income', c[1], c[2], i]);
  });
}

function seedDemo() {
  const existing = get("SELECT id FROM users WHERE username = 'demo'");
  if (existing) return existing.id;

  // 演示数据固定到同一天，保证每次重置后的流水、预算和截图一致
  const demoEndDate = process.env.DEMO_END_DATE || '2026-11-25';
  const demoEnd = new Date(`${demoEndDate}T12:00:00`);

  const { hashPassword } = require('./auth');
  const { salt, hash } = hashPassword('123456');
  const { id: userId } = run(
    'INSERT INTO users (username, email, password_hash, salt, currency) VALUES (?,?,?,?,?)',
    ['demo', 'demo@example.com', hash, salt, 'CNY']
  );
  createDefaults(userId);

  const accounts = all('SELECT * FROM accounts WHERE user_id = ?', [userId]);
  const expenseCats = all("SELECT * FROM categories WHERE user_id = ? AND type = 'expense'", [userId]);
  const incomeCats = all("SELECT * FROM categories WHERE user_id = ? AND type = 'income'", [userId]);
  const byName = (name) => expenseCats.find((c) => c.name === name) || expenseCats[expenseCats.length - 1];

  const rnd = mulberry32(20241105);
  const today = demoEnd;
  const insertTx = (accountId, categoryId, type, amount, note, dateStr) => {
    run(
      `INSERT INTO transactions (user_id, account_id, category_id, type, amount, note, occurred_at)
       VALUES (?,?,?,?,?,?,?)`,
      [userId, accountId, categoryId, type, Math.round(amount * 100) / 100, note, dateStr]
    );
  };

  // 近 150 天的消费流水
  for (let dayOffset = 150; dayOffset >= 0; dayOffset--) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - dayOffset);
    const dateStr = fmtDate(d);
    const count = rnd() < 0.16 ? 0 : 1 + Math.floor(rnd() * 3);
    for (let i = 0; i < count; i++) {
      const cat = expenseCats[Math.floor(rnd() * expenseCats.length)];
      let amount;
      switch (cat.name) {
        case '居住': amount = 60 + rnd() * 240; break;
        case '购物': amount = 25 + rnd() * 380; break;
        case '餐饮': amount = 8 + rnd() * 90; break;
        case '交通': amount = 3 + rnd() * 40; break;
        case '娱乐': amount = 20 + rnd() * 160; break;
        default: amount = 10 + rnd() * 120;
      }
      const account = accounts[Math.floor(rnd() * accounts.length)];
      const pool = NOTES[cat.name] || ['日常支出'];
      insertTx(account.id, cat.id, 'expense', amount, pool[Math.floor(rnd() * pool.length)], dateStr);
    }
    if (d.getDate() === 1) {
      insertTx(accounts[1].id, byName('居住').id, 'expense', 2800, '房租', dateStr);
    }
    if (d.getDate() === 10) {
      insertTx(accounts[1].id, incomeCats.find((c) => c.name === '工资').id, 'income', 12500, '月度工资', dateStr);
    }
    if (d.getDate() === 18 && rnd() < 0.4) {
      insertTx(accounts[2].id, incomeCats.find((c) => c.name === '理财').id, 'income', 80 + rnd() * 420, '基金收益', dateStr);
    }
  }

  // 本月预算
  const now = demoEnd;
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const budgetRows = [[0, 6000], [byName('餐饮').id, 1800], [byName('交通').id, 500],
    [byName('购物').id, 1200], [byName('娱乐').id, 600]];
  for (const [cid, amount] of budgetRows) {
    run('INSERT INTO budgets (user_id, category_id, year, month, amount) VALUES (?,?,?,?,?)',
      [userId, cid, year, month, amount]);
  }

  // 定期账单
  const firstNext = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const salaryNext = new Date(now.getFullYear(), now.getMonth() + 1, 10);
  run(
    `INSERT INTO recurring_bills (user_id, account_id, category_id, name, type, amount, frequency, next_run, auto_post, enabled)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
    [userId, accounts[1].id, byName('居住').id, '房租', 'expense', 2800, 'monthly', fmtDate(firstNext), 1, 1]
  );
  run(
    `INSERT INTO recurring_bills (user_id, account_id, category_id, name, type, amount, frequency, next_run, auto_post, enabled)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
    [userId, accounts[1].id, incomeCats.find((c) => c.name === '工资').id, '工资到账', 'income', 12500, 'monthly', fmtDate(salaryNext), 1, 1]
  );
  run(
    `INSERT INTO recurring_bills (user_id, account_id, category_id, name, type, amount, frequency, next_run, auto_post, enabled)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
    [userId, accounts[2].id, byName('娱乐').id, '视频会员', 'expense', 25, 'monthly', todayStr(), 1, 1]
  );
  run(
    `INSERT INTO recurring_bills (user_id, account_id, category_id, name, type, amount, frequency, next_run, auto_post, enabled)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
    [userId, accounts[0].id, byName('通讯').id, '手机话费', 'expense', 50, 'monthly', todayStr(), 1, 1]
  );

  processRecurring(userId);
  return userId;
}

module.exports = {
  db, all, get, run, tx, DB_FILE,
  fmtDate, todayStr, addMonthsClamped, advance,
  applyBalance, processRecurring, seedDemo, createDefaults,
  DEFAULT_EXPENSE, DEFAULT_INCOME
};