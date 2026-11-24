/* 复用表单弹窗：记账、账户、分类、预算、定期账单 */
import { api } from './api.js';
import { store } from './store.js';
import {
  $, el, icon, openModal, closeModal, toast, fmtMoney, todayStr, esc
} from './ui.js';

const EMOJIS = [
  '🍜', '🍚', '🍔', '☕', '🍰', '🛒', '👕', '💄', '🏠', '💡', '🚇', '🚌', '🚗', '⛽',
  '🎮', '🎬', '🎵', '✈️', '🏥', '💊', '📚', '💻', '📱', '🎁', '🧧', '💰', '🏆', '📈',
  '💼', '🪙', '🐱', '👶', '🎓', '🧾', '💳', '🏋️', '🎨', '🌱', '🍎', '🧴', '🛠️', '🎫'
];
const COLORS = [
  '#f97316', '#ef4444', '#ec4899', '#8b5cf6', '#6366f1', '#3b82f6', '#06b6d4',
  '#14b8a6', '#10b981', '#84cc16', '#eab308', '#f59e0b', '#f43f5e', '#64748b',
  '#0f766e', '#d9692f'
];

const money = (n) => fmtMoney(n, store.currency);

function footerButtons(saveText = '保存') {
  const cancel = el('button', { class: 'btn btn-ghost', text: '取消' });
  const save = el('button', { class: 'btn btn-primary', text: saveText });
  cancel.addEventListener('click', () => closeModal());
  return { cancel, save };
}

function iconPicker(selected = '🏷️') {
  const wrap = el('div', { class: 'icon-picker' });
  EMOJIS.forEach((emoji) => {
    const btn = el('button', {
      type: 'button', class: `icon-opt ${emoji === selected ? 'active' : ''}`, text: emoji
    });
    btn.dataset.icon = emoji;
    btn.addEventListener('click', () => {
      wrap.querySelectorAll('.icon-opt').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
    });
    wrap.append(btn);
  });
  return wrap;
}

const pickedIcon = (wrap) => wrap.querySelector('.icon-opt.active')?.textContent || '🏷️';

function colorPicker(selected = COLORS[0]) {
  const wrap = el('div', { class: 'color-dots' });
  COLORS.forEach((color) => {
    const btn = el('button', { type: 'button', class: `color-dot ${color === selected ? 'active' : ''}` });
    btn.style.background = color;
    btn.dataset.color = color;
    btn.addEventListener('click', () => {
      wrap.querySelectorAll('.color-dot').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
    });
    wrap.append(btn);
  });
  return wrap;
}

const pickedColor = (wrap) => wrap.querySelector('.color-dot.active')?.dataset.color || COLORS[0];

