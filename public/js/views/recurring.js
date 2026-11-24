/* 定期账单：倒计时、自动入账与手动执行 */
import { api } from '../api.js';
import { store } from '../store.js';
import {
  $, $$, esc, icon, fmtMoney, fmtDate, confirmDialog, toast, emptyState, relativeDay, weekdayOf
} from '../ui.js';
import { openRecurringModal } from '../forms.js';

let timer = null;
const money = (n) => fmtMoney(n, store.currency);
const FREQ = { weekly: '每周', monthly: '每月', yearly: '每年' };
const nextLabel = (date) => {
  const rel = relativeDay(date);
  return /今天|明天|昨天|天后|天前/.test(rel) ? rel : weekdayOf(date);
};

export function destroy() {
  if (timer) clearInterval(timer);
  timer = null;
}

function tick() {
  const now = Date.now();
  $$('[data-countdown]').forEach((node) => {
    const target = new Date(`${node.dataset.countdown}T00:00:00`).getTime();
    let diff = target - now;
    if (diff <= 0) {
      node.textContent = '已到期 · 等待入账';
      return;
    }
    const d = Math.floor(diff / 86400000);
    diff -= d * 86400000;
    const h = String(Math.floor(diff / 3600000)).padStart(2, '0');
    const m = String(Math.floor((diff % 3600000) / 60000)).padStart(2, '0');
    const s = String(Math.floor((diff % 60000) / 1000)).padStart(2, '0');
    node.textContent = d > 0 ? `${d} 天 ${h}:${m}:${s}` : `${h}:${m}:${s}`;
  });
}

export async function render(root, ctx) {
  destroy();
  const data = await api.get('/recurring');
  const items = data.items;

  root.innerHTML = `
    <div class="page-head">
      <div>
        <h2>自动化账单</h2>
        <p>服务端每 60 秒扫描一次到期账单，自动记入对应账户，不需要手动操作。</p>
      </div>
      <div class="page-actions">
        <button class="btn" id="recProcess">${icon('refresh')} 立即扫描</button>
        <button class="btn btn-primary" id="recAdd">${icon('plus')} 新建账单</button>
      </div>
    </div>

    <div class="summary-strip" style="margin-bottom:16px">
      <div class="item"><span>启用中</span><b>${data.summary.active} 条</b><small>共 ${items.length} 条</small></div>
      <div class="item"><span>每月固定支出</span><b class="expense">${money(data.summary.monthlyExpense)}</b><small>仅统计 monthly</small></div>
      <div class="item"><span>最近到期</span><b>${items.length ? fmtDate(items[0].nextRun) : '—'}</b><small>${items.length ? nextLabel(items[0].nextRun) : '暂无'}</small></div>
      <div class="item"><span>自动入账</span><b>${items.filter((i) => i.autoPost).length} 条</b><small>免手动</small></div>
    </div>

    <section class="card">
      <div class="card-head">
        <div><div class="card-title">账单列表</div><div class="card-sub">倒计时精确到秒，到期后自动生成流水</div></div>
        <span class="chip chip-brand">${store.currency}</span>
      </div>
      <div id="recList">
        ${items.length ? items.map((r) => `
          <div class="rec-item" data-id="${r.id}">
            <span class="ico" style="background:${r.categoryColor}1c">${esc(r.categoryIcon)}</span>
            <div class="rec-main">
              <b>${esc(r.name)}</b>
              <div class="meta">
                <span>${FREQ[r.frequency] || r.frequency}</span>
                <span>${esc(r.categoryName)} · ${esc(r.accountName)}</span>
                ${r.autoPost ? '<span class="chip chip-brand" style="height:20px;font-size:10px">自动入账</span>' : '<span class="chip" style="height:20px;font-size:10px">手动确认</span>'}
                ${r.lastRun ? `<span>上次 ${fmtDate(r.lastRun)}</span>` : ''}
              </div>
            </div>
            <div class="rec-time">
              <b class="${r.type}">${r.type === 'income' ? '+' : '-'}${money(r.amount)}</b>
              <span>${fmtDate(r.nextRun)} · ${nextLabel(r.nextRun)}</span>
              <div class="countdown muted" style="font-size:11px" data-countdown="${r.nextRun}"></div>
            </div>
            <div class="rec-actions">
              <button class="icon-btn" data-run="${r.id}" title="立即入账">${icon('check', 15)}</button>
              <button class="icon-btn" data-edit="${r.id}" title="编辑">${icon('edit', 15)}</button>
              <button class="icon-btn danger" data-del="${r.id}" title="删除">${icon('trash', 15)}</button>
              <button class="switch" role="switch" aria-checked="${r.enabled ? 'true' : 'false'}" data-toggle="${r.id}" title="启用 / 暂停"></button>
            </div>
          </div>`).join('') : emptyState('还没有定期账单，把房租和会员费交给它吧', '🔁')}
      </div>
    </section>`;

  tick();
  timer = setInterval(tick, 1000);

  const refresh = () => ctx.refresh();
  $('#recAdd').addEventListener('click', () => openRecurringModal({ onSaved: refresh }));
  $('#recProcess').addEventListener('click', async () => {
    try {
      const res = await api.post('/recurring/process');
      if (res.posted.length) {
        toast(`已自动入账 ${res.posted.length} 笔`);
        await store.loadMeta();
        refresh();
      } else {
        toast('没有到期的账单', 'info');
      }
    } catch (err) { toast(err.message, 'error'); }
  });

  $$('[data-run]', root).forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        const res = await api.post(`/recurring/${btn.dataset.run}/run`);
        await store.loadMeta();
        toast(`已入账 ${res.postedAt} 一期，下次 ${res.nextRun}`);
        refresh();
      } catch (err) { toast(err.message, 'error'); }
    });
  });

  $$('[data-edit]', root).forEach((btn) => {
    btn.addEventListener('click', () => {
      const bill = items.find((i) => i.id === Number(btn.dataset.edit));
      openRecurringModal({ bill, onSaved: refresh });
    });
  });

  $$('[data-del]', root).forEach((btn) => {
    btn.addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: '删除这条定期账单？',
        message: '已经生成的流水不会被删除，之后也不会再自动入账。',
        confirmText: '删除',
        danger: true
      });
      if (!ok) return;
      try {
        await api.del(`/recurring/${btn.dataset.del}`);
        toast('定期账单已删除');
        refresh();
      } catch (err) { toast(err.message, 'error'); }
    });
  });

  $$('[data-toggle]', root).forEach((btn) => {
    btn.addEventListener('click', async () => {
      const bill = items.find((i) => i.id === Number(btn.dataset.toggle));
      const next = btn.getAttribute('aria-checked') !== 'true';
      try {
        await api.patch(`/recurring/${bill.id}`, {
          enabled: next,
          nextRun: bill.nextRun,
          name: bill.name,
          amount: bill.amount,
          type: bill.type,
          categoryId: bill.categoryId,
          accountId: bill.accountId,
          frequency: bill.frequency,
          autoPost: bill.autoPost === 1
        });
        btn.setAttribute('aria-checked', String(next));
        toast(next ? '已启用' : '已暂停');
      } catch (err) { toast(err.message, 'error'); }
    });
  });
}