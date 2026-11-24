/* 统计报表：趋势、结构、排行与导出 */
import { api } from '../api.js';
import { store } from '../store.js';
import {
  $, esc, icon, fmtMoney, monthLabel, toast
} from '../ui.js';
import { barChart, donutChart } from '../charts.js';

let charts = [];
const money = (n) => fmtMoney(n, store.currency);
const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export function destroy() {
  charts.forEach((c) => c.destroy());
  charts = [];
}

export async function render(root, ctx) {
  destroy();
  const { year, month } = store.month;
  const s = await api.get(`/stats/summary?year=${year}&month=${month}`);
  const weekdayNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const maxWeekday = Math.max(...s.weekday.map((w) => w.expense), 1);

  root.innerHTML = `
    <div class="page-head">
      <div>
        <h2>${monthLabel(store.month)} 财务体检</h2>
        <p>从 12 个月趋势、支出结构与消费习惯三个角度看懂自己。</p>
      </div>
      <div class="page-actions">
        <button class="btn" id="repJson">${icon('download')} 导出 JSON</button>
        <button class="btn" id="repCsv">${icon('download')} 导出 CSV</button>
      </div>
    </div>

    <div class="report-kpis">
      <div class="kpi"><span>总收入</span><b class="income">${money(s.totals.income)}</b><small>${s.totals.count} 笔流水</small></div>
      <div class="kpi"><span>总支出</span><b class="expense">${money(s.totals.expense)}</b>
        <small>${s.delta.expense == null ? '暂无上月对比' : `较上月 ${s.delta.expense > 0 ? '↑' : '↓'} ${Math.abs(s.delta.expense)}%`}</small></div>
      <div class="kpi"><span>结余</span><b class="${s.totals.net >= 0 ? '' : 'expense'}">${money(s.totals.net)}</b><small>日均支出 ${money(s.totals.avgDaily)}</small></div>
      <div class="kpi"><span>储蓄率</span><b>${s.totals.savingsRate}%</b><small>${s.totals.savingsRate >= 30 ? '状态健康，继续保持' : '可以试着给支出设一条线'}</small></div>
    </div>

    <div class="grid report-split" style="margin-top:16px">
      <section class="card">
        <div class="card-head">
          <div><div class="card-title">近 12 个月收支</div><div class="card-sub">柱状对比 · 鼠标悬停查看数值</div></div>
          <div class="legend" style="margin:0">
            <span class="legend-item"><i style="background:var(--income)"></i>收入</span>
            <span class="legend-item"><i style="background:var(--expense)"></i>支出</span>
          </div>
        </div>
        <div class="card-body"><div class="chart-wrap chart-lg"><canvas id="monthBar"></canvas></div></div>
      </section>

      <section class="card">
        <div class="card-head">
          <div><div class="card-title">支出构成</div><div class="card-sub">本月分类占比</div></div>
          <span class="chip chip-expense">${money(s.totals.expense)}</span>
        </div>
        <div class="card-body">
          ${s.expenseByCategory.length ? `
            <div class="donut-wrap" style="margin:0 auto 14px;width:180px;height:180px">
              <canvas id="catDonut"></canvas>
            </div>
            <div class="legend" style="flex-direction:column;gap:8px">
              ${s.expenseByCategory.slice(0, 6).map((c) => `
                <span class="legend-item" style="width:100%;justify-content:space-between">
                  <span class="row" style="gap:7px"><i style="background:${c.color}"></i>${esc(c.name)}</span>
                  <b>${c.percent}% · ${money(c.total)}</b>
                </span>`).join('')}
            </div>` : '<div class="empty"><div class="empty-icon">🥧</div><p>本月还没有支出</p></div>'}
        </div>
      </section>
    </div>

    <div class="grid grid-2" style="margin-top:16px">
      <section class="card">
        <div class="card-head"><div><div class="card-title">分类排行</div><div class="card-sub">钱都花到哪里去了</div></div></div>
        <div class="card-body">
          ${s.expenseByCategory.length ? `<div class="rank-list">${s.expenseByCategory.slice(0, 8).map((c, i) => `
            <div class="rank-row">
              <span class="rank-no">${i + 1}</span>
              <div>
                <div class="row-between"><span>${esc(c.icon)} ${esc(c.name)} <span class="muted" style="font-size:11px">${c.count} 笔</span></span>
                  <b>${money(c.total)}</b></div>
                <div class="rank-bar"><i style="width:${Math.max(3, c.percent)}%;background:${c.color}"></i></div>
              </div>
              <span class="muted" style="font-size:11px">${c.percent}%</span>
            </div>`).join('')}</div>` : '<p class="hint">暂无数据</p>'}
        </div>
      </section>

      <section class="card">
        <div class="card-head"><div><div class="card-title">星期消费习惯</div><div class="card-sub">哪一天最容易花钱</div></div></div>
        <div class="card-body">
          <div class="chart-wrap" style="height:220px"><canvas id="weekdayBar"></canvas></div>
          <div class="row-between" style="margin-top:10px;font-size:11.5px;color:var(--muted)">
            <span>最高：${weekdayNames[s.weekday.reduce((best, w, i) => (w.expense > s.weekday[best].expense ? i : best), 0)]}</span>
            <span>合计 ${money(s.weekday.reduce((sum, w) => sum + w.expense, 0))}</span>
          </div>
        </div>
      </section>
    </div>

    <section class="card" style="margin-top:16px">
      <div class="card-head"><div><div class="card-title">高频消费备注</div><div class="card-sub">同样是花钱，有些快乐更贵</div></div></div>
      <div class="card-body">
        ${s.topNotes.length ? `<div class="tx-list">${s.topNotes.map((n) => `
          <div class="tx-row">
            <span class="tx-ico">🧾</span>
            <div class="tx-main"><b>${esc(n.note)}</b><span>${n.count} 次</span></div>
            <span class="tx-amt">${money(n.total)}</span>
          </div>`).join('')}</div>` : '<p class="hint">这个月还没有备注记录</p>'}
      </div>
    </section>`;

  charts.push(barChart($('#monthBar'),
    [
      { name: '收入', color: cssVar('--income') || '#0f8a5f', values: s.trend.map((t) => t.income) },
      { name: '支出', color: cssVar('--expense') || '#d4553a', values: s.trend.map((t) => t.expense) }
    ],
    s.trend.map((t) => t.label),
    { format: (v) => money(v) }
  ));

  if (s.expenseByCategory.length) {
    charts.push(donutChart($('#catDonut'),
      s.expenseByCategory.map((c) => ({ label: c.name, value: c.total, color: c.color })),
      {
        centerTitle: '本月支出',
        format: (v) => money(v),
        centerFormat: (v) => fmtMoney(v, store.currency, { decimals: 0 })
      }));
  }

  charts.push(barChart($('#weekdayBar'),
    [{ name: '支出', color: cssVar('--accent') || '#d9692f', values: s.weekday.map((w) => w.expense) }],
    weekdayNames.map((d) => d.slice(1)),
    { format: (v) => money(v) }
  ));

  $('#repCsv').addEventListener('click', () => {
    api.download(`/data/export?format=csv&month=${year}-${String(month).padStart(2, '0')}`, `拾光账本-${year}-${month}.csv`)
      .then(() => toast('CSV 已开始下载'))
      .catch((e) => toast(e.message, 'error'));
  });
  $('#repJson').addEventListener('click', () => {
    api.download(`/data/export?format=json&month=${year}-${String(month).padStart(2, '0')}`, `拾光账本-${year}-${month}.json`)
      .then(() => toast('JSON 已开始下载'))
      .catch((e) => toast(e.message, 'error'));
  });
}