/* 总览仪表盘 */
import { api } from '../api.js';
import { store } from '../store.js';
import {
  $, $$, esc, icon, fmtMoney, fmtDate, monthLabel, emptyState, pctClass, toast
} from '../ui.js';
import { openTxModal, openBudgetModal } from '../forms.js';
import { lineChart, donutChart } from '../charts.js';

let charts = [];

export function destroy() {
  charts.forEach((c) => c.destroy());
  charts = [];
}

const money = (n) => fmtMoney(n, store.currency);

export async function render(root, ctx) {
  destroy();
  const { year, month } = store.month;
  const [summary, budgetData] = await Promise.all([
    api.get(`/stats/summary?year=${year}&month=${month}`),
    api.get(`/budgets?year=${year}&month=${month}`)
  ]);

  const totalAssets = store.accounts.reduce((s, a) => s + Number(a.balance), 0);
  const net = summary.totals.net;
  const hour = new Date().getHours();
  const greeting = hour < 6 ? '夜深了' : hour < 11 ? '早上好' : hour < 14 ? '中午好' : hour < 18 ? '下午好' : '晚上好';
  const expenseDelta = summary.delta.expense;
  const deltaHtml = expenseDelta == null
    ? '<span class="stat-delta flat">暂无对比</span>'
    : `<span class="stat-delta ${expenseDelta > 0 ? 'up' : expenseDelta < 0 ? 'down' : 'flat'}">
         ${expenseDelta > 0 ? '↑' : expenseDelta < 0 ? '↓' : '→'} ${Math.abs(expenseDelta)}%
       </span>`;

  const budgetRows = budgetData.items.filter((b) => b.categoryId !== 0).slice(0, 4);
  const overall = budgetData.overall;
  const ratio = overall?.ratio ?? 0;

  const topCats = summary.expenseByCategory.slice(0, 5);
  const otherTotal = summary.expenseByCategory.slice(5).reduce((s, c) => s + Number(c.total), 0);
  const donutData = topCats.map((c) => ({ label: c.name, value: c.total, color: c.color }));
  if (otherTotal > 0) donutData.push({ label: '其他分类', value: otherTotal, color: '#94a3b8' });

  root.innerHTML = `
    <div class="dash-greet">
      <div>
        <h2>${greeting}，${esc(store.user.username)}</h2>
        <p>${fmtDate(`${year}-${String(month).padStart(2, '0')}-01`, 'long').replace(/日.*/, '日')} · 今天也把日子过得清清楚楚</p>
      </div>
      <div class="row">
        <button class="btn" id="dashExport">${icon('download')} 导出本月</button>
        <button class="btn btn-primary" id="dashAdd">${icon('plus')} 记一笔</button>
      </div>
    </div>

    ${overall?.status === 'over' ? `
      <div class="alert-banner" style="margin-bottom:16px">
        <span class="ico">⚠️</span>
        <div><b>本月总预算已超支 ${overall.ratio}%</b>
        <span class="muted">预算 ${money(overall.amount)}，已支出 ${money(overall.spent)}，超出 ${money(-overall.remaining)}。可以从占比最高的分类开始优化。</span></div>
      </div>` : ''}

    <div class="dash-top">
      <section class="hero-card">
        <span class="tag">TOTAL ASSETS · 总资产</span>
        <div class="hero-balance">${money(totalAssets)}</div>
        <div class="sub">${store.accounts.length} 个账户 · 数据截至 ${fmtDate(new Date().toISOString().slice(0, 10), 'long')}</div>
        <div class="hero-foot">
          <div class="hero-stat">本月收入<b>${money(summary.totals.income)}</b></div>
          <div class="hero-stat">本月支出<b>${money(summary.totals.expense)}</b></div>
          <div class="hero-stat">本月结余<b>${money(net)}</b></div>
          <button class="ghost-btn" id="gotoReports">查看报表 ${icon('right', 14)}</button>
        </div>
      </section>
      <div class="stat-stack">
        <article class="stat">
          <div class="stat-top">
            <span class="stat-label">本月支出</span>
            <span class="stat-ico">💸</span>
          </div>
          <div class="stat-value expense">${money(summary.totals.expense)}</div>
          <div class="stat-foot">${deltaHtml}<span>较上月 · 日均 ${money(summary.totals.avgDaily)}</span></div>
        </article>
        <article class="stat">
          <div class="stat-top">
            <span class="stat-label">本月结余</span>
            <span class="stat-ico">🪴</span>
          </div>
          <div class="stat-value ${net >= 0 ? 'income' : 'expense'}">${money(net)}</div>
          <div class="stat-foot"><span class="stat-delta ${summary.totals.savingsRate >= 30 ? 'down' : 'flat'}">储蓄率 ${summary.totals.savingsRate}%</span><span>共 ${summary.totals.count} 笔</span></div>
        </article>
      </div>
    </div>

    <div class="grid grid-dash" style="margin-top:16px">
      <div class="stack">
        <section class="card">
          <div class="card-head">
            <div><div class="card-title">支出趋势</div><div class="card-sub">${monthLabel(store.month)} · 每日支出</div></div>
            <div class="row" style="gap:8px">
              <span class="chip">日均 ${money(summary.totals.avgDaily)}</span>
            </div>
          </div>
          <div class="card-body">
            <div class="chart-wrap chart-lg"><canvas id="trendChart" aria-label="每日支出趋势图"></canvas></div>
          </div>
        </section>

        <section class="card">
          <div class="card-head">
            <div><div class="card-title">最近账单</div><div class="card-sub">最新的 6 笔记录</div></div>
            <button class="btn btn-ghost btn-sm" id="gotoTx">全部账单 ${icon('right', 14)}</button>
          </div>
          <div class="card-body">
            ${summary.recent.length ? `<div class="tx-list">${summary.recent.map((t) => `
              <div class="tx-row" data-edit-id="${t.id}">
                <span class="tx-ico" style="background:${t.categoryColor}1a">${esc(t.categoryIcon)}</span>
                <div class="tx-main">
                  <b>${esc(t.note || t.categoryName)}</b>
                  <span>${fmtDate(t.occurredAt)} · ${esc(t.categoryName)} · ${esc(t.accountName)}</span>
                </div>
                <span class="tx-amt ${t.type}">${t.type === 'income' ? '+' : '-'}${money(t.amount)}</span>
              </div>`).join('')}</div>` : emptyState('这个月还没有账单，点右上角记一笔吧', '🧾')}
          </div>
        </section>
      </div>

      <div class="stack">
        <section class="card">
          <div class="card-head">
            <div><div class="card-title">分类占比</div><div class="card-sub">本月支出结构</div></div>
            <button class="btn btn-ghost btn-sm" id="gotoReports2">详情</button>
          </div>
          <div class="card-body">
            ${donutData.length ? `
              <div class="donut-wrap" style="margin:4px auto 12px">
                <canvas id="donutChart"></canvas>
              </div>
              <div class="legend">
                ${topCats.map((c) => `<span class="legend-item"><i style="background:${c.color}"></i>${esc(c.name)} <b>${c.percent}%</b></span>`).join('')}
              </div>` : emptyState('本月还没有支出记录', '🥧')}
          </div>
        </section>

        <section class="card">
          <div class="card-head">
            <div><div class="card-title">预算进度</div><div class="card-sub">${overall ? `总预算 ${money(overall.amount)}` : '还没有设置预算'}</div></div>
            <button class="btn btn-ghost btn-sm" id="gotoBudgets">管理</button>
          </div>
          <div class="card-body">
            ${overall ? `
              <div class="row-between" style="margin-bottom:6px">
                <span class="muted" style="font-size:12px">已用 ${money(overall.spent)}</span>
                <b class="${overall.status === 'over' ? 'expense' : ''}">${overall.ratio}%</b>
              </div>
              <div class="progress ${pctClass(overall.ratio)}"><i style="width:${Math.min(100, overall.ratio)}%"></i></div>
              <div class="budget-meta" style="margin-top:6px"><span>剩余 ${money(Math.max(0, overall.remaining))}</span><span>${overall.status === 'over' ? `超支 ${money(-overall.remaining)}` : '继续保持'}</span></div>
            ` : `<button class="btn btn-soft btn-block" id="dashSetBudget">设置月度预算</button>`}
            ${budgetRows.length ? `<div style="margin-top:12px">${budgetRows.map((b) => `
              <div class="budget-row">
                <div class="budget-top"><span>${b.categoryIcon}</span><b>${esc(b.categoryName)}</b><span class="pct">${b.ratio}%</span></div>
                <div class="progress ${pctClass(b.ratio)}"><i style="width:${Math.min(100, b.ratio)}%"></i></div>
              </div>`).join('')}</div>` : ''}
          </div>
        </section>

        <section class="card">
          <div class="card-head">
            <div><div class="card-title">账户</div><div class="card-sub">共 ${store.accounts.length} 个</div></div>
            <button class="btn btn-ghost btn-sm" id="gotoAccounts">管理</button>
          </div>
          <div class="card-body" style="padding-top:6px">
            ${store.accounts.slice(0, 4).map((a) => `
              <div class="account-mini">
                <span class="ico" style="background:${a.color}1c">${esc(a.icon)}</span>
                <div><b>${esc(a.name)}</b><span>${a.txCount || 0} 笔流水</span></div>
                <span class="bal">${money(a.balance)}</span>
              </div>`).join('') || emptyState('还没有账户', '👛')}
          </div>
        </section>
      </div>
    </div>`;

  // ---------------- 图表 ----------------
  const dailyLabels = summary.daily.map((d) => `${d.day}`);
  const trend = lineChart(
    $('#trendChart'),
    [{
      name: '支出',
      color: getComputedStyle(document.documentElement).getPropertyValue('--expense').trim() || '#d4553a',
      values: summary.daily.map((d) => d.expense)
    }],
    dailyLabels,
    { format: (v) => money(v) }
  );
  charts.push(trend);

  if (donutData.length) {
    charts.push(donutChart($('#donutChart'), donutData, {
      centerTitle: '本月支出',
      format: (v) => money(v),
      centerFormat: (v) => fmtMoney(v, store.currency, { decimals: 0 })
    }));
  }

  // ---------------- 交互 ----------------
  $('#dashAdd').addEventListener('click', () => openTxModal({ onSaved: () => ctx.refresh() }));
  $('#dashExport').addEventListener('click', () => {
    const m = `${store.month.year}-${String(store.month.month).padStart(2, '0')}`;
    api.download(`/data/export?format=csv&month=${m}`, `拾光账本-${m}.csv`)
      .then(() => toast('本月账单已导出'))
      .catch((err) => toast(err.message, 'error'));
  });
  $('#gotoReports').addEventListener('click', () => ctx.go('reports'));
  $('#gotoReports2').addEventListener('click', () => ctx.go('reports'));
  $('#gotoTx').addEventListener('click', () => ctx.go('transactions'));
  $('#gotoBudgets').addEventListener('click', () => ctx.go('budgets'));
  $('#gotoAccounts').addEventListener('click', () => ctx.go('accounts'));
  $('#dashSetBudget')?.addEventListener('click', () => openBudgetModal({
    year: year, month: month, onSaved: () => ctx.refresh()
  }));

  $$('[data-edit-id]', root).forEach((row) => {
    row.addEventListener('click', async () => {
      const id = row.dataset.editId;
      const { item } = await api.get(`/transactions/${id}`);
      openTxModal({ tx: item, onSaved: () => ctx.refresh() });
    });
  });
}