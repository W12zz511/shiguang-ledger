/** 快速 CDP 探针：node scripts/probe.mjs <url> [width] */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const EDGE = process.env.EDGE || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9444;
const url = process.argv[2] || 'http://127.0.0.1:3000/';
const width = Number(process.argv[3] || 390);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-probe-'));
const browser = spawn(EDGE, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });

let ws; let id = 0; const pending = new Map();
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const mid = ++id; pending.set(mid, { resolve, reject }); ws.send(JSON.stringify({ id: mid, method, params }));
});

try {
  for (let i = 0; i < 50; i++) {
    try { const r = await fetch(`http://127.0.0.1:${PORT}/json/list`); if (r.ok) { const tabs = await r.json(); const page = tabs.find((t) => t.type === 'page'); if (page) { ws = new WebSocket(page.webSocketDebuggerUrl); break; } } } catch { /* retry */ }
    await sleep(200);
  }
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); } };
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url });
  await sleep(4000);
  const href = await send('Runtime.evaluate', { expression: 'location.href', returnByValue: true });
  console.log('href:', href.result.value);
  const expr = `JSON.stringify({
    innerWidth, scrollWidth: document.documentElement.scrollWidth,
    bodyScroll: document.body.scrollWidth,
    nav: (() => { const r = document.querySelector('.landing-nav').getBoundingClientRect(); return [r.left, r.right, r.width]; })(),
    hero: (() => { const r = document.querySelector('.hero').getBoundingClientRect(); return [r.left, r.right, r.width]; })(),
    lead: (() => { const el = document.querySelector('.hero-lead'); const r = el.getBoundingClientRect(); return [r.left, r.right, r.width, getComputedStyle(el).width]; })(),
    preview: (() => { const el = document.querySelector('.hero-preview'); const r = el.getBoundingClientRect(); return [r.left, r.right, r.width]; })()
  }, null, 2)`;
  const res = await send('Runtime.evaluate', {
    expression: process.argv[4] === 'carousel'
      ? `(async () => {
          const s = document.querySelector('.slide');
          const first = { opacity: getComputedStyle(s).opacity, inClass: s.classList.contains('in'), top: s.getBoundingClientRect().top };
          document.querySelector('#showcase').scrollIntoView();
          await new Promise((r) => setTimeout(r, 1800));
          const s2 = document.querySelector('.slide');
          return JSON.stringify({ first, after: { opacity: getComputedStyle(s2).opacity, inClass: s2.classList.contains('in'), scrollY: window.scrollY } });
        })()`
      : (process.argv[4] || expr),
    returnByValue: true,
    awaitPromise: true
  });
  console.log(JSON.stringify(res, null, 2));
  fs.mkdirSync(path.join(process.cwd(), 'shots'), { recursive: true });
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(process.cwd(), 'shots', `probe-${width}.png`), Buffer.from(shot.data, 'base64'));
  console.log(`saved shots/probe-${width}.png`);
} finally {
  try { ws?.close(); } catch { /* ignore */ }
  browser.kill();
  await sleep(300);
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* ignore */ }
}