/**
 * 浏览器端冒烟测试（无第三方依赖）
 * 通过 CDP 驱动 Edge/Chrome：逐页渲染、检查关键节点、真实验证「记一笔」的创建与删除，
 * 并收集页面异常。用法：node scripts/e2e.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const EDGE = process.env.EDGE || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9333;
const BASE = process.env.BASE_URL || 'http://127.0.0.1:3000';
const OUT = path.join(process.cwd(), 'shots');
fs.mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(fn, timeout = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try { const v = await fn(); if (v) return v; } catch { /* retry */ }
    await sleep(200);
  }
  throw new Error('等待超时');
}

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-e2e-'));
const browser = spawn(EDGE, [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, 'about:blank'
], { stdio: 'ignore' });

const errors = [];
let ws;
let nextId = 0;
const pending = new Map();

async function send(method, params = {}) {
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(expression) {
  const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  }
  return result.result?.value;
}

async function shot(name) {
  const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.writeFileSync(path.join(OUT, name), Buffer.from(data, 'base64'));
  return name;
}

async function goHash(hash, wait = 1300) {
  await evaluate(`location.hash = '${hash}'`);
  await sleep(wait);
  const failed = await evaluate(`document.body.innerText.includes('页面加载失败')`);
  if (failed) throw new Error(`路由 ${hash} 渲染失败`);
}

