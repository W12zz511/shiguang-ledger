/* 记账日历：DOM 动态渲染月历 + 单日明细 */
import { api } from '../api.js';
import { store } from '../store.js';
import {
  $, $$, esc, icon, fmtMoney, fmtDate, todayStr, emptyState, monthLabel
} from '../ui.js';
import { openTxModal } from '../forms.js';

let picked = null;
let pickedRoot = null;
let pickedCtx = null;

const money = (n) => fmtMoney(n, store.currency);

function dayDataMap(days) {
  return new Map(days.map((d) => [d.date, d]));
}

export async function render(root, ctx) {
  pickedRoot = root;
  pickedCtx = ctx;
  const { year, month } = store.month;
  const [cal, summary] = await Promise.all([
    api.get(`/stats/calendar?year=${year}&month=${month}`),
    api.get(`/stats/summary?year=${year}&month=${month}`)
  ]);

  const today = todayStr();
  const validPicked = picked && picked.startsWith(`${year}-${String(month).padStart(2, '0')}`)
    ? picked
    : (today.startsWith(`${year}-${String(month).padStart(2, '0')}`) ? today : `${year}-${String(month).padStart(2, '0')}-01`);
  picked = validPicked;

  root.innerHTML = `
    <div class="page-head">
      <div>
        <h2>月度视图</h2>
        <p>${monthLabel(store.month)} · 点击任意日期查看当天流水，颜色越深代表支出越高。</p>
      </div>
      <div class="page-actions">
        <button class="btn" id="calToday">回到今天</button>
        <button class="btn btn-primary" id="calAdd">${icon('plus')} 记一笔</button>
      </div>
    </div>

    <div class="summary-strip" style="margin-bottom:16px">
      <div class="item"><span>本月收入</span><b class="income">${money(summary.totals.income)}</b></div>
      <div class="item"><span>本月支出</span><b class="expense">${money(summary.totals.expense)}</b></div>
      <div class="item"><span>记账天数</span><b>${cal.days.length} 天</b><small>共 ${summary.totals.count} 笔</small></div>
      <div class="item"><span>日均支出</span><b>${money(summary.totals.avgDaily)}</b></div>
    </div>

    <section class="card calendar-card">
      <div class="cal-head">
        <div class="row" style="gap:10px">
          <span class="card-title">本月记录</span>
          <span class="chip chip-brand">${cal.days.length} 天有记录</span>
        </div>
        <div class="legend">
          <span class="legend-item"><i style="background:var(--expense)"></i>支出</span>
          <span class="legend-item"><i style="background:var(--income)"></i>收入</span>
        </div>
      </div>
      <div class="cal-grid" id="calWeekdays">
        ${['日', '一', '二', '三', '四', '五', '六'].map((d) => `<div class="cal-weekday">周${d}</div>`).join('')}
      </div>
      <div class="cal-grid" id="calGrid"></div>
      <div class="cal-detail" id="calDetail"></div>
    </section>`;

  drawGrid(cal, year, month);
  await showDay(picked);

  $('#calToday').addEventListener('click', async () => {
    const now = new Date();
    if (now.getFullYear() !== store.month.year || now.getMonth() + 1 !== store.month.month) {
      ctx.setPeriod(now.getFullYear(), now.getMonth() + 1);
    } else {
      picked = todayStr();
      await showDay(picked);
      markSelected();
    }
  });
  $('#calAdd').addEventListener('click', () => openTxModal({
    type: 'expense',
    date: picked,
    onSaved: () => ctx.refresh()
  }));
}

