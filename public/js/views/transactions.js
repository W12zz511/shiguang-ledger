/* 账单明细：搜索、筛选、分页、增删改、导入导出 */
import { api } from '../api.js';
import { store } from '../store.js';
import {
  $, $$, esc, icon, fmtMoney, fmtDate, weekdayOf, debounce, confirmDialog, toast,
  emptyState, todayStr
} from '../ui.js';
import { openTxModal } from '../forms.js';

let state = {
  page: 1,
  pageSize: 10,
  q: '',
  type: '',
  categoryId: '',
  accountId: '',
  from: '',
  to: '',
  min: '',
  max: '',
  sort: 'date_desc',
  more: false
};
let rootEl = null;

const money = (n) => fmtMoney(n, store.currency);

function resetState() {
  Object.assign(state, {
    page: 1, q: '', type: '', categoryId: '', accountId: '', from: '', to: '',
    min: '', max: '', sort: 'date_desc'
  });
}

function queryString(extra = {}) {
  const params = new URLSearchParams();
  const map = { q: state.q, type: state.type, categoryId: state.categoryId, accountId: state.accountId,
    from: state.from, to: state.to, min: state.min, max: state.max, sort: state.sort,
    page: state.page, pageSize: state.pageSize };
  for (const [key, value] of Object.entries({ ...map, ...extra })) {
    if (value !== '' && value != null) params.set(key, value);
  }
  return params.toString();
}

function categoryOptions(type) {
  const list = type ? store.categories.filter((c) => c.type === type) : store.categories;
  return list.map((c) => `<option value="${c.id}">${esc(c.icon)} ${esc(c.name)}</option>`).join('');
}

function accountOptions() {
  return store.accounts.map((a) => `<option value="${a.id}">${esc(a.icon)} ${esc(a.name)}</option>`).join('');
}