/* ------------------------------- 记账 ------------------------------- */
export function openTxModal({ tx = null, type, date, onSaved } = {}) {
  let currentType = tx?.type || type || 'expense';
  let selectedCategory = tx?.categoryId || null;
  let selectedIcon = '';

  const form = el('div', { class: 'tx-form' });
  form.innerHTML = `
    <div class="type-tabs tx-type-tabs">
      <button type="button" data-type="expense" class="${currentType === 'expense' ? 'active' : ''}">支出</button>
      <button type="button" data-type="income" class="${currentType === 'income' ? 'active' : ''}">收入</button>
    </div>
    <div class="amount-field">
      <span class="currency">¥</span>
      <input id="txAmount" class="amount-input" type="number" min="0" step="0.01" inputmode="decimal"
             placeholder="0.00" value="${tx ? tx.amount : ''}" aria-label="金额">
    </div>
    <div class="form-error error-text" id="txError"></div>
    <div class="field">
      <label>选择分类</label>
      <div class="cat-picker" id="catPicker"></div>
    </div>
    <div class="form-grid">
      <div class="field">
        <label>账户</label>
        <select class="select" id="txAccount">
          ${store.accounts.map((a) => `<option value="${a.id}" ${tx?.accountId === a.id ? 'selected' : ''}>${esc(a.icon)} ${esc(a.name)}</option>`).join('')}
        </select>
      </div>
      <div class="field">
        <label>日期</label>
        <input class="input" type="date" id="txDate" value="${tx?.occurredAt || date || todayStr()}" max="2099-12-31">
      </div>
    </div>
    <div class="field">
      <label>备注</label>
      <input class="input" id="txNote" maxlength="60" placeholder="这笔钱花在哪里？（选填）" value="${esc(tx?.note || '')}">
    </div>`;

  const picker = $('#catPicker', form);
  const errorEl = $('#txError', form);

  function renderCategories() {
    const list = store.categoriesOf(currentType);
    if (!list.length) {
      picker.innerHTML = `<p class="hint">还没有${currentType === 'expense' ? '支出' : '收入'}分类，请先到「分类管理」添加</p>`;
      return;
    }
    if (!selectedCategory || !list.some((c) => c.id === selectedCategory)) {
      selectedCategory = list[0].id;
    }
    picker.innerHTML = list.map((c) => `
      <button type="button" class="cat-pick ${c.id === selectedCategory ? 'active' : ''}" data-id="${c.id}">
        <span class="ico" style="background:${c.color}1f;color:${c.color}">${esc(c.icon)}</span>
        <span>${esc(c.name)}</span>
      </button>`).join('');
    picker.querySelectorAll('.cat-pick').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedCategory = Number(btn.dataset.id);
        picker.querySelectorAll('.cat-pick').forEach((b) => b.classList.toggle('active', b === btn));
      });
    });
  }

  form.querySelectorAll('.tx-type-tabs button').forEach((btn) => {
    btn.addEventListener('click', () => {
      currentType = btn.dataset.type;
      form.querySelectorAll('.tx-type-tabs button').forEach((b) => b.classList.toggle('active', b === btn));
      selectedCategory = null;
      renderCategories();
    });
  });
  renderCategories();

  const { cancel, save } = footerButtons(tx ? '保存修改' : '记一笔');
  save.addEventListener('click', async () => {
    const amount = Number($('#txAmount', form).value);
    if (!Number.isFinite(amount) || amount <= 0) {
      errorEl.textContent = '请输入大于 0 的金额';
      $('#txAmount', form).focus();
      return;
    }
    if (!selectedCategory) {
      errorEl.textContent = '请选择一个分类';
      return;
    }
    const payload = {
      amount: Math.round(amount * 100) / 100,
      categoryId: selectedCategory,
      accountId: Number($('#txAccount', form).value),
      occurredAt: $('#txDate', form).value,
      note: $('#txNote', form).value.trim(),
      type: currentType
    };
    save.disabled = true;
    save.textContent = '保存中…';
    try {
      if (tx) await api.patch(`/transactions/${tx.id}`, payload);
      else await api.post('/transactions', payload);
      await store.loadMeta();
      closeModal();
      toast(tx ? '账单已更新' : `已记一笔 ${money(payload.amount)}`);
      onSaved?.();
    } catch (err) {
      errorEl.textContent = err.message;
      save.disabled = false;
      save.textContent = tx ? '保存修改' : '记一笔';
    }
  });

  openModal({
    title: tx ? '编辑账单' : '记一笔',
    subtitle: tx ? '修改后账户余额会同步调整' : '记录当下的每一笔，月底感谢自己',
    body: form,
    footer: [cancel, save]
  });
  setTimeout(() => $('#txAmount', form)?.focus(), 80);
}

