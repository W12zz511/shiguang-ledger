/* 应用入口：鉴权、路由、外壳交互 */
import { api, session } from './api.js';
import { store } from './store.js';
import {
  $, $$, icon, initTheme, toggleTheme, toast, openModal, closeModal,
  monthLabel, shiftMonth, fmtMoney, ensureNotifyPermission, pushNotification, applyTheme
} from './ui.js';
import { openTxModal } from './forms.js';

import * as dashboard from './views/dashboard.js';
import * as transactions from './views/transactions.js';
import * as calendar from './views/calendar.js';
import * as budgets from './views/budgets.js';
import * as reports from './views/reports.js';
import * as accounts from './views/accounts.js';
import * as categories from './views/categories.js';
import * as recurring from './views/recurring.js';
import * as settings from './views/settings.js';

const ROUTES = {
  dashboard: { title: '总览', sub: '看清每一笔钱的来处与去向', month: true, module: dashboard },
  transactions: { title: '账单明细', sub: '搜索、筛选与编辑你的每一笔流水', month: false, module: transactions },
  calendar: { title: '记账日历', sub: '按天回顾这个月的消费节奏', month: true, module: calendar },
  budgets: { title: '预算管理', sub: '给每一类支出设一条安全线', month: true, module: budgets },
  reports: { title: '统计报表', sub: '从趋势和结构里读懂自己', month: true, module: reports },
  accounts: { title: '账户管理', sub: '现金、银行卡与电子钱包', month: false, module: accounts },
  categories: { title: '分类管理', sub: '图标、颜色与拖拽排序', month: false, module: categories },
  recurring: { title: '定期账单', sub: '房租、会员与工资自动入账', month: false, module: recurring },
  settings: { title: '设置', sub: '偏好、数据备份与汇率工具', month: false, module: settings }
};

const NAV_GROUPS = [
  { label: '记录', items: [['dashboard', '总览'], ['transactions', '账单明细'], ['calendar', '记账日历']] },
  { label: '规划', items: [['budgets', '预算管理'], ['reports', '统计报表']] },
  { label: '管理', items: [['accounts', '账户'], ['categories', '分类'], ['recurring', '定期账单'], ['settings', '设置']] }
];

let currentRoute = 'dashboard';
let viewModule = null;

function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '') || 'dashboard';
  const [name, queryString = ''] = raw.split('?');
  return { name: ROUTES[name] ? name : 'dashboard', query: new URLSearchParams(queryString) };
}

function renderNav() {
  const nav = $('#nav');
  nav.innerHTML = NAV_GROUPS.map((group) => `
    <div class="nav-label">${group.label}</div>
    ${group.items.map(([key, label]) => `
      <a class="nav-item" href="#/${key}" data-route="${key}" title="${label}">
        ${icon(key === 'dashboard' ? 'dashboard' : key === 'transactions' ? 'list' : key, 18)}
        <span>${label}</span>
      </a>`).join('')}
  `).join('');
}

function markActive(route) {
  $$('.nav-item').forEach((a) => a.classList.toggle('active', a.dataset.route === route));
  $$('.mobile-nav-item[data-route]').forEach((a) => a.classList.toggle('active', a.dataset.route === route));
}

function updateMonthLabel() {
  $('#monthLabel').textContent = monthLabel(store.month);
}

const ctx = {
  get month() { return store.month; },
  setMonth(delta) {
    const next = shiftMonth(store.month, delta);
    store.setMonth(next.year, next.month);
    updateMonthLabel();
    renderCurrent();
  },
  setPeriod(year, month) {
    store.setMonth(year, month);
    updateMonthLabel();
    renderCurrent();
  },
  go(route, params = '') {
    location.hash = `#/${route}${params ? `?${params}` : ''}`;
  },
  refresh() { renderCurrent(); },
  query: new URLSearchParams()
};