function check(name, ok, detail = '') {
  const line = `${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  ${detail}` : ''}`;
  console.log(line);
  if (!ok) process.exitCode = 1;
}

async function main() {
  const version = await waitFor(async () => {
    const r = await fetch(`http://127.0.0.1:${PORT}/json/version`);
    return r.ok ? r.json() : null;
  }, 20000);

  const tabs = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = tabs.find((t) => t.type === 'page');
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
      return;
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      errors.push(`[exception] ${msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text}`);
    }
    if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
      errors.push(`[log] ${msg.params.entry.text}`);
    }
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      errors.push(`[console] ${msg.params.args.map((a) => a.value || a.description).join(' ')}`);
    }
  };

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1200, deviceScaleFactor: 1, mobile: false });
  console.log(`浏览器: ${version.Browser}`);

  await send('Page.navigate', { url: `${BASE}/app.html?demo=1` });
  await sleep(3800);

  check('登录并渲染工作台', await evaluate(`!!document.querySelector('.hero-balance')`),
    await evaluate(`document.querySelector('.hero-balance')?.textContent?.trim() || ''`));
  await evaluate(`document.querySelectorAll('.toast').forEach((t) => t.remove())`);
  await shot('dashboard.png');

  const routes = [
    ['#/transactions', 'table.data tbody tr', '账单明细', 'transactions'],
    ['#/calendar', '#calGrid .cal-day', '记账日历', 'calendar'],
    ['#/budgets', '#budgetRing', '预算管理', 'budgets'],
    ['#/reports', '#monthBar', '统计报表', 'reports'],
    ['#/accounts', '.account-card', '账户管理', 'accounts'],
    ['#/categories', '.cat-item', '分类管理', 'categories'],
    ['#/recurring', '.rec-item', '定期账单', 'recurring'],
    ['#/settings', '#dropZone', '设置', 'settings']
  ];
  for (const [hash, selector, label, slug] of routes) {
    await goHash(hash);
    const count = await evaluate(`document.querySelectorAll('${selector}').length`);
    check(`${label} 渲染`, count > 0, `${selector} × ${count}`);
    await shot(`${slug}.png`);
  }

  // 记账弹窗 + 新建 + 删除（真实写库）
  await goHash('#/dashboard');
  check('sessionStorage 记录当前路由', await evaluate(`sessionStorage.getItem('sg.lastRoute') === 'dashboard'`));
  await evaluate(`(() => { const d = document.createElement('div'); d.id = 'scrollProbe'; d.style.height = '1200px'; document.querySelector('#view').appendChild(d); window.scrollTo(0, document.body.scrollHeight); window.dispatchEvent(new Event('scroll')); })()`);
  await sleep(400);
  check('回到顶部按钮随 scrollY 显示', await evaluate(`document.querySelector('#backTop').classList.contains('show')`));
  await evaluate(`document.querySelector('#backTop').click()`);
  await sleep(900);
  check('回到顶部生效', await evaluate(`window.scrollY < 80`));
  await evaluate(`document.querySelector('#scrollProbe')?.remove()`);

  await evaluate(`document.querySelector('#fabAdd').click()`);
  await sleep(600);
  check('记账弹窗打开', await evaluate(`!!document.querySelector('.modal .cat-picker')`));
  const catCount = await evaluate(`document.querySelectorAll('.cat-pick').length`);
  check('分类选择器渲染', catCount > 0, `${catCount} 个分类`);
  await shot('modal-tx.png');

  const note = `E2E 冒烟 ${Date.now()}`;
  await evaluate(`(() => {
    const amount = document.querySelector('#txAmount');
    amount.value = '3.21';
    amount.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('#txNote').value = ${JSON.stringify(note)};
    document.querySelector('.modal .btn-primary').click();
  })()`);
  await sleep(1200);
  const toastText = await evaluate(`document.querySelector('.toast')?.textContent || ''`);
  check('新增账单并提示', toastText.includes('已记一笔'), toastText.trim());
  await shot('dashboard-after-add.png');

  const token = await evaluate(`localStorage.getItem('sg.token')`);
  const cleaned = await evaluate(`(async () => {
    const res = await fetch('/api/transactions?q=' + encodeURIComponent(${JSON.stringify(note)}), { headers: { Authorization: 'Bearer ' + ${JSON.stringify(token)} } });
    const data = await res.json();
    for (const item of data.items) {
      await fetch('/api/transactions/' + item.id, { method: 'DELETE', headers: { Authorization: 'Bearer ' + ${JSON.stringify(token)} } });
    }
    return data.items.length;
  })()`);
  check('清理测试账单', cleaned >= 1, `删除 ${cleaned} 条`);
  // 重新加载，让账户余额缓存与数据库一致，后续截图使用真实总资产
  await evaluate(`location.reload()`);
  await sleep(3000);

  // 深色模式（先归一化为浅色，避免系统主题影响断言）
  await evaluate(`location.hash = '#/dashboard'`);
  await sleep(900);
  if (await evaluate(`document.documentElement.dataset.theme === 'dark'`)) {
    await evaluate(`document.querySelector('#themeBtn').click()`);
    await sleep(1200);
  }
  await evaluate(`document.querySelector('#themeBtn').click()`);
  await sleep(2500);
  check('深色模式生效', await evaluate(`document.documentElement.dataset.theme === 'dark'`));
  await shot('dashboard-dark.png');

  // 恢复浅色并切换移动端
  await evaluate(`document.querySelector('#themeBtn').click()`);
  await sleep(1200);

  // 桌面侧边栏折叠
  await evaluate(`document.querySelector('#sidebarToggle').click()`);
  await sleep(900);
  check('侧边栏折叠', await evaluate(`document.querySelector('#appShell').classList.contains('collapsed')`));
  await shot('dashboard-collapsed.png');
  await evaluate(`document.querySelector('#sidebarToggle').click()`);
  await sleep(350);

  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await sleep(800);
  await shot('dashboard-mobile.png');
  check('移动端侧边栏收起', await evaluate(`getComputedStyle(document.querySelector('.sidebar')).transform !== 'none'`));
  check('移动端底部导航显示', await evaluate(`getComputedStyle(document.querySelector('#mobileNav')).display !== 'none'`));
  check('移动端快捷记账按钮可见', await evaluate(`document.querySelector('#mobileAdd').getBoundingClientRect().height > 0`));

  console.log(`\n页面错误: ${errors.length}`);
  errors.slice(0, 10).forEach((e) => console.log('  ' + e));
  if (errors.length) process.exitCode = 1;
}

main()
  .catch((err) => {
    console.error('E2E 失败:', err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    try { ws?.close(); } catch { /* ignore */ }
    browser.kill();
    await sleep(500);
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* ignore */ }
  });