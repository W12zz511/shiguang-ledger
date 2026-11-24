'use strict';

/**
 * 后端接口冒烟测试：注册 → 记账 CRUD → 预算 → 定期账单 → 导入导出 → 删除分类 → 注销
 * 直接执行 npm test 会启动一个独立的测试服务（data/smoke.db），不会影响演示数据；
 * 也可先启动服务，再用 BASE_URL=http://127.0.0.1:3000 npm test 指定地址。
 */
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

let BASE = process.env.BASE_URL || '';
let serverProcess = null;

async function startServerIfNeeded() {
  if (BASE) return;
  const port = 3101;
  const dbFile = 'data/smoke.db';
  for (const suffix of ['', '-wal', '-shm']) {
    try { fs.rmSync(path.join(__dirname, '..', dbFile + suffix), { force: true }); } catch { /* ignore */ }
  }
  BASE = `http://127.0.0.1:${port}`;
  serverProcess = spawn(process.execPath, ['server/index.js'], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, PORT: String(port), DB_FILE: dbFile, AUTH_SECRET: 'smoke-test-secret' },
    stdio: 'ignore'
  });
  for (let i = 0; i < 80; i++) {
    try {
      const res = await fetch(`${BASE}/api/health`);
      if (res.ok) return;
    } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('测试服务器启动超时');
}

async function stopServer() {
  if (!serverProcess) return;
  serverProcess.kill();
  serverProcess = null;
  await new Promise((r) => setTimeout(r, 500));
  for (const suffix of ['', '-wal', '-shm']) {
    try { fs.rmSync(path.join(__dirname, '..', 'data', `smoke.db${suffix}`), { force: true }); } catch { /* ignore */ }
  }
}

let token = '';
let pass = 0;
let fail = 0;

const check = (name, ok, detail = '') => {
  if (ok) { pass += 1; console.log(`PASS  ${name}${detail ? `  ${detail}` : ''}`); }
  else { fail += 1; console.log(`FAIL  ${name}${detail ? `  ${detail}` : ''}`); }
};