async function renderCurrent() {
  const { name, query } = parseHash();
  const route = ROUTES[name];
  currentRoute = name;
  ctx.query = query;
  try { sessionStorage.setItem('sg.lastRoute', name); } catch { /* 隐私模式忽略 */ }

  if (viewModule?.destroy) {
    try { viewModule.destroy(); } catch { /* ignore */ }
  }
  viewModule = route.module;

  $('#pageTitle').textContent = route.title;
  $('#pageSub').textContent = route.sub;
  $('#monthSwitch').classList.toggle('hidden', !route.month);
  document.title = `${route.title} · 拾光账本`;
  markActive(name);
  updateMonthLabel();

  const view = $('#view');
  view.innerHTML = `
    <div class="grid grid-4" aria-busy="true">
      <div class="skeleton" style="height:112px"></div>
      <div class="skeleton" style="height:112px"></div>
      <div class="skeleton" style="height:112px"></div>
      <div class="skeleton" style="height:112px"></div>
    </div>
    <div class="skeleton" style="height:300px;margin-top:16px"></div>`;

  try {
    await route.module.render(view, ctx);
  } catch (err) {
    console.error(err);
    if (err?.status === 401) return;
    view.innerHTML = `
      <div class="card card-pad" style="text-align:center;padding:60px 20px">
        <div style="font-size:32px;margin-bottom:12px">🌧️</div>
        <h2 style="margin-bottom:8px">页面加载失败</h2>
        <p class="muted" style="margin-bottom:20px">${err.message || '请稍后重试'}</p>
        <button class="btn btn-primary" id="retryBtn">重新加载</button>
      </div>`;
    $('#retryBtn')?.addEventListener('click', renderCurrent);
  }
}