function renderShell() {
  rootEl.innerHTML = `
    <div class="page-head">
      <div>
        <h2 id="txHeadline">全部账单</h2>
        <p>每一笔收支都可追溯，支持关键词、分类、账户与金额区间组合筛选。</p>
      </div>
      <div class="page-actions">
        <button class="btn" id="txExportCsv">${icon('download')} 导出 CSV</button>
        <button class="btn" id="txPrint">${icon('print')} 打印</button>
        <button class="btn btn-primary" id="txAdd">${icon('plus')} 记一笔</button>
      </div>
    </div>

    <section class="card filter-card">
      <div class="filter-top">
        <div class="input-group">
          ${icon('search')}
          <input class="input" id="txSearch" placeholder="搜索备注、分类或账户…" value="${esc(state.q)}" autocomplete="off">
        </div>
        <div class="type-tabs" id="txTypeTabs">
          <button data-type="" class="${state.type === '' ? 'active' : ''}">全部</button>
          <button data-type="expense" class="${state.type === 'expense' ? 'active' : ''}">支出</button>
          <button data-type="income" class="${state.type === 'income' ? 'active' : ''}">收入</button>
        </div>
        <div class="range-presets" id="txRanges">
          <button data-range="all">全部</button>
          <button data-range="today">今日</button>
          <button data-range="month">本月</button>
          <button data-range="year">本年</button>
        </div>
        <button class="btn btn-ghost" id="txMore">${icon('filter')} 更多筛选</button>
      </div>
      <div class="filter-more ${state.more ? '' : 'hidden'}" id="txMorePanel">
        <div class="field"><label>分类</label><select class="select" id="fCategory">
          <option value="">全部分类</option>${categoryOptions()}</select></div>
        <div class="field"><label>账户</label><select class="select" id="fAccount">
          <option value="">全部账户</option>${accountOptions()}</select></div>
        <div class="field"><label>开始日期</label><input class="input" type="date" id="fFrom"></div>
        <div class="field"><label>结束日期</label><input class="input" type="date" id="fTo"></div>
        <div class="field"><label>金额区间</label>
          <div class="row" style="gap:6px">
            <input class="input" type="number" id="fMin" placeholder="最小" style="min-width:0">
            <span class="muted">-</span>
            <input class="input" type="number" id="fMax" placeholder="最大" style="min-width:0">
          </div>
        </div>
        <div class="field"><label>排序</label><select class="select" id="fSort">
          <option value="date_desc">日期：新 → 旧</option>
          <option value="date_asc">日期：旧 → 新</option>
          <option value="amount_desc">金额：高 → 低</option>
          <option value="amount_asc">金额：低 → 高</option>
        </select></div>
        <div class="field"><label>&nbsp;</label><button class="btn" id="txReset">重置筛选</button></div>
      </div>
    </section>

    <div class="summary-strip" id="txSummary" style="margin:16px 0"></div>

    <section class="card table-card">
      <div class="table-scroll" id="txTableWrap"></div>
      <div class="pagination" id="txPager"></div>
    </section>`;

  // 筛选事件
  $('#txSearch', rootEl).addEventListener('input', debounce((e) => {
    state.q = e.target.value.trim();
    state.page = 1;
    load();
  }, 280));

  $$('#txTypeTabs button', rootEl).forEach((btn) => {
    btn.addEventListener('click', () => {
      state.type = btn.dataset.type;
      state.categoryId = '';
      state.page = 1;
      $$('#txTypeTabs button', rootEl).forEach((b) => b.classList.toggle('active', b === btn));
      const select = $('#fCategory', rootEl);
      select.innerHTML = `<option value="">全部分类</option>${categoryOptions(state.type)}`;
      load();
    });
  });

  $('#txMore', rootEl).addEventListener('click', () => {
    state.more = !state.more;
    $('#txMorePanel', rootEl).classList.toggle('hidden', !state.more);
  });

  const bind = (sel, key, event = 'change') => {
    const node = $(sel, rootEl);
    node.addEventListener(event, () => {
      state[key] = node.value;
      state.page = 1;
      if (key === 'from' || key === 'to') syncRangeButtons();
      load();
    });
  };
  bind('#fCategory', 'categoryId');
  bind('#fAccount', 'accountId');
  bind('#fFrom', 'from');
  bind('#fTo', 'to');
  bind('#fMin', 'min', 'input');
  bind('#fMax', 'max', 'input');
  bind('#fSort', 'sort');

  // 日 / 月 / 年快捷筛选
  function presetRange(kind) {
    if (kind === 'all') return { from: '', to: '' };
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth() + 1;
    if (kind === 'today') return { from: todayStr(), to: todayStr() };
    if (kind === 'month') {
      const last = new Date(y, m, 0).getDate();
      return { from: `${y}-${String(m).padStart(2, '0')}-01`, to: `${y}-${String(m).padStart(2, '0')}-${String(last).padStart(2, '0')}` };
    }
    return { from: `${y}-01-01`, to: `${y}-12-31` };
  }

  function syncRangeButtons() {
    const presets = ['all', 'today', 'month', 'year'];
    const active = presets.find((kind) => {
      const range = presetRange(kind);
      return range.from === state.from && range.to === state.to;
    });
    $$('#txRanges button', rootEl).forEach((b) => b.classList.toggle('active', b.dataset.range === active));
  }

  $$('#txRanges button', rootEl).forEach((btn) => {
    btn.addEventListener('click', () => {
      const range = presetRange(btn.dataset.range);
      state.from = range.from;
      state.to = range.to;
      state.page = 1;
      $('#fFrom', rootEl).value = range.from;
      $('#fTo', rootEl).value = range.to;
      syncRangeButtons();
      load();
    });
  });
  syncRangeButtons();

  $('#txReset', rootEl).addEventListener('click', () => {
    resetState();
    renderShell();
    load();
  });

  $('#txAdd', rootEl).addEventListener('click', () => openTxModal({ onSaved: () => { store.loadMeta(); load(); } }));
  $('#txPrint', rootEl).addEventListener('click', () => window.print());
  $('#txExportCsv', rootEl).addEventListener('click', () => {
    api.download(`/data/export?format=csv&${queryString({ page: '', pageSize: '' })}`, `拾光账本-账单-${todayStr()}.csv`)
      .then(() => toast('CSV 已开始下载'))
      .catch((err) => toast(err.message, 'error'));
  });

  // 恢复筛选控件值
  $('#fCategory', rootEl).value = state.categoryId;
  $('#fAccount', rootEl).value = state.accountId;
  $('#fFrom', rootEl).value = state.from;
  $('#fTo', rootEl).value = state.to;
  $('#fMin', rootEl).value = state.min;
  $('#fMax', rootEl).value = state.max;
  $('#fSort', rootEl).value = state.sort;
}

