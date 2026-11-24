/* 通用 UI 工具：DOM、格式化、弹窗、Toast、主题、通知 */
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  if (attrs && typeof attrs === 'object' && !(attrs instanceof Node) && !Array.isArray(attrs)) {
    for (const [key, value] of Object.entries(attrs)) {
      if (value == null || value === false) continue;
      if (key === 'class') node.className = value;
      else if (key === 'html') node.innerHTML = value;
      else if (key === 'text') node.textContent = value;
      else if (key === 'dataset') Object.assign(node.dataset, value);
      else if (key === 'style' && typeof value === 'object') Object.assign(node.style, value);
      else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2).toLowerCase(), value);
      else node.setAttribute(key, value === true ? '' : value);
    }
  } else if (attrs != null) {
    children.unshift(attrs);
  }
  for (const child of children.flat()) {
    if (child == null || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ESCAPES[c]);

/* ------------------------------- 图标 ------------------------------- */
const ICONS = {
  dashboard: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="3.5" cy="6" r=".6"/><circle cx="3.5" cy="12" r=".6"/><circle cx="3.5" cy="18" r=".6"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.4"/>',
  chart: '<path d="M4 20V11M10 20V5M16 20v-6M22 20H2"/>',
  wallet: '<path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H18a2 2 0 0 1 2 2v1H5.5A2.5 2.5 0 0 0 3 10.5v0A2.5 2.5 0 0 0 5.5 13H21v5a2 2 0 0 1-2 2H5.5A2.5 2.5 0 0 1 3 17.5z"/><path d="M17 9h.01"/>',
  tag: '<path d="M20.6 13.6 13.6 20.6a2 2 0 0 1-2.8 0L3 12.8V4h8.8l8.8 8.8a2 2 0 0 1 0 2.8z"/><circle cx="8" cy="8.5" r="1.2"/>',
  repeat: '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>',
  settings: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h8M16 18h4"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="14" cy="18" r="2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.2-3.2"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a6.8 6.8 0 0 0 10.5 10.5z"/>',
  bell: '<path d="M18 8a6 6 0 1 0-12 0c0 6-3 7-3 7h18s-3-1-3-7"/><path d="M10.3 21a2 2 0 0 0 3.4 0"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v5M14 11v5"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5M12 15V3"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 8 5-5 5 5M12 3v12"/>',
  check: '<path d="m20 6-11 11-5-5"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
  arrowUp: '<path d="M12 19V5M5 12l7-7 7 7"/>',
  arrowDown: '<path d="M12 5v14M19 12l-7 7-7-7"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-2.6-6.4"/><path d="M21 3v6h-6"/>',
  print: '<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 17h12v4H6z"/>',
  filter: '<path d="M3 5h18l-7 8v6l-4 2v-8z"/>',
  walletCard: '<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M2 10h20M6 15h4"/>',
  sparkle: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M5.6 18.4l2.8-2.8M15.6 8.4l2.8-2.8"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>'
};

export function icon(name, size = 18) {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ICONS.info}</svg>`;
}

/* ------------------------------- 格式化 ------------------------------- */
const currencyCache = new Map();
export function fmtMoney(value, currency = 'CNY', { sign = false, decimals = 2 } = {}) {
  const n = Number(value) || 0;
  const key = `${currency}-${decimals}`;
  if (!currencyCache.has(key)) {
    currencyCache.set(key, new Intl.NumberFormat('zh-CN', {
      style: 'currency', currency, minimumFractionDigits: decimals, maximumFractionDigits: decimals
    }));
  }
  const text = currencyCache.get(key).format(Math.abs(n));
  const prefix = n < 0 ? '-' : (sign && n > 0 ? '+' : '');
  return `${prefix}${text}`;
}

export function compact(value, currency = '¥') {
  const n = Number(value) || 0;
  if (Math.abs(n) >= 10000) return `${currency}${(n / 10000).toFixed(1)}万`;
  return `${currency}${Math.round(n)}`;
}

export const pad2 = (n) => String(n).padStart(2, '0');
export const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
};

export function fmtDate(dateStr, style = 'short') {
  if (!dateStr) return '';
  const d = new Date(`${String(dateStr).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  if (style === 'long') return `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日 ${weekdays[d.getDay()]}`;
  if (style === 'full') return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  if (style === 'month') return `${d.getMonth() + 1} 月 ${d.getDate()} 日`;
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}

export function weekdayOf(dateStr) {
  const d = new Date(`${dateStr}T00:00:00`);
  return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()];
}