/* ------------------------------- 账户 ------------------------------- */
export function openAccountModal({ account = null, onSaved } = {}) {
  const form = el('div', { class: 'stack' });
  form.innerHTML = `
    <div class="field"><label>账户名称</label>
      <input class="input" id="accName" maxlength="20" placeholder="例如：招商银行储蓄卡" value="${esc(account?.name || '')}">
    </div>
    <div class="form-grid">
      <div class="field"><label>账户类型</label>
        <select class="select" id="accType">
          ${[['cash', '现金'], ['debit', '银行卡'], ['credit', '信用卡'], ['ewallet', '电子钱包']]
      .map(([v, t]) => `<option value="${v}" ${account?.type === v ? 'selected' : ''}>${t}</option>`).join('')}
        </select>
      </div>
      <div class="field"><label>${account ? '当前余额（可直接修正）' : '初始余额'}</label>
        <input class="input" id="accBalance" type="number" step="0.01" value="${account?.balance ?? 0}">
      </div>
    </div>
    <div class="field"><label>图标</label><div id="accIcons"></div></div>
    <div class="field"><label>颜色</label><div id="accColors"></div></div>
    <div class="error-text" id="accError"></div>`;

  const icons = iconPicker(account?.icon || '💳');
  const colors = colorPicker(account?.color || '#3b82f6');
  $('#accIcons', form).append(icons);
  $('#accColors', form).append(colors);

  const { cancel, save } = footerButtons(account ? '保存' : '创建账户');
  save.addEventListener('click', async () => {
    const name = $('#accName', form).value.trim();
    if (!name) { $('#accError', form).textContent = '请填写账户名称'; return; }
    const payload = {
      name,
      type: $('#accType', form).value,
      balance: Number($('#accBalance', form).value) || 0,
      icon: pickedIcon(icons),
      color: pickedColor(colors)
    };
    save.disabled = true;
    try {
      if (account) await api.patch(`/accounts/${account.id}`, payload);
      else await api.post('/accounts', payload);
      await store.loadMeta();
      closeModal();
      toast(account ? '账户已更新' : '账户已创建');
      onSaved?.();
    } catch (err) {
      $('#accError', form).textContent = err.message;
      save.disabled = false;
    }
  });

  openModal({ title: account ? '编辑账户' : '新建账户', body: form, footer: [cancel, save] });
}

/* ------------------------------- 分类 ------------------------------- */
export function openCategoryModal({ category = null, type = 'expense', onSaved } = {}) {
  const catType = category?.type || type;
  const form = el('div', { class: 'stack' });
  form.innerHTML = `
    <div class="preview-cat" id="catPreview"></div>
    <div class="field"><label>分类名称</label>
      <input class="input" id="catName" maxlength="12" placeholder="例如：咖啡" value="${esc(category?.name || '')}">
    </div>
    <div class="field"><label>收支类型</label>
      <select class="select" id="catType" ${category ? 'disabled' : ''}>
        <option value="expense" ${catType === 'expense' ? 'selected' : ''}>支出分类</option>
        <option value="income" ${catType === 'income' ? 'selected' : ''}>收入分类</option>
      </select>
    </div>
    <div class="field"><label>图标</label><div id="catIcons"></div></div>
    <div class="field"><label>颜色</label><div id="catColors"></div></div>
    <div class="error-text" id="catError"></div>`;

  const icons = iconPicker(category?.icon || '🏷️');
  const colors = colorPicker(category?.color || '#64748b');
  $('#catIcons', form).append(icons);
  $('#catColors', form).append(colors);

  const preview = $('#catPreview', form);
  function updatePreview() {
    const name = $('#catName', form).value.trim() || '新分类';
    preview.innerHTML = `<span class="ico" style="background:${pickedColor(colors)}22;color:${pickedColor(colors)}">${pickedIcon(icons)}</span><b>${esc(name)}</b>`;
  }
  form.addEventListener('click', (e) => {
    if (e.target.closest('.icon-opt, .color-dot')) updatePreview();
  });
  $('#catName', form).addEventListener('input', updatePreview);
  updatePreview();

  const { cancel, save } = footerButtons(category ? '保存' : '添加分类');
  save.addEventListener('click', async () => {
    const name = $('#catName', form).value.trim();
    if (!name) { $('#catError', form).textContent = '请填写分类名称'; return; }
    const payload = { name, icon: pickedIcon(icons), color: pickedColor(colors) };
    save.disabled = true;
    try {
      if (category) await api.patch(`/categories/${category.id}`, payload);
      else await api.post('/categories', { ...payload, type: $('#catType', form).value });
      await store.loadMeta();
      closeModal();
      toast(category ? '分类已更新' : '分类已添加');
      onSaved?.();
    } catch (err) {
      $('#catError', form).textContent = err.message;
      save.disabled = false;
    }
  });

  openModal({ title: category ? '编辑分类' : '新建分类', body: form, footer: [cancel, save] });
}

