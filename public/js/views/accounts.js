/* 账户管理：多账户余额与账户维度流水 */
import { api } from '../api.js';
import { store } from '../store.js';
import { $, $$, esc, icon, fmtMoney, confirmDialog, toast, emptyState } from '../ui.js';
import { openAccountModal } from '../forms.js';

const TYPE_LABEL = { cash: '现金', debit: '银行卡', credit: '信用卡', ewallet: '电子钱包' };
const money = (n) => fmtMoney(n, store.currency);

export async function render(root, ctx) {
  const data = await api.get('/accounts');
  const total = data.total;
  const typeStats = data.typeStats.filter((t) => t.count > 0);

  root.innerHTML = `
    <div class="page-head">
      <div>
        <h2>资产概览</h2>
        <p>把现金、银行卡和电子钱包放在一起，才知道自己真正有多少钱。</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-primary" id="accAdd">${icon('plus')} 新建账户</button>
      </div>
    </div>

    <div class="acct-total">
      <span class="muted">总资产</span>
      <b>${money(total)}</b>
      <span class="chip chip-brand">${data.items.length} 个账户</span>
    </div>

    <div class="summary-strip" style="margin-bottom:18px">
      ${typeStats.map((t) => `<div class="item"><span>${TYPE_LABEL[t.type]}</span><b>${money(t.total)}</b><small>${t.count} 个账户</small></div>`).join('')}
      <div class="item"><span>累计流水</span><b>${data.items.reduce((s, a) => s + (a.txCount || 0), 0)} 笔</b><small>全部账户累计</small></div>
    </div>

    <div class="account-grid" id="accountGrid">
      ${data.items.length ? data.items.map((a) => `
        <article class="account-card" data-account="${a.id}">
          <div class="a-actions">
            <button class="icon-btn" data-edit="${a.id}" title="编辑">${icon('edit', 14)}</button>
            <button class="icon-btn danger" data-del="${a.id}" title="删除">${icon('trash', 14)}</button>
          </div>
          <div class="a-top">
            <span class="a-ico" style="background:${a.color}1c">${esc(a.icon)}</span>
            <div><b>${esc(a.name)}</b><div class="a-type">${TYPE_LABEL[a.type] || a.type}</div></div>
          </div>
          <div class="a-balance" style="color:${a.balance < 0 ? 'var(--expense)' : 'inherit'}">${money(a.balance)}</div>
          <div class="a-meta">
            <span>${a.txCount} 笔流水</span>
            <span>收入 ${money(a.totalIncome)}</span>
            <span>支出 ${money(a.totalExpense)}</span>
          </div>
        </article>`).join('') : emptyState('还没有账户，先建一个现金账户吧', '👛')}
    </div>

    <section class="card" style="margin-top:18px">
      <div class="card-head"><div><div class="card-title">账户说明</div><div class="card-sub">账户余额会随记账自动增减</div></div></div>
      <div class="card-body">
        <p class="hint" style="line-height:1.9">
          新建账户可设置初始余额；记账时选择账户，系统会按收入 / 支出自动调整余额。
          编辑账户时直接修改余额可用于「对账」，删除账户会连同其流水一起移除（需要二次确认）。
          点击账户卡片可以查看该账户的全部流水。
        </p>
      </div>
    </section>`;

  const refresh = () => ctx.refresh();
  $('#accAdd').addEventListener('click', () => openAccountModal({ onSaved: refresh }));

  $$('[data-edit]', root).forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const account = data.items.find((a) => a.id === Number(btn.dataset.edit));
      openAccountModal({ account, onSaved: refresh });
    });
  });

  $$('[data-del]', root).forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const account = data.items.find((a) => a.id === Number(btn.dataset.del));
      const extra = account.txCount > 0 ? `该账户下有 ${account.txCount} 笔流水，会一并删除。` : '';
      const ok = await confirmDialog({
        title: `删除「${account.name}」？`,
        message: `${extra}此操作不可撤销。`,
        confirmText: '删除账户',
        danger: true
      });
      if (!ok) return;
      try {
        await api.del(`/accounts/${account.id}${account.txCount > 0 ? '?force=1' : ''}`);
        await store.loadMeta();
        toast('账户已删除');
        refresh();
      } catch (err) { toast(err.message, 'error'); }
    });
  });

  $$('.account-card', root).forEach((card) => {
    card.addEventListener('click', () => ctx.go('transactions', `accountId=${card.dataset.account}`));
  });
}