'use strict';

const fs = require('node:fs');
const path = require('node:path');

/** 极简 .env 解析（避免额外依赖），已存在的环境变量优先。 */
function loadEnv() {
  const file = path.join(__dirname, '..', '.env');
  if (fs.existsSync(file)) {
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (!m || line.trim().startsWith('#')) continue;
      const value = m[2].replace(/^(['"])(.*)\1$/, '$2');
      if (process.env[m[1]] === undefined) process.env[m[1]] = value;
    }
  }
}

loadEnv();

module.exports = {
  PORT: Number(process.env.PORT) || 3000,
  SECRET: process.env.AUTH_SECRET || 'shiguang-ledger-dev-secret-2024',
  RATE_API: process.env.RATE_API || 'https://open.er-api.com/v6/latest/CNY',
  DB_FILE: process.env.DB_FILE || 'data/ledger.db'
};