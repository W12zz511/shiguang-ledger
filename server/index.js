'use strict';

const path = require('node:path');
const express = require('express');
const { PORT } = require('./config');
const { seedDemo, processRecurring, DB_FILE } = require('./db');
const { requireAuth } = require('./auth');

const app = express();
app.disable('x-powered-by');

app.use(express.json({ limit: '8mb' }));
app.use((req, res, next) => {
  // 允许课程演示 / 前后端分离调试时跨域访问（可用 CORS_ORIGIN 收紧）
  res.setHeader('Access-Control-Allow-Origin', process.env.CORS_ORIGIN || '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});

// ---------------------------- API 路由 ----------------------------
app.get('/api/health', (req, res) => res.json({ ok: true, uptime: process.uptime(), now: new Date().toISOString() }));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/accounts', requireAuth, require('./routes/accounts'));
app.use('/api/categories', requireAuth, require('./routes/categories'));
app.use('/api/transactions', requireAuth, require('./routes/transactions'));
app.use('/api/budgets', requireAuth, require('./routes/budgets'));
app.use('/api/recurring', requireAuth, require('./routes/recurring'));
app.use('/api/stats', requireAuth, require('./routes/stats'));
app.use('/api/data', requireAuth, require('./routes/data'));
app.use('/api/rates', require('./routes/rates'));

app.use('/api', (req, res) => res.status(404).json({ error: '接口不存在' }));

// ---------------------------- 静态资源 ----------------------------
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
app.use(express.static(PUBLIC_DIR, { extensions: ['html'], maxAge: '1h' }));
app.get('/', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'index.html')));

// ---------------------------- 错误处理 ----------------------------
app.use((err, req, res, next) => {
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: '请求体不是合法 JSON' });
  if (err?.type === 'entity.too.large') return res.status(413).json({ error: '上传内容过大（上限 8MB）' });
  if (err?.code === 'SQLITE_CONSTRAINT_UNIQUE') return res.status(409).json({ error: '数据重复，请检查名称' });
  if (err?.code === 'SQLITE_CONSTRAINT_FOREIGNKEY') return res.status(409).json({ error: '存在关联数据，无法完成操作' });
  const status = err.status || 500;
  if (status >= 500) console.error('[server]', err);
  res.status(status).json({ error: err.message || '服务器内部错误' });
});

// ---------------------------- 启动 ----------------------------
function start() {
  const demoId = process.env.SEED_DEMO === 'false' ? null : seedDemo();
  console.log(`[db] SQLite: ${DB_FILE}`);
  if (demoId) console.log(`[seed] 演示账号 demo / 123456 (id=${demoId})`);
  else console.log('[seed] 已跳过演示账号（SEED_DEMO=false）');

  processRecurring();
  setInterval(() => {
    try {
      const posted = processRecurring();
      if (posted.length) console.log(`[recurring] 自动入账 ${posted.length} 笔`, posted);
    } catch (err) {
      console.error('[recurring] 处理失败', err.message);
    }
  }, 60 * 1000).unref();

  app.listen(PORT, () => {
    console.log(`\n  拾光账本 已启动  →  http://localhost:${PORT}\n`);
  });
}

if (require.main === module) start();

module.exports = app;