function drawGrid(cal, year, month) {
  const grid = $('#calGrid');
  const map = dayDataMap(cal.days);
  const first = new Date(year, month - 1, 1).getDay();
  const totalDays = new Date(year, month, 0).getDate();
  const prevDays = new Date(year, month - 1, 0).getDate();
  const maxExpense = Math.max(...cal.days.map((d) => Number(d.expense)), 1);
  const today = todayStr();
  const cells = [];

  for (let i = first - 1; i >= 0; i--) {
    const d = prevDays - i;
    cells.push(`<div class="cal-day other"><span class="daynum">${d}</span></div>`);
  }
  for (let d = 1; d <= totalDays; d++) {
    const date = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const info = map.get(date);
    const heat = info ? Math.min(0.85, 0.18 + (Number(info.expense) / maxExpense) * 0.6) : 0;
    const classes = ['cal-day'];
    if (date === today) classes.push('today');
    if (date === picked) classes.push('selected');
    cells.push(`
      <div class="${classes.join(' ')}" data-date="${date}"
           style="${info && Number(info.expense) > 0 ? `background:color-mix(in srgb, var(--expense) ${Math.round(heat * 12)}%, transparent)` : ''}">
        <span class="daynum">${d}</span>
        ${info && Number(info.expense) > 0 ? `<span class="cal-amt expense">-${money(info.expense)}</span>` : ''}
        ${info && Number(info.income) > 0 ? `<span class="cal-amt income">+${money(info.income)}</span>` : ''}
        ${info ? `<span class="cal-count">${info.count} 笔</span>` : ''}
      </div>`);
  }
  const trailing = (7 - ((first + totalDays) % 7)) % 7;
  for (let d = 1; d <= trailing; d++) {
    cells.push(`<div class="cal-day other"><span class="daynum">${d}</span></div>`);
  }
  grid.innerHTML = cells.join('');
  grid.querySelectorAll('[data-date]').forEach((cell) => {
    cell.addEventListener('click', () => {
      picked = cell.dataset.date;
      markSelected();
      showDay(picked);
    });
  });
}

function markSelected() {
  $$('#calGrid .cal-day').forEach((cell) => cell.classList.toggle('selected', cell.dataset.date === picked));
}

async function showDay(date) {
  const detail = $('#calDetail');
  if (!detail) return;
  detail.innerHTML = '<div class="skeleton" style="height:80px"></div>';
  let data;
  try {
    data = await api.get(`/transactions?from=${date}&to=${date}&pageSize=100&sort=date_asc`);
  } catch (err) {
    detail.innerHTML = `<p class="hint">${esc(err.message)}</p>`;
    return;
  }
  const income = data.summary.income;
  const expense = data.summary.expense;
  detail.innerHTML = `
    <div class="cal-detail-head">
      <div>
        <b>${fmtDate(date, 'long')}</b>
        <span class="muted" style="font-size:12px;margin-left:10px">
          ${data.items.length} 笔 · 收入 ${money(income)} · 支出 ${money(expense)}
        </span>
      </div>
      <button class="btn btn-sm" id="calDayAdd">${icon('plus', 14)} 添加当天账单</button>
    </div>
    ${data.items.length ? `<div class="tx-list">${data.items.map((t) => `
      <div class="tx-row" data-edit="${t.id}">
        <span class="tx-ico" style="background:${t.categoryColor}1a">${esc(t.categoryIcon)}</span>
        <div class="tx-main"><b>${esc(t.note || t.categoryName)}</b>
          <span>${esc(t.categoryName)} · ${esc(t.accountName)}</span></div>
        <span class="tx-amt ${t.type}">${t.type === 'income' ? '+' : '-'}${money(t.amount)}</span>
      </div>`).join('')}</div>` : '<p class="hint" style="padding:8px 0">这天还没有记账，点右上角添加。</p>'}`;

  $('#calDayAdd')?.addEventListener('click', () => openTxModal({
    date,
    onSaved: () => pickedCtx.refresh()
  }));
  detail.querySelectorAll('[data-edit]').forEach((row) => {
    row.addEventListener('click', async () => {
      const { item } = await api.get(`/transactions/${row.dataset.edit}`);
      openTxModal({ tx: item, onSaved: () => pickedCtx.refresh() });
    });
  });
}

export function destroy() {
  pickedRoot = null;
  pickedCtx = null;
}