export const monthLabel = ({ year, month }) => `${year} 年 ${month} 月`;

export function shiftMonth({ year, month }, delta) {
  const d = new Date(year, month - 1 + delta, 1);
  return { year: d.getFullYear(), month: d.getMonth() + 1 };
}

export function monthKey({ year, month }) {
  return `${year}-${pad2(month)}`;
}

export function relativeDay(dateStr) {
  const target = new Date(`${dateStr}T00:00:00`).getTime();
  const today = new Date(`${todayStr()}T00:00:00`).getTime();
  const diff = Math.round((target - today) / 86400000);
  if (diff === 0) return '今天';
  if (diff === 1) return '明天';
  if (diff === -1) return '昨天';
  if (diff > 1 && diff < 7) return `${diff} 天后`;
  if (diff < -1 && diff > -7) return `${-diff} 天前`;
  return fmtDate(dateStr);
}

/* ------------------------------- Toast ------------------------------- */
function toastRoot() {
  let root = $('#toastRoot');
  if (!root) {
    root = el('div', { id: 'toastRoot', class: 'toast-root' });
    document.body.append(root);
  }
  return root;
}

export function toast(message, type = 'success', timeout = 3200) {
  const node = el('div', { class: `toast toast-${type}`, role: 'status' },
    el('span', { class: 'toast-ico', text: type === 'error' ? '✕' : type === 'info' ? 'i' : '✓' }),
    el('span', { text: message })
  );
  toastRoot().append(node);
  setTimeout(() => {
    node.classList.add('leaving');
    setTimeout(() => node.remove(), 260);
  }, timeout);
  return node;
}

/* ------------------------------- 弹窗 ------------------------------- */
let activeModal = null;

export function openModal({ title, subtitle = '', body, footer, size = 'normal', onClose } = {}) {
  closeModal();
  const mask = el('div', { class: 'modal-mask' });
  const modal = el('div', { class: `modal ${size === 'wide' ? 'modal-wide' : ''}`, role: 'dialog', 'aria-modal': 'true' });
  modal.innerHTML = `
    <div class="modal-head">
      <div><h2>${esc(title || '')}</h2>${subtitle ? `<p>${esc(subtitle)}</p>` : ''}</div>
      <button class="icon-btn" data-close aria-label="关闭">${icon('x')}</button>
    </div>
    <div class="modal-body"></div>
    <div class="modal-foot"></div>`;
  const bodyEl = $('.modal-body', modal);
  if (body instanceof Node) bodyEl.append(body);
  else bodyEl.innerHTML = body || '';
  const footEl = $('.modal-foot', modal);
  (footer || []).forEach((btn) => footEl.append(btn));
  if (!footer || !footer.length) footEl.remove();

  const onKey = (e) => { if (e.key === 'Escape') closeModal(); };
  const close = () => {
    document.removeEventListener('keydown', onKey);
    mask.remove();
    activeModal = null;
    onClose?.();
  };
  mask.addEventListener('click', (e) => { if (e.target === mask) close(); });
  $('[data-close]', modal).addEventListener('click', close);
  document.addEventListener('keydown', onKey);
  mask.append(modal);
  document.body.append(mask);
  activeModal = { close, mask, modal };
  setTimeout(() => {
    const focusable = modal.querySelector('input:not([type=hidden]), select, textarea, button.btn-primary');
    focusable?.focus();
  }, 60);
  return activeModal;
}