async function call(path, { method = 'GET', body, raw = false } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${BASE}/api${path}`, {
    method, headers, body: body !== undefined ? JSON.stringify(body) : undefined
  });
  if (raw) return res;
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

(async () => {
  await startServerIfNeeded();
  const health = await call('/health');
  check('健康检查', health.status === 200 && health.data.ok);

  const unauth = await call('/transactions');
  check('未登录访问被拒绝', unauth.status === 401);

  const username = `test_${Date.now().toString().slice(-8)}`;
  const reg = await call('/auth/register', { method: 'POST', body: { username, password: '123456', email: `${username}@test.local` } });
  check('注册并初始化账本', reg.status === 201 && !!reg.data.token);
  token = reg.data.token;

  const accounts = await call('/accounts');
  const cash = accounts.data.items[0];
  check('默认账户创建', accounts.data.items.length === 4, `${accounts.data.items.length} 个`);
  const startBalance = cash.balance;

  const cats = await call('/categories');
  const expenseCat = cats.data.items.find((c) => c.type === 'expense');
  check('默认分类创建', cats.data.items.length === 16, `${cats.data.items.length} 个`);

  const today = new Date();
  const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const created = await call('/transactions', {
    method: 'POST',
    body: { accountId: cash.id, categoryId: expenseCat.id, type: 'expense', amount: 25.5, note: '接口测试', occurredAt: date }
  });
  check('新增账单', created.status === 201 && created.data.item.amount === 25.5);
  const txId = created.data.item.id;

  let afterAdd = await call('/accounts');
  check('支出后余额扣减', Math.abs(afterAdd.data.items[0].balance - (startBalance - 25.5)) < 0.001,
    `${startBalance} → ${afterAdd.data.items[0].balance}`);

  const patched = await call(`/transactions/${txId}`, { method: 'PATCH', body: { amount: 30, note: '接口测试-改' } });
  check('修改账单', patched.status === 200 && patched.data.item.amount === 30);
  afterAdd = await call('/accounts');
  check('修改后余额重算', Math.abs(afterAdd.data.items[0].balance - (startBalance - 30)) < 0.001);

  const filtered = await call(`/transactions?q=${encodeURIComponent('接口测试')}&type=expense`);
  check('关键词 + 类型筛选', filtered.data.summary.count === 1 && filtered.data.items[0].id === txId);

  const removed = await call(`/transactions/${txId}`, { method: 'DELETE' });
  check('删除账单', removed.status === 200);
  afterAdd = await call('/accounts');
  check('删除后余额回滚', Math.abs(afterAdd.data.items[0].balance - startBalance) < 0.001);

  const newCat = await call('/categories', { method: 'POST', body: { name: '接口测试分类', type: 'expense', icon: '🧪', color: '#0f766e' } });
  check('新增分类', newCat.status === 201);

  const year = today.getFullYear();
  const month = today.getMonth() + 1;
  const budget = await call('/budgets', { method: 'POST', body: { categoryId: newCat.data.item.id, amount: 500, year, month } });
  check('设置分类预算', budget.status === 201);
  const budgets = await call(`/budgets?year=${year}&month=${month}`);
  check('预算列表回显', budgets.data.items.some((b) => b.category_id === newCat.data.item.id && b.amount === 500));

  const recurring = await call('/recurring', {
    method: 'POST',
    body: {
      name: '接口测试订阅', amount: 10, type: 'expense', categoryId: newCat.data.item.id,
      accountId: cash.id, frequency: 'monthly', nextRun: date, autoPost: true
    }
  });
  check('创建定期账单', recurring.status === 201);
  const recList = await call('/recurring');
  const rec = recList.data.items.find((r) => r.name === '接口测试订阅');
  check('到期自动入账', !!rec && rec.next_run > date, `下次 ${rec?.next_run}`);
  check('入账倒计时字段', typeof rec.daysLeft === 'number', `${rec?.daysLeft} 天`);

  const csv = `日期,类型,分类,账户,金额,备注\r\n${date},支出,${newCat.data.item.name},${cash.name},12.5,CSV导入测试\r\n`;
  const imported = await call('/data/import', { method: 'POST', body: { format: 'csv', data: csv } });
  check('CSV 导入', imported.status === 200 && imported.data.result.transactions === 1);

  const exportJson = await call('/data/export?format=json', { raw: true });
  const jsonText = await exportJson.text();
  const snapshot = JSON.parse(jsonText);
  check('JSON 导出', exportJson.status === 200 && Array.isArray(snapshot.transactions) && snapshot.transactions.length >= 2);

  const exportCsv = await call('/data/export?format=csv', { raw: true });
  const csvBuffer = Buffer.from(await exportCsv.arrayBuffer());
  const csvHasBom = csvBuffer[0] === 0xef && csvBuffer[1] === 0xbb && csvBuffer[2] === 0xbf;
  const csvText = csvBuffer.toString('utf8').replace(/^\uFEFF/, '');
  check('CSV 导出 BOM + 表头', csvHasBom && csvText.includes('日期,类型,分类,账户,金额,备注'));

  const restored = await call('/data/import', { method: 'POST', body: { format: 'json', data: snapshot } });
  check('JSON 导入（预算/定期含在内）', restored.status === 200 && restored.data.result.budgets >= 1);

  const budgetDelete = await call(`/budgets/${budget.data.item.id}`, { method: 'DELETE' });
  check('删除预算', budgetDelete.status === 200);

  const beforeCatDelete = (await call('/accounts')).data.items[0].balance;
  const catDelete = await call(`/categories/${newCat.data.item.id}?force=1`, { method: 'DELETE' });
  check('删除分类并联动流水', catDelete.status === 200);
  const afterCatDelete = (await call('/accounts')).data.items[0].balance;
  check('删除分类后余额回滚', afterCatDelete > beforeCatDelete,
    `${beforeCatDelete} → ${afterCatDelete}`);

  const profile = await call('/auth/me');
  check('鉴权获取用户信息', profile.status === 200 && profile.data.user.username === username);

  const rates = await call('/rates?base=CNY&symbols=USD,EUR');
  check('汇率接口（在线或降级）', rates.status === 200 && rates.data.rates.USD > 0, rates.data.source);

  const bye = await call('/auth/me', { method: 'DELETE' });
  check('注销测试账号', bye.status === 200);

  console.log(`\n结果：${pass} 通过，${fail} 失败`);
  await stopServer();
  process.exitCode = fail ? 1 : 0;
})().catch(async (err) => {
  console.error('测试异常：', err);
  await stopServer();
  process.exit(1);
});