/* ------------------------------- 预算 ------------------------------- */
export function openBudgetModal({ budget = null, year, month, onSaved } = {}) {
  const isTotal = budget?.categoryId === 0;
  const form = el('div', { class: 'stack' });
  form.innerHTML = `
    <div class="field"><label>预算对象</label>
      <select class="select" id="budCategory" ${budget ? 'disabled' : ''}>
        <option value="0" ${isTotal || !budget ? 'selected' : ''}>🎯 月度总预算</option>
        ${store.expenseCategories.map((c) => `<option value="${c.id}" ${budget?.categoryId === c.id ? 'selected' : ''}>${esc(c.icon)} ${esc(c.name)}</option>`).join('')}
      </select>
    </div>
    <div class="field"><label>预算金额（${year} 年 ${month} 月）</label>
      <input class="input" id="budAmount" type="number" min="1" step="1" placeholder="0" value="${budget?.amount ?? ''}">
    </div>
    <div class="suggest-box" id="budSuggest"><span class="hint">正在加载最近三个月的支出参考…</span></div>
    <div class="error-text" id="budError"></div>`;

  api.get('/budgets/suggest').then((data) => {
    const box = $('#budSuggest', form);
    if (!box) return;
    const top = data.items.slice(0, 6);
    box.innerHTML = top.length
      ? `<div class="tag">近三个月平均支出</div><div class="suggest-chips">${top.map((i) => `
          <button type="button" class="chip" data-cat="${i.id}" data-avg="${i.avg}">
            ${esc(i.icon)} ${esc(i.name)} ${money(i.avg)}
          </button>`).join('')}</div>`
      : '<span class="hint">暂无历史数据，先记几笔再来设置预算吧</span>';
    box.querySelectorAll('[data-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        $('#budCategory', form).value = btn.dataset.cat;
        $('#budAmount', form).value = Math.ceil(Number(btn.dataset.avg) / 10) * 10;
      });
    });
  }).catch(() => {});

  const { cancel, save } = footerButtons(budget ? '保存' : '设置预算');
  save.addEventListener('click', async () => {
    const amount = Number($('#budAmount', form).value);
    if (!Number.isFinite(amount) || amount <= 0) {
      $('#budError', form).textContent = '请输入大于 0 的预算金额';
      return;
    }
    save.disabled = true;
    try {
      if (budget) await api.patch(`/budgets/${budget.id}`, { amount });
      else await api.post('/budgets', {
        categoryId: Number($('#budCategory', form).value), amount, year, month
      });
      closeModal();
      toast('预算已保存');
      onSaved?.();
    } catch (err) {
      $('#budError', form).textContent = err.message;
      save.disabled = false;
    }
  });

  openModal({
    title: budget ? '调整预算' : '设置预算',
    subtitle: '预算会在每月 1 日自动沿用新的月份，超支时浏览器会提醒你',
    body: form,
    footer: [cancel, save]
  });
}