export function closeModal() {
  activeModal?.close();
  activeModal = null;
}

export function confirmDialog({ title = '确认操作', message = '', confirmText = '确认', cancelText = '取消', danger = false } = {}) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      closeModal();
      resolve(value);
    };
    const okBtn = el('button', { class: `btn ${danger ? 'btn-danger' : 'btn-primary'}`, text: confirmText });
    const cancelBtn = el('button', { class: 'btn btn-ghost', text: cancelText });
    okBtn.addEventListener('click', () => finish(true));
    cancelBtn.addEventListener('click', () => finish(false));
    openModal({
      title,
      body: `<p style="color:var(--muted);line-height:1.8;font-size:13.5px">${esc(message)}</p>`,
      footer: [cancelBtn, okBtn],
      onClose: () => finish(false)
    });
  });
}

/* ------------------------------- 加载 ------------------------------- */
export function loading(show = true) {
  let node = $('#loadingOverlay');
  if (!node) {
    node = el('div', { id: 'loadingOverlay', class: 'loading-overlay hidden' }, el('div', { class: 'spinner' }));
    document.body.append(node);
  }
  node.classList.toggle('hidden', !show);
}

/* ------------------------------- 主题 ------------------------------- */
export function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem('sg.theme', theme);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = theme === 'dark' ? '#0b1210' : '#f7f5ef';
}

export function initTheme() {
  const forced = new URLSearchParams(location.search).get('theme');
  if (forced === 'dark' || forced === 'light') {
    applyTheme(forced);
    return forced;
  }
  const saved = localStorage.getItem('sg.theme');
  const theme = saved || (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  applyTheme(theme);
  return theme;
}

export function toggleTheme() {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  return next;
}

/* ------------------------------- 通知 ------------------------------- */
export function canNotify() {
  return 'Notification' in window;
}

export async function ensureNotifyPermission() {
  if (!canNotify()) return 'unsupported';
  if (Notification.permission === 'default') return Notification.requestPermission();
  return Notification.permission;
}

export function pushNotification(title, body, tag = 'sg-budget') {
  if (!canNotify() || Notification.permission !== 'granted') return false;
  try {
    const n = new Notification(title, { body, tag, icon: '/favicon.svg' });
    n.onclick = () => { window.focus(); n.close(); };
    return true;
  } catch {
    return false;
  }
}

/** 预算超支提醒：页面内 Toast + 浏览器 Notification，每天最多一次 */
export function alertBudgetUsage(budgets, year, month) {
  if (!budgets?.length) return;
  const over = budgets.filter((b) => b.status === 'over');
  const warn = budgets.filter((b) => b.status === 'warn');
  const target = over[0] || warn[0];
  if (!target) return;
  const key = `sg.alert.${year}-${month}-${target.id}-${target.status}`;
  if (localStorage.getItem(key)) return;
  localStorage.setItem(key, '1');
  const title = over.length ? '预算已超支' : '预算即将用完';
  const body = over.length
    ? `${over.map((b) => b.categoryName).slice(0, 3).join('、')} 已超出预算，本月支出 ¥${over[0].spent}`
    : `${target.categoryName} 已使用 ${target.ratio}% 预算，注意控制开支`;
  toast(`${title}：${body}`, over.length ? 'error' : 'info', 6000);
  pushNotification(title, body);
}

/* ------------------------------- 杂项 ------------------------------- */
export function debounce(fn, wait = 300) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

export function downloadText(text, filename, type = 'application/json') {
  const blob = new Blob([text], { type: `${type};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function fileToText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('文件读取失败'));
    reader.readAsText(file, 'utf-8');
  });
}

export function emptyState(text, emoji = '🗂️') {
  return `<div class="empty"><div class="empty-icon">${emoji}</div><p>${esc(text)}</p></div>`;
}

export function pctClass(ratio) {
  return ratio >= 100 ? 'over' : ratio >= 80 ? 'warn' : '';
}