async function load() {
  const wrap = $('#txTableWrap', rootEl);
  const pager = $('#txPager', rootEl);
  const summaryEl = $('#txSummary', rootEl);
  if (!wrap) return;
  wrap.innerHTML = `<div style="padding:16px"><div class="skeleton" style="height:44px;margin-bottom:8px"></div>
    <div class="skeleton" style="height:44px;margin-bottom:8px"></div><div class="skeleton" style="height:44px"></div></div>`;
  pager.innerHTML = '';

  let data;
  try {
    data = await api.get(`/transactions?${queryString()}`);
  } catch (err) {
    wrap.innerHTML = `<div class="empty"><p>${esc(err.message)}</p></div>`;
    return;
  }

  summaryEl.innerHTML = `
    <div class="item"><span>筛选结果</span><b>${data.summary.count} 笔</b><small>共 ${data.pages} 页</small></div>
    <div class="item"><span>收入</span><b class="income">${money(data.summary.income)}</b></div>
    <div class="item"><span>支出</span><b class="expense">${money(data.summary.expense)}</b></div>
    <div class="item"><span>结余</span><b class="${data.summary.net >= 0 ? 'income' : 'expense'}">${money(data.summary.net)}</b></div>`;
  const headline = $('#txHeadline', rootEl);
  if (headline) headline.textContent = `${data.summary.count} 笔流水`;

  if (!data.items.length) {
    wrap.innerHTML = emptyState('没有找到符合条件的账单，换个筛选条件试试', '🔍');
    pager.innerHTML = '';
    return;
  }

  wrap.innerHTML = `
    <table class="data">
      <thead><tr>
        <th style="width:120px">日期</th>
        <th>分类 / 备注</th>
        <th style="width:140px">账户</th>
        <th style="width:130px;text-align:right">金额</th>
        <th style="width:90px"></th>
      </tr></thead>
      <tbody>
        ${data.items.map((t) => `
          <tr data-id="${t.id}">
            <td class="nowrap"><b style="font-size:12.5px">${fmtDate(t.occurredAt)}</b>
              <div class="muted" style="font-size:11px">${weekdayOf(t.occurredAt)}</div></td>
            <td>
              <div class="cell-main">
                <span class="ico" style="background:${t.categoryColor}1c;color:${t.categoryColor}">${esc(t.categoryIcon)}</span>
                <div><b>${esc(t.categoryName)}</b><span>${esc(t.note || '无备注')}</span></div>
              </div>
            </td>
            <td><span class="chip">${esc(t.accountIcon)} ${esc(t.accountName)}</span></td>
            <td style="text-align:right" class="tx-amt ${t.type}">
              ${t.type === 'income' ? '+' : '-'}${money(t.amount)}
            </td>
            <td>
              <div class="row-actions">
                <button class="icon-btn" data-edit="${t.id}" title="编辑">${icon('edit', 15)}</button>
                <button class="icon-btn danger" data-del="${t.id}" title="删除">${icon('trash', 15)}</button>
              </div>
            </td>
          </tr>`).join('')}
      </tbody>
    </table>`;

  const start = (data.page - 1) * data.pageSize + 1;
  const end = Math.min(data.page * data.pageSize, data.total);
  let pageButtons = '';
  let from = Math.max(1, data.page - 2);
  const to = Math.min(data.pages, from + 4);
  from = Math.max(1, to - 4);
  for (let i = from; i <= to; i++) {
    pageButtons += `<button data-page="${i}" class="${i === data.page ? 'active' : ''}">${i}</button>`;
  }
  pager.innerHTML = `
    <span class="info">第 ${start}–${end} 条，共 ${data.total} 条</span>
    <div class="pages">
      <button data-page="${data.page - 1}" ${data.page <= 1 ? 'disabled' : ''} aria-label="上一页">${icon('left', 14)}</button>
      ${pageButtons}
      <button data-page="${data.page + 1}" ${data.page >= data.pages ? 'disabled' : ''} aria-label="下一页">${icon('right', 14)}</button>
    </div>`;

  pager.querySelectorAll('[data-page]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const page = Number(btn.dataset.page);
      if (!page || page < 1 || page > data.pages || page === data.page) return;
      state.page = page;
      load();
      wrap.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  wrap.querySelectorAll('[data-edit]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const { item } = await api.get(`/transactions/${btn.dataset.edit}`);
      openTxModal({ tx: item, onSaved: () => { store.loadMeta(); load(); } });
    });
  });

  wrap.querySelectorAll('[data-del]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: '删除这笔账单？',
        message: '删除后账户余额会自动回滚，此操作不可撤销。',
        confirmText: '删除',
        danger: true
      });
      if (!ok) return;
      try {
        await api.del(`/transactions/${btn.dataset.del}`);
        await store.loadMeta();
        toast('账单已删除');
        if (data.items.length === 1 && state.page > 1) state.page -= 1;
        load();
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  });
}

export async function render(root, ctx) {
  rootEl = root;
  resetState();
  state.q = ctx.query.get('q') || '';
  state.type = ctx.query.get('type') || '';
  state.accountId = ctx.query.get('accountId') || '';
  state.categoryId = ctx.query.get('categoryId') || '';
  renderShell();
  await load();
}

export function destroy() {
  rootEl = null;
}