/* ------------------------------- 定期账单 ------------------------------- */
export function openRecurringModal({ bill = null, onSaved } = {}) {
  let currentType = bill?.type || 'expense';
  let selectedCategory = bill?.categoryId || null;
  const form = el('div', { class: 'stack' });
  form.innerHTML = `
    <div class="field"><label>账单名称</label>
      <input class="input" id="recName" maxlength="20" placeholder="例如：房租 / 视频会员" value="${esc(bill?.name || '')}">
    </div>
    <div class="type-tabs" id="recType">
      <button type="button" data-type="expense" class="${currentType === 'expense' ? 'active' : ''}">支出</button>
      <button type="button" data-type="income" class="${currentType === 'income' ? 'active' : ''}">收入</button>
    </div>
    <div class="form-grid">
      <div class="field"><label>金额</label><input class="input" id="recAmount" type="number" min="0" step="0.01" value="${bill?.amount ?? ''}"></div>
      <div class="field"><label>周期</label>
        <select class="select" id="recFreq">
          <option value="monthly" ${bill?.frequency === 'monthly' ? 'selected' : ''}>每月</option>
          <option value="weekly" ${bill?.frequency === 'weekly' ? 'selected' : ''}>每周</option>
          <option value="yearly" ${bill?.frequency === 'yearly' ? 'selected' : ''}>每年</option>
        </select>
      </div>
    </div>
    <div class="form-grid">
      <div class="field"><label>分类</label><select class="select" id="recCategory"></select></div>
      <div class="field"><label>账户</label><select class="select" id="recAccount">
        ${store.accounts.map((a) => `<option value="${a.id}" ${bill?.accountId === a.id ? 'selected' : ''}>${esc(a.icon)} ${esc(a.name)}</option>`).join('')}
      </select></div>
    </div>
    <div class="field"><label>下次入账日期</label><input class="input" type="date" id="recNext" value="${bill?.nextRun || todayStr()}"></div>
    <div class="setting-row" style="padding:6px 0;border:0">
      <div class="s-main"><b>到期自动入账</b><p>服务端每 60 秒扫描一次到期账单</p></div>
      <button type="button" class="switch" id="recAuto" role="switch" aria-checked="${bill ? bill.autoPost === 1 : true}"></button>
    </div>
    <div class="error-text" id="recError"></div>`;

  function renderCategories() {
    const select = $('#recCategory', form);
    const list = store.categoriesOf(currentType);
    if (!list.some((c) => c.id === selectedCategory)) selectedCategory = list[0]?.id;
    select.innerHTML = list.map((c) => `<option value="${c.id}" ${c.id === selectedCategory ? 'selected' : ''}>${esc(c.icon)} ${esc(c.name)}</option>`).join('');
  }
  renderCategories();

  form.querySelectorAll('#recType button').forEach((btn) => {
    btn.addEventListener('click', () => {
      currentType = btn.dataset.type;
      form.querySelectorAll('#recType button').forEach((b) => b.classList.toggle('active', b === btn));
      selectedCategory = null;
      renderCategories();
    });
  });

  const auto = $('#recAuto', form);
  auto.addEventListener('click', () => {
    auto.setAttribute('aria-checked', String(auto.getAttribute('aria-checked') !== 'true'));
  });

  const { cancel, save } = footerButtons(bill ? '保存' : '创建账单');
  save.addEventListener('click', async () => {
    const name = $('#recName', form).value.trim();
    const amount = Number($('#recAmount', form).value);
    if (!name) { $('#recError', form).textContent = '请填写账单名称'; return; }
    if (!Number.isFinite(amount) || amount <= 0) { $('#recError', form).textContent = '请输入正确的金额'; return; }
    const payload = {
      name, amount, type: currentType,
      categoryId: Number($('#recCategory', form).value),
      accountId: Number($('#recAccount', form).value),
      frequency: $('#recFreq', form).value,
      nextRun: $('#recNext', form).value,
      autoPost: auto.getAttribute('aria-checked') === 'true',
      enabled: true
    };
    save.disabled = true;
    try {
      if (bill) await api.patch(`/recurring/${bill.id}`, payload);
      else await api.post('/recurring', payload);
      closeModal();
      toast(bill ? '定期账单已更新' : '定期账单已创建');
      onSaved?.();
    } catch (err) {
      $('#recError', form).textContent = err.message;
      save.disabled = false;
    }
  });

  openModal({
    title: bill ? '编辑定期账单' : '新建定期账单',
    subtitle: '房租、会员、工资……固定收支交给系统自动记',
    body: form,
    footer: [cancel, save]
  });
}