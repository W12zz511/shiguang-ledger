-- ============================================================
--  拾光账本 · 数据库结构（SQLite 3）
--  7 张表：users / accounts / categories / transactions
--          budgets / recurring_bills / backups
--  说明：全部使用外键约束 + 级联删除，transactions 为核心关联表。
-- ============================================================

PRAGMA foreign_keys = ON;

-- 1. 用户 ------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT    NOT NULL UNIQUE,
  email         TEXT    NOT NULL DEFAULT '',
  password_hash TEXT    NOT NULL,
  salt          TEXT    NOT NULL,
  currency      TEXT    NOT NULL DEFAULT 'CNY',
  theme         TEXT    NOT NULL DEFAULT 'light',
  created_at    TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

-- 2. 账户（现金 / 银行卡 / 信用卡 / 电子钱包）------------------
CREATE TABLE IF NOT EXISTS accounts (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL,
  name       TEXT    NOT NULL,
  type       TEXT    NOT NULL DEFAULT 'debit'
             CHECK (type IN ('cash', 'debit', 'credit', 'ewallet')),
  balance    REAL    NOT NULL DEFAULT 0,
  icon       TEXT    NOT NULL DEFAULT '💳',
  color      TEXT    NOT NULL DEFAULT '#4f7cff',
  sort       INTEGER NOT NULL DEFAULT 0,
  archived   INTEGER NOT NULL DEFAULT 0,
  created_at TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
  FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

-- 3. 收支分类（图标 + 颜色 + 排序）-----------------------------
CREATE TABLE IF NOT EXISTS categories (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL,
  name       TEXT    NOT NULL,
  type       TEXT    NOT NULL CHECK (type IN ('income', 'expense')),
  icon       TEXT    NOT NULL DEFAULT '🏷️',
  color      TEXT    NOT NULL DEFAULT '#64748b',
  sort       INTEGER NOT NULL DEFAULT 0,
  created_at TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
  FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  UNIQUE (user_id, name, type)
);

-- 4. 交易流水（核心表，关联账户与分类）------------------------
CREATE TABLE IF NOT EXISTS transactions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL,
  account_id  INTEGER NOT NULL,
  category_id INTEGER NOT NULL,
  type        TEXT    NOT NULL CHECK (type IN ('income', 'expense')),
  amount      REAL    NOT NULL CHECK (amount > 0),
  note        TEXT    NOT NULL DEFAULT '',
  occurred_at TEXT    NOT NULL,                       -- YYYY-MM-DD
  created_at  TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
  updated_at  TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
  FOREIGN KEY (user_id)     REFERENCES users (id)      ON DELETE CASCADE,
  FOREIGN KEY (account_id)  REFERENCES accounts (id)   ON DELETE CASCADE,
  FOREIGN KEY (category_id) REFERENCES categories (id) ON DELETE CASCADE
);

-- 5. 预算（category_id = 0 代表当月总预算）--------------------
CREATE TABLE IF NOT EXISTS budgets (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL,
  category_id INTEGER NOT NULL DEFAULT 0,
  year        INTEGER NOT NULL,
  month       INTEGER NOT NULL CHECK (month BETWEEN 1 AND 12),
  amount      REAL    NOT NULL CHECK (amount > 0),
  created_at  TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
  FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  UNIQUE (user_id, category_id, year, month)
);

-- 6. 定期账单（服务端定时任务模拟自动入账）--------------------
CREATE TABLE IF NOT EXISTS recurring_bills (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL,
  account_id  INTEGER NOT NULL,
  category_id INTEGER NOT NULL,
  name        TEXT    NOT NULL,
  type        TEXT    NOT NULL CHECK (type IN ('income', 'expense')),
  amount      REAL    NOT NULL CHECK (amount > 0),
  frequency   TEXT    NOT NULL DEFAULT 'monthly'
              CHECK (frequency IN ('weekly', 'monthly', 'yearly')),
  next_run    TEXT    NOT NULL,                       -- YYYY-MM-DD
  last_run    TEXT,
  auto_post   INTEGER NOT NULL DEFAULT 1,
  enabled     INTEGER NOT NULL DEFAULT 1,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
  FOREIGN KEY (user_id)     REFERENCES users (id)      ON DELETE CASCADE,
  FOREIGN KEY (account_id)  REFERENCES accounts (id)   ON DELETE CASCADE,
  FOREIGN KEY (category_id) REFERENCES categories (id) ON DELETE CASCADE
);

-- 7. 云端快照（localStorage 备份的同步副本，可选）-------------
CREATE TABLE IF NOT EXISTS backups (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL,
  label      TEXT    NOT NULL DEFAULT '',
  payload    TEXT    NOT NULL,
  created_at TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
  FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

-- 索引 -------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_tx_user_date ON transactions (user_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_tx_category  ON transactions (user_id, category_id);
CREATE INDEX IF NOT EXISTS idx_tx_account   ON transactions (user_id, account_id);
CREATE INDEX IF NOT EXISTS idx_budget_month ON budgets (user_id, year, month);
CREATE INDEX IF NOT EXISTS idx_recur_due    ON recurring_bills (enabled, next_run);
CREATE INDEX IF NOT EXISTS idx_backup_user  ON backups (user_id, created_at DESC);

-- 视图：账户资产总览（演示视图 + 关联查询）-------------------
CREATE VIEW IF NOT EXISTS v_account_overview AS
SELECT a.id,
       a.user_id,
       a.name,
       a.type,
       a.icon,
       a.color,
       a.balance,
       COUNT(t.id)              AS tx_count,
       COALESCE(SUM(CASE WHEN t.type = 'expense' THEN t.amount END), 0) AS total_expense,
       COALESCE(SUM(CASE WHEN t.type = 'income'  THEN t.amount END), 0) AS total_income
FROM accounts a
LEFT JOIN transactions t ON t.account_id = a.id
GROUP BY a.id;