function syncThemeIcon() {
  const btn = $('#themeBtn');
  if (btn) btn.innerHTML = icon(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon');
}

function bindShell() {
  $('#menuBtn').innerHTML = icon('menu');
  $('#searchBtn').innerHTML = icon('search');
  $('#bellBtn').innerHTML = icon('bell');
  $('#fabIcon').innerHTML = icon('plus');
  $('#monthPrev').innerHTML = icon('left');
  $('#monthNext').innerHTML = icon('right');
  $('#sidebarToggle').innerHTML = icon('left');

  // 移动端快捷导航图标
  $$('.mobile-nav [data-icon]').forEach((node) => { node.innerHTML = icon(node.dataset.icon, 20); });
  $('#mobileAdd').innerHTML = icon('plus', 22);
  $('#mobileMore')?.addEventListener('click', () => {
    $('#sidebar').classList.add('open');
    $('#sidebarMask').classList.add('show');
  });

  // 侧边栏折叠（桌面端），偏好保存在 localStorage
  const shell = $('#appShell');
  const collapseKey = 'sg.sidebarCollapsed';
  const setCollapsed = (collapsed) => {
    shell.classList.toggle('collapsed', collapsed);
    $('#sidebarToggle').setAttribute('aria-label', collapsed ? '展开侧边栏' : '收起侧边栏');
    $('#sidebarToggle').setAttribute('title', collapsed ? '展开侧边栏' : '收起侧边栏');
    try { localStorage.setItem(collapseKey, collapsed ? '1' : '0'); } catch { /* ignore */ }
  };
  setCollapsed(localStorage.getItem(collapseKey) === '1');
  $('#sidebarToggle').addEventListener('click', () => setCollapsed(!shell.classList.contains('collapsed')));

  syncThemeIcon();
  $('#themeBtn').addEventListener('click', () => {
    const theme = toggleTheme();
    syncThemeIcon();
    if (store.user) {
      api.patch('/auth/me', { theme }).catch(() => {});
      store.user.theme = theme;
    }
    renderCurrent();
  });

  $('#monthPrev').addEventListener('click', () => ctx.setMonth(-1));
  $('#monthNext').addEventListener('click', () => ctx.setMonth(1));
  $('#monthLabel').addEventListener('click', openMonthPicker);

  $('#searchBtn').addEventListener('click', () => {
    if (currentRoute !== 'transactions') {
      location.hash = '#/transactions';
      setTimeout(() => $('#txSearch')?.focus(), 260);
    } else {
      $('#txSearch')?.focus();
    }
  });

  $('#bellBtn').addEventListener('click', openNoticeCenter);
  $('#userChip').addEventListener('click', openUserMenu);
  $('#sideAdd').addEventListener('click', () => openTxModal({ onSaved: () => renderCurrent() }));
  $('#fabAdd').addEventListener('click', () => openTxModal({ onSaved: () => renderCurrent() }));
  $('#mobileAdd').addEventListener('click', () => openTxModal({ onSaved: () => renderCurrent() }));

  $('#menuBtn').addEventListener('click', () => {
    $('#sidebar').classList.add('open');
    $('#sidebarMask').classList.add('show');
  });
  const closeSidebar = () => {
    $('#sidebar').classList.remove('open');
    $('#sidebarMask').classList.remove('show');
  };
  $('#sidebarMask').addEventListener('click', closeSidebar);
  $('#nav').addEventListener('click', (e) => { if (e.target.closest('.nav-item')) closeSidebar(); });

  window.addEventListener('resize', () => { if (window.innerWidth > 1024) closeSidebar(); });

  // BOM：根据 window.scrollY 控制回到顶部按钮
  const backTop = $('#backTop');
  if (backTop) {
    backTop.innerHTML = icon('arrowUp');
    const onScroll = () => backTop.classList.toggle('show', window.scrollY > 240);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    backTop.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
  }

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      $('#searchBtn')?.click();
    }
    if (e.altKey && e.key.toLowerCase() === 'n') {
      e.preventDefault();
      openTxModal({ onSaved: () => renderCurrent() });
    }
  });

  window.addEventListener('hashchange', () => {
    renderCurrent();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
}

function openMonthPicker() {
  const body = document.createElement('div');
  body.innerHTML = `
    <div class="form-grid">
      <div class="field"><label>年份</label><select class="select" id="pickYear">
        ${Array.from({ length: 7 }, (_, i) => new Date().getFullYear() - 3 + i)
      .map((y) => `<option value="${y}" ${y === store.month.year ? 'selected' : ''}>${y} 年</option>`).join('')}
      </select></div>
      <div class="field"><label>月份</label><select class="select" id="pickMonth">
        ${Array.from({ length: 12 }, (_, i) => i + 1)
      .map((m) => `<option value="${m}" ${m === store.month.month ? 'selected' : ''}>${m} 月</option>`).join('')}
      </select></div>
    </div>`;
  const cancel = document.createElement('button');
  cancel.className = 'btn btn-ghost';
  cancel.textContent = '取消';
  cancel.onclick = closeModal;
  const ok = document.createElement('button');
  ok.className = 'btn btn-primary';
  ok.textContent = '跳转';
  ok.onclick = () => {
    ctx.setPeriod(Number(body.querySelector('#pickYear').value), Number(body.querySelector('#pickMonth').value));
    closeModal();
  };
  openModal({ title: '选择月份', body, footer: [cancel, ok] });
}

async function openNoticeCenter() {
  let data;
  try {
    data = await api.get(`/budgets?year=${store.month.year}&month=${store.month.month}`);
  } catch (err) {
    toast(err.message, 'error');
    return;
  }
  const budgetRows = data.items.filter((b) => b.categoryId !== 0);
  const body = document.createElement('div');
  body.className = 'stack';
  const permission = 'Notification' in window ? Notification.permission : 'unsupported';
  body.innerHTML = `
    <div class="alert-banner ${data.overall?.status === 'over' ? '' : 'warn'}">
      <span class="ico">${data.overall?.status === 'over' ? '⚠️' : '🔔'}</span>
      <div>
        <b>${data.overall ? `本月总预算已用 ${data.overall.ratio}%` : '还没有设置总预算'}</b>
        <span class="muted">已支出 ${fmtMoney(data.totalSpent)} ／ 预算 ${data.overall ? fmtMoney(data.totalBudget) : '未设置'}</span>
      </div>
    </div>
    <div class="budget-list">
      ${budgetRows.length ? budgetRows.map((b) => `
        <div class="budget-row">
          <div class="budget-top"><span>${b.categoryIcon}</span><b>${b.categoryName}</b>
            <span class="pct ${b.status}">${b.ratio}%</span></div>
          <div class="progress ${b.status === 'over' ? 'over' : b.status === 'warn' ? 'warn' : ''}">
            <i style="width:${Math.min(100, b.ratio)}%"></i>
          </div>
          <div class="budget-meta"><span>已用 ${fmtMoney(b.spent)}</span><span>剩余 ${fmtMoney(b.remaining)}</span></div>
        </div>`).join('') : '<p class="hint">还没有分类预算，去「预算管理」添加吧。</p>'}
    </div>
    <div class="backup-item" style="margin-top:4px">
      <div><b>浏览器通知</b><span>${permission === 'granted' ? '已开启，超支时会推送到桌面' : permission === 'denied' ? '已被浏览器拒绝，可在站点设置中恢复' : '未开启'}</span></div>
      <button class="btn btn-sm" id="enableNotify" ${permission === 'granted' ? 'disabled' : ''}>开启</button>
    </div>`;
  const close = document.createElement('button');
  close.className = 'btn btn-ghost';
  close.textContent = '关闭';
  close.onclick = closeModal;
  openModal({ title: '预算与提醒', subtitle: `${monthLabel(store.month)} · 超支前先踩一脚刹车`, body, footer: [close] });
  body.querySelector('#enableNotify')?.addEventListener('click', async () => {
    const result = await ensureNotifyPermission();
    if (result === 'granted') {
      pushNotification('拾光账本', '通知已开启，超支时会第一时间提醒你');
      toast('浏览器通知已开启');
      body.querySelector('#enableNotify').disabled = true;
    } else if (result === 'denied') {
      toast('通知权限被拒绝，请在浏览器地址栏左侧站点设置中允许', 'error');
    } else if (result === 'unsupported') {
      toast('当前浏览器不支持桌面通知，页面内提醒仍然可用', 'info');
    }
  });
}

function openUserMenu() {
  const user = store.user || {};
  const body = document.createElement('div');
  body.className = 'stack';
  body.innerHTML = `
    <div class="row" style="gap:14px">
      <span class="avatar" style="width:52px;height:52px;font-size:20px">${(user.username || 'U').slice(0, 1).toUpperCase()}</span>
      <div><h3>${user.username || ''}</h3>
      <p class="muted" style="font-size:12.5px">${user.email || '未填写邮箱'} · 加入于 ${(user.createdAt || '').slice(0, 10)}</p></div>
    </div>
    <div class="summary-strip" style="margin-top:6px">
      <div class="item"><span>累计记录</span><b>${store.stats?.txCount ?? 0} 笔</b></div>
      <div class="item"><span>累计支出</span><b>${fmtMoney(store.stats?.expense ?? 0, store.currency)}</b></div>
      <div class="item"><span>累计收入</span><b>${fmtMoney(store.stats?.income ?? 0, store.currency)}</b></div>
    </div>
    <div class="row" style="margin-top:8px">
      <button class="btn" id="goSettings">偏好设置</button>
      <button class="btn btn-danger" id="logoutBtn">退出登录</button>
    </div>`;
  const close = document.createElement('button');
  close.className = 'btn btn-ghost';
  close.textContent = '关闭';
  close.onclick = closeModal;
  openModal({ title: '我的账户', body, footer: [close] });
  body.querySelector('#goSettings').onclick = () => { closeModal(); location.hash = '#/settings'; };
  body.querySelector('#logoutBtn').onclick = () => {
    session.clear();
    location.href = '/index.html';
  };
}

function setUserChrome() {
  const name = store.user?.username || 'demo';
  $('#userName').textContent = name;
  $('#userAvatar').textContent = name.slice(0, 1).toUpperCase();
  $('#sideStat').textContent = `已记录 ${store.stats?.txCount ?? 0} 笔`;
}

async function boot() {
  initTheme();
  renderNav();

  // 演示直达：/app.html?demo=1 自动登录演示账号，方便课堂演示与截图
  if (!session.token && new URLSearchParams(location.search).get('demo') === '1') {
    try {
      const data = await api.login('demo', '123456');
      session.save(data.token, data.user);
      history.replaceState(null, '', location.pathname + location.hash);
    } catch (err) {
      console.error('demo login failed', err);
    }
  }

  if (!session.token) {
    location.replace('/index.html#login');
    return;
  }

  try {
    await store.bootstrap();
  } catch (err) {
    session.clear();
    location.replace('/index.html#login');
    return;
  }

  setUserChrome();
  if (!new URLSearchParams(location.search).get('theme') && store.user.theme) {
    applyTheme(store.user.theme);
  }
  // BOM：同一会话内刷新时回到上次访问的页面
  const lastRoute = sessionStorage.getItem('sg.lastRoute');
  if (!location.hash && lastRoute && ROUTES[lastRoute]) {
    history.replaceState(null, '', `#/${lastRoute}`);
  }
  bindShell();
  await renderCurrent();

  // 启动时检查一次预算，超支则提醒（每天一次）
  api.get(`/budgets?year=${store.month.year}&month=${store.month.month}`)
    .then((data) => {
      const over = data.items.filter((b) => b.status === 'over' || b.status === 'warn');
      if (!over.length) return;
      const key = `sg.bootAlert.${new Date().toISOString().slice(0, 10)}`;
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, '1');
      const first = over[0];
      toast(
        `${first.status === 'over' ? '预算超支' : '预算告急'}：${first.categoryName} 已使用 ${first.ratio}%`,
        first.status === 'over' ? 'error' : 'info',
        5000
      );
    })
    .catch(() => {});
}

boot();