'use strict';

/**
 * 只读数据库查询工具
 *
 *   npm run db -- users
 *   npm run db -- counts
 *   npm run db -- tables
 *   npm run db -- schema
 *   npm run db -- tx
 *   npm run db -- sql "SELECT type, COUNT(*) AS n FROM transactions GROUP BY type"
 *   npm run db -- --file backup/ledger.db users
 *
 * 默认读取 .env 里的 DB_FILE（data/ledger.db），以只读方式打开，避免误改数据。
 */
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
require('../server/config');

const args = process.argv.slice(2);
let file = process.env.DB_FILE || 'data/ledger.db';
let asJson = false;

for (let i = 0; i < args.length; i++) {
  if (args[i] === '--file' && args[i + 1]) {
    file = args[i + 1];
    args.splice(i, 2);
    i -= 1;
  } else if (args[i] === '--json') {
    asJson = true;
    args.splice(i, 1);
    i -= 1;
  }
}

const target = path.resolve(__dirname, '..', file);
if (!fs.existsSync(target)) {
  console.error(`数据库不存在：${target}`);
  console.error('先运行 npm start 或 npm run seed 生成 data/ledger.db');
  process.exit(1);
}

const presets = {
  users: 'SELECT id, username, email, currency, theme, created_at FROM users ORDER BY id',
  counts: `
    SELECT 'users' AS table_name, COUNT(*) AS rows FROM users
    UNION ALL SELECT 'accounts', COUNT(*) FROM accounts
    UNION ALL SELECT 'categories', COUNT(*) FROM categories
    UNION ALL SELECT 'transactions', COUNT(*) FROM transactions
    UNION ALL SELECT 'budgets', COUNT(*) FROM budgets
    UNION ALL SELECT 'recurring_bills', COUNT(*) FROM recurring_bills
    UNION ALL SELECT 'backups', COUNT(*) FROM backups`,
  tables: "SELECT name, type FROM sqlite_master WHERE type IN ('table','view') ORDER BY type, name",
  schema: "SELECT name, sql FROM sqlite_master WHERE type IN ('table','index','view') AND sql IS NOT NULL ORDER BY type, name",
  tx: `SELECT t.id, t.occurred_at, t.type, t.amount, c.name AS category, a.name AS account, t.note
       FROM transactions t JOIN categories c ON c.id = t.category_id JOIN accounts a ON a.id = t.account_id
       ORDER BY t.occurred_at DESC, t.id DESC LIMIT 20`,
  budgets: `SELECT b.id, b.year, b.month,
              CASE WHEN b.category_id = 0 THEN '总预算' ELSE c.name END AS category,
              b.amount
            FROM budgets b LEFT JOIN categories c ON c.id = b.category_id
            ORDER BY b.year DESC, b.month DESC, b.category_id`
};

const command = args[0];
let sql = presets[command];
if (command === 'sql') sql = args.slice(1).join(' ');
else if (!sql && command) sql = args.join(' ');

if (!sql) {
  console.log(`用法：
  npm run db -- users                 用户列表
  npm run db -- counts                各表行数
  npm run db -- tables                表与视图
  npm run db -- schema                建表语句
  npm run db -- tx                    最近 20 笔流水
  npm run db -- budgets               预算
  npm run db -- sql "SELECT ..."      自定义只读 SQL
  npm run db -- --file xxx.db users   指定数据库文件
  npm run db -- --json users          输出 JSON

当前数据库：${target}`);
  process.exit(0);
}

if (!/^\s*(select|with|pragma|explain)\b/i.test(sql)) {
  console.error('为安全起见，本工具只允许 SELECT / WITH / PRAGMA / EXPLAIN 查询。');
  process.exit(1);
}

let db;
try {
  db = new DatabaseSync(target, { readOnly: true });
  const rows = db.prepare(sql).all().map((row) => ({ ...row }));
  if (asJson) {
    console.log(JSON.stringify(rows, null, 2));
  } else if (rows.length <= 30) {
    console.table(rows);
    console.log(`\n${rows.length} 行`);
  } else {
    console.log(JSON.stringify(rows, null, 2));
    console.log(`\n${rows.length} 行（超过 30 行，已输出 JSON）`);
  }
} catch (err) {
  console.error('查询失败：', err.message);
  process.exitCode = 1;
} finally {
  db?.close();
}