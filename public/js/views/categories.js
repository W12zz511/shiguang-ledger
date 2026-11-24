/* 分类管理：图标、颜色、拖拽排序 */
import { api } from '../api.js';
import { store } from '../store.js';
import { $, $$, esc, icon, fmtMoney, confirmDialog, toast, emptyState } from '../ui.js';
import { openCategoryModal } from '../forms.js';

let dragging = null;
let dragType = null;
const money = (n) => fmtMoney(n, store.currency);

export async function render(root, ctx) {
  const { items } = await api.get('/categories');
  const expense = items.filter((c) => c.type === 'expense');
  const income = items.filter((c) => c.type === 'income');

  root.innerHTML = `
    <div class="page-head">
      <div>
        <h2>分类与排序</h2>
        <p>拖动卡片可以调整顺序，分类会同步到记账弹窗与统计图表。</p>
      </div>
      <div class="page-actions">
        <button class="btn" id="catAddExpense">${icon('plus')} 支出分类</button>
        <button class="btn btn-primary" id="catAddIncome">${icon('plus')} 收入分类</button>
      </div>
    </div>

    <div class="alert-banner warn" style="margin-bottom:16px">
      <span class="ico">💡</span>
      <div><b>小提示</b><span class="muted">图标与颜色会直接用于账单列表和饼图；删除带有流水的分类会连带删除那些账单。</span></div>
    </div>

    <div class="cat-columns">
      ${catColumn('expense', '支出分类', expense)}
      ${catColumn('income', '收入分类', income)}
    </div>`;

  function catColumn(type, title, list) {
    return `
      <section class="card">
        <div class="card-head">
          <div><div class="card-title">${title}</div><div class="card-sub">${list.length} 个 · 拖拽排序</div></div>
          <button class="btn btn-ghost btn-sm" data-add="${type}">${icon('plus', 14)} 添加</button>
        </div>
        <div class="card-body" style="padding-top:6px">
          <div class="cat-list" data-type="${type}" data-count="${list.length}">
            ${list.length ? list.map((c) => `
              <div class="cat-item" draggable="true" data-id="${c.id}">
                <span class="ico" style="background:${c.color}1c">${esc(c.icon)}</span>
                <div><b>${esc(c.name)}</b><span>${c.txCount} 笔 · 累计 ${money(c.totalAmount)}</span></div>
                <span class="drag">${icon('list', 15)}</span>
                <div class="row-actions">
                  <button class="icon-btn" data-edit="${c.id}" title="编辑">${icon('edit', 14)}</button>
                  <button class="icon-btn danger" data-del="${c.id}" title="删除">${icon('trash', 14)}</button>
                </div>
              </div>`).join('') : emptyState('还没有分类', '🏷️')}
          </div>
        </div>
      </section>`;
  }

  bindDrag();
  const refresh = () => ctx.refresh();

  $('#catAddExpense').addEventListener('click', () => openCategoryModal({ type: 'expense', onSaved: refresh }));
  $('#catAddIncome').addEventListener('click', () => openCategoryModal({ type: 'income', onSaved: refresh }));
  $$('[data-add]', root).forEach((btn) => btn.addEventListener('click', () => openCategoryModal({ type: btn.dataset.add, onSaved: refresh })));

  $$('[data-edit]', root).forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const category = items.find((c) => c.id === Number(btn.dataset.edit));
      openCategoryModal({ category, onSaved: refresh });
    });
  });

  $$('[data-del]', root).forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const category = items.find((c) => c.id === Number(btn.dataset.del));
      const extra = category.txCount > 0 ? `该分类下有 ${category.txCount} 笔流水，将一并删除。` : '';
      const ok = await confirmDialog({
        title: `删除「${category.name}」？`,
        message: `${extra}删除后不可恢复。`,
        confirmText: '删除分类',
        danger: true
      });
      if (!ok) return;
      try {
        await api.del(`/categories/${category.id}${category.txCount > 0 ? '?force=1' : ''}`);
        await store.loadMeta();
        toast('分类已删除');
        refresh();
      } catch (err) { toast(err.message, 'error'); }
    });
  });
}

function dragAfterElement(container, y) {
  const items = [...container.querySelectorAll('.cat-item:not(.dragging)')];
  return items.reduce((closest, child) => {
    const box = child.getBoundingClientRect();
    const offset = y - box.top - box.height / 2;
    if (offset < 0 && offset > closest.offset) return { offset, element: child };
    return closest;
  }, { offset: Number.NEGATIVE_INFINITY, element: null }).element;
}

function bindDrag() {
  $$('.cat-list').forEach((list) => {
    list.addEventListener('dragstart', (e) => {
      const item = e.target.closest('.cat-item');
      if (!item) return;
      dragging = item;
      dragType = list.dataset.type;
      item.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', item.dataset.id);
    });

    list.addEventListener('dragend', () => {
      dragging?.classList.remove('dragging');
      $$('.cat-item').forEach((i) => i.classList.remove('drag-over'));
      dragging = null;
      dragType = null;
    });

    list.addEventListener('dragover', (e) => {
      if (!dragging || list.dataset.type !== dragType) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      const after = dragAfterElement(list, e.clientY);
      if (after == null) list.append(dragging);
      else list.insertBefore(dragging, after);
    });

    list.addEventListener('drop', async (e) => {
      e.preventDefault();
      if (!dragging) return;
      const ids = $$('.cat-item', list).map((item) => Number(item.dataset.id));
      try {
        await api.put('/categories/order', { ids });
        toast('分类顺序已保存');
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  });
}