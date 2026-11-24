/* 预算管理：总预算 + 分类预算 + 超支提醒 */
import { api } from '../api.js';
import { store } from '../store.js';
import {
  $, $$, esc, icon, fmtMoney, monthLabel, confirmDialog, toast,
  ensureNotifyPermission, pushNotification, pctClass, emptyState
} from '../ui.js';
import { openBudgetModal } from '../forms.js';
import { ringChart } from '../charts.js';

let ring = null;
const money = (n) => fmtMoney(n, store.currency);

export function destroy() {
  ring?.destroy();
  ring = null;
}

export async function render(root, ctx) {
  destroy();
  const { year, month } = store.month;
  const data = await api.get(`/budgets?year=${year}&month=${month}`);
  const overall = data.overall;
  const rows = data.items.filter((b) => b.categoryId !== 0);
  const ratio = overall?.ratio ?? 0;

  root.innerHTML = `
    <div class="page-head">
      <div>
        <h2>${monthLabel(store.month)} 预算</h2>
        <p>预算不是限制，而是提前替未来的自己留一条退路。</p>
      </div>
      <div class="page-actions">
        <button class="btn" id="budNotify">${icon('bell')} 提醒设置</button>
        <button class="btn btn-primary" id="budAdd">${icon('plus')} 添加预算</button>
      </div>
    </div>

    ${overall?.status === 'over' ? `
      <div class="alert-banner" style="margin-bottom:16px">
        <span class="ico">🚨</span>
        <div><b>总预算已超支 ${overall.ratio}%</b>
        <span class="muted">已支出 ${money(overall.spent)}，超出 ${money(-overall.remaining)}。建议先看「统计报表」里占比最高的分类。</span></div>
      </div>` : overall?.status === 'warn' ? `
      <div class="alert-banner warn" style="margin-bottom:16px">
        <span class="ico">🔔</span>
        <div><b>预算即将用完，已使用 ${overall.ratio}%</b>
        <span class="muted">本月还剩 ${money(overall.remaining)} 可用，注意控制非必要支出。</span></div>
      </div>` : ''}

    <div class="budget-hero">
      <section class="card budget-big">
        <div class="ring">
          <canvas id="budgetRing"></canvas>
          <div class="ring-center"><b>${overall ? `${overall.ratio}%` : '—'}</b><span>已使用</span></div>
        </div>
        <div class="figures">
          <span>本月总预算</span>
          <b>${overall ? money(overall.amount) : '未设置'}</b>
          <div class="left ${overall?.status === 'over' ? 'expense' : 'muted'}">
            ${overall ? `已支出 ${money(overall.spent)} · ${overall.remaining >= 0 ? `剩余 ${money(overall.remaining)}` : `超支 ${money(-overall.remaining)}`}` : '设置一个总预算，超支时会收到提醒'}
          </div>
          ${!overall ? `<button class="btn btn-soft btn-sm" id="setOverall" style="margin-top:12px;width:fit-content">立即设置</button>` : ''}
        </div>
      </section>

      <section class="card card-pad stack" style="justify-content:center">
        <div class="row-between"><span class="muted" style="font-size:12.5px">分类预算合计</span><b class="num">${money(data.categoryBudgetSum)}</b></div>
        <div class="row-between"><span class="muted" style="font-size:12.5px">本月已支出</span><b class="num expense">${money(data.totalSpent)}</b></div>
        <div class="row-between"><span class="muted" style="font-size:12.5px">已设置分类</span><b class="num">${rows.length} 个</b></div>
        <div class="divider" style="margin:4px 0"></div>
        <p class="hint" style="line-height:1.7">预算按自然月计算，每月可单独调整；分类预算会与总预算一起在超支时触发浏览器通知。</p>
        <button class="btn btn-soft btn-sm" id="budSuggest" style="width:fit-content">看看该设多少</button>
      </section>
    </div>

    <section class="card" style="margin-top:16px">
      <div class="card-head">
        <div><div class="card-title">分类预算</div><div class="card-sub">按支出分类单独控制</div></div>
        <span class="chip">${rows.length} 项</span>
      </div>
      <div class="budget-list">
        ${rows.length ? rows.map((b) => `
          <div class="budget-item" data-id="${b.id}">
            <div class="b-cat">
              <span class="ico" style="background:${b.categoryColor}1c">${esc(b.categoryIcon)}</span>
              <div><b>${esc(b.categoryName)}</b>
                <div class="muted" style="font-size:11.5px">预算 ${money(b.amount)}</div></div>
            </div>
            <div>
              <div class="row-between" style="font-size:11.5px;margin-bottom:5px">
                <span class="muted">已用 ${money(b.spent)}</span>
                <b class="${b.status === 'over' ? 'expense' : ''}">${b.ratio}%</b>
              </div>
              <div class="progress ${pctClass(b.ratio)}"><i style="width:${Math.min(100, b.ratio)}%"></i></div>
            </div>
            <div class="b-num">
              <b class="${b.remaining < 0 ? 'expense' : ''}">${b.remaining >= 0 ? money(b.remaining) : `-${money(-b.remaining)}`}</b>
              <span>${b.remaining >= 0 ? '剩余' : '超支'}</span>
              <div class="row-actions" style="opacity:1;justify-content:flex-end;margin-top:2px">
                <button class="icon-btn" data-edit="${b.id}" title="调整">${icon('edit', 14)}</button>
                <button class="icon-btn danger" data-del="${b.id}" title="删除">${icon('trash', 14)}</button>
              </div>
            </div>
          </div>`).join('') : emptyState('还没有分类预算，先给最容易超支的分类设一条线', '🎯')}
      </div>
      <div style="padding:16px 20px;border-top:1px solid var(--line)">
        <button class="btn btn-ghost" id="addCategoryBudget">${icon('plus', 15)} 添加分类预算</button>
      </div>
    </section>`;

  if (overall) {
    const brand = getComputedStyle(document.documentElement).getPropertyValue('--brand').trim();
    const warn = getComputedStyle(document.documentElement).getPropertyValue('--warn').trim();
    const danger = getComputedStyle(document.documentElement).getPropertyValue('--expense').trim();
    ring = ringChart($('#budgetRing'), Math.min(overall.ratio, 100) / 100,
      overall.status === 'over' ? danger : overall.status === 'warn' ? warn : brand);
  }

  const refresh = () => ctx.refresh();
  $('#budAdd').addEventListener('click', () => openBudgetModal({ year, month, onSaved: refresh }));
  $('#addCategoryBudget').addEventListener('click', () => openBudgetModal({ year, month, onSaved: refresh }));
  $('#setOverall')?.addEventListener('click', () => openBudgetModal({ year, month, onSaved: refresh }));
  $('#budSuggest')?.addEventListener('click', () => openBudgetModal({ year, month, onSaved: refresh }));

  $('#budNotify').addEventListener('click', async () => {
    const result = await ensureNotifyPermission();
    if (result === 'granted') {
      pushNotification('预算提醒已开启', `本月总预算已使用 ${overall?.ratio ?? 0}%`);
      toast('已开启浏览器通知');
    } else if (result === 'denied') {
      toast('通知被浏览器拒绝，请在站点设置里允许通知', 'error');
    } else if (result === 'unsupported') {
      toast('当前浏览器不支持桌面通知，页面内提醒仍有效', 'info');
    }
  });

  $$('[data-edit]', root).forEach((btn) => {
    btn.addEventListener('click', () => {
      const budget = data.items.find((b) => b.id === Number(btn.dataset.edit));
      openBudgetModal({ budget, year, month, onSaved: refresh });
    });
  });

  $$('[data-del]', root).forEach((btn) => {
    btn.addEventListener('click', async () => {
      const ok = await confirmDialog({ title: '删除这条预算？', message: '删除后本月不再对该分类做超支提醒。', confirmText: '删除', danger: true });
      if (!ok) return;
      try {
        await api.del(`/budgets/${btn.dataset.del}`);
        toast('预算已删除');
        refresh();
      } catch (err) { toast(err.message, 'error'); }
    });
  });
}