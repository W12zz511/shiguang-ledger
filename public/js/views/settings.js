/* 设置：资料、主题、通知、汇率、导入导出、本地备份、安全 */
import { api, session } from '../api.js';
import { store } from '../store.js';
import {
  $, $$, esc, icon, toast, confirmDialog, applyTheme, ensureNotifyPermission,
  fileToText, downloadText, fmtMoney, todayStr, openModal, closeModal
} from '../ui.js';

const BACKUP_KEY = 'sg.backups';
const money = (n) => fmtMoney(n, store.currency);

function readBackups() {
  try {
    const list = JSON.parse(localStorage.getItem(BACKUP_KEY) || '[]');
    return Array.isArray(list) ? list : [];
  } catch { return []; }
}

function writeBackups(list) {
  try {
    localStorage.setItem(BACKUP_KEY, JSON.stringify(list));
    return true;
  } catch (err) {
    toast('localStorage 空间不足，请先删除旧快照', 'error');
    return false;
  }
}

const fmtSize = (bytes) => bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(2)} MB` : `${(bytes / 1024).toFixed(1)} KB`;

export async function render(root, ctx) {
  const user = store.user;
  const permission = 'Notification' in window ? Notification.permission : 'unsupported';
  const backups = readBackups();
  const storageUsed = Object.keys(localStorage)
    .filter((k) => k.startsWith('sg.'))
    .reduce((sum, k) => sum + (localStorage.getItem(k)?.length || 0) * 2, 0);

  root.innerHTML = `
    <div class="page-head">
      <div><h2>偏好与数据</h2><p>偏好、数据与工具都在这里。所有数据默认保存在本机的 SQLite 中。</p></div>
      <div class="page-actions"><span class="chip chip-brand">v1.0.0</span></div>
    </div>

    <div class="grid grid-2" style="align-items:start">
      <div class="stack">
        <section class="card card-pad">
          <div class="card-title" style="margin-bottom:4px">个人资料</div>
          <p class="card-sub" style="margin-bottom:14px">用户名 ${esc(user.username)} · 加入于 ${(user.createdAt || '').slice(0, 10)}</p>
          <div class="field" style="margin-bottom:12px">
            <label>邮箱</label>
            <input class="input" id="setEmail" value="${esc(user.email || '')}" placeholder="用于找回账号（选填）">
          </div>
          <div class="field" style="margin-bottom:16px">
            <label>默认币种</label>
            <select class="select" id="setCurrency">
              ${[['CNY', '人民币 ¥'], ['USD', '美元 $'], ['EUR', '欧元 €'], ['JPY', '日元 ¥'], ['HKD', '港币 HK$'], ['GBP', '英镑 £']]
      .map(([v, t]) => `<option value="${v}" ${user.currency === v ? 'selected' : ''}>${t}</option>`).join('')}
            </select>
          </div>
          <button class="btn btn-primary" id="saveProfile">保存资料</button>
        </section>

        <section class="card card-pad">
          <div class="card-title" style="margin-bottom:12px">外观主题</div>
          <div class="setting-row" style="padding-top:0">
            <div class="s-main"><b>界面模式</b><p>深色模式会同步保存到账号与 localStorage</p></div>
            <div class="theme-toggle" id="themeToggle">
              <button data-theme="light" class="${document.documentElement.dataset.theme === 'light' ? 'active' : ''}">浅色</button>
              <button data-theme="dark" class="${document.documentElement.dataset.theme === 'dark' ? 'active' : ''}">深色</button>
            </div>
          </div>
          <div class="setting-row">
            <div class="s-main"><b>桌面通知</b><p>${permission === 'granted' ? '已开启，可在预算超支时提醒' : permission === 'denied' ? '已被浏览器拒绝，可在站点设置中恢复' : '未开启，点击右侧按钮授权'}</p></div>
            <button class="btn btn-sm" id="notifyBtn" ${permission === 'granted' ? 'disabled' : ''}>${permission === 'granted' ? '已开启' : '开启通知'}</button>
          </div>
        </section>

        <section class="card card-pad">
          <div class="card-title" style="margin-bottom:12px">汇率换算 <span class="chip" style="margin-left:6px">可选 API</span></div>
          <div class="rate-box">
            <div class="field"><label>金额（人民币）</label><input class="input" id="rateAmount" type="number" value="100" min="0"></div>
            <div style="padding-bottom:12px;color:var(--faint)">→</div>
            <div class="field"><label>目标币种</label><select class="select" id="rateTarget"></select></div>
          </div>
          <div class="rate-result" id="rateResult">正在获取汇率…</div>
          <div class="rate-source" id="rateSource">优先调用在线接口，失败时自动使用内置汇率</div>
        </section>
      </div>

      <div class="stack">
        <section class="card card-pad">
          <div class="card-title" style="margin-bottom:6px">导出与导入</div>
          <p class="card-sub" style="margin-bottom:14px">JSON 适合完整备份，CSV 可以用 Excel 直接打开。</p>
          <div class="row" style="flex-wrap:wrap;margin-bottom:16px">
            <button class="btn" id="exportJson">${icon('download')} 导出全部 JSON</button>
            <button class="btn" id="exportCsv">${icon('download')} 导出全部 CSV</button>
          </div>
          <div class="drop-zone" id="dropZone">
            <div class="big">📥</div>
            <b>点击或拖拽文件到这里导入</b>
            <div class="hint" style="margin-top:6px">支持 .json / .csv，导入为合并模式，重复数据请先清空</div>
            <input type="file" id="importFile" accept=".json,.csv" hidden>
          </div>
        </section>

        <section class="card card-pad">
          <div class="row-between" style="margin-bottom:8px">
            <div><div class="card-title">本地快照（localStorage）</div>
              <p class="card-sub">已用 ${fmtSize(storageUsed)} · ${backups.length} 个快照</p></div>
            <button class="btn btn-sm btn-primary" id="saveBackup">${icon('copy', 14)} 立即备份</button>
          </div>
          <div class="backup-list" id="backupList"></div>
          <p class="hint" style="margin-top:10px">快照保存在浏览器 localStorage 中，换浏览器不会同步；恢复时采用合并导入。</p>
        </section>

        <section class="card card-pad">
          <div class="card-title" style="margin-bottom:12px">账号安全</div>
          <div class="form-grid">
            <div class="field"><label>原密码</label><input class="input" type="password" id="oldPwd" autocomplete="current-password"></div>
            <div class="field"><label>新密码</label><input class="input" type="password" id="newPwd" autocomplete="new-password"></div>
          </div>
          <div class="row" style="margin-top:12px">
            <button class="btn" id="changePwd">修改密码</button>
            <button class="btn btn-ghost" id="logoutBtn">退出登录</button>
          </div>
        </section>

        <section class="card card-pad" style="border-color:color-mix(in srgb, var(--danger) 30%, var(--line))">
          <div class="card-title" style="margin-bottom:6px;color:var(--danger)">危险操作</div>
          <p class="card-sub" style="margin-bottom:12px">清空当前账号的全部流水、预算与定期账单，账户与分类保留。</p>
          <button class="btn btn-danger" id="wipeBtn">清空所有账单</button>
        </section>
      </div>
    </div>

    <section class="card card-pad" style="margin-top:16px">
      <div class="row-between" style="flex-wrap:wrap;gap:12px">
        <div>
          <div class="card-title">关于拾光账本</div>
          <p class="card-sub">HTML5 + CSS3 + 原生 JavaScript（ES Modules）+ Express + SQLite · 7 张关联表 · RESTful API</p>
        </div>
        <div class="row" style="gap:8px">
          <span class="chip">DOM</span><span class="chip">BOM</span><span class="chip">Canvas</span><span class="chip">Fetch</span><span class="chip">Notification</span><span class="chip">localStorage</span>
        </div>
      </div>
    </section>`;

  renderBackups();
  initRate();

  /* ---------------- 资料 ---------------- */
  $('#saveProfile').addEventListener('click', async () => {
    try {
      const { user: next } = await api.patch('/auth/me', {
        email: $('#setEmail').value.trim(),
        currency: $('#setCurrency').value
      });
      store.user = next;
      session.patchUser(next);
      toast('资料已保存');
      ctx.refresh();
    } catch (err) { toast(err.message, 'error'); }
  });

  /* ---------------- 主题 ---------------- */
  $$('#themeToggle button').forEach((btn) => {
    btn.addEventListener('click', async () => {
      applyTheme(btn.dataset.theme);
      $$('#themeToggle button').forEach((b) => b.classList.toggle('active', b === btn));
      store.user.theme = btn.dataset.theme;
      try { await api.patch('/auth/me', { theme: btn.dataset.theme }); } catch { /* ignore */ }
      toast('主题已切换');
    });
  });

  /* ---------------- 通知 ---------------- */
  $('#notifyBtn').addEventListener('click', async () => {
    const result = await ensureNotifyPermission();
    if (result === 'granted') {
      new Notification('拾光账本', { body: '通知已开启，预算超支时会提醒你' });
      toast('通知已开启');
      ctx.refresh();
    } else if (result === 'denied') {
      toast('通知被拒绝，请到浏览器站点设置中允许', 'error');
    } else if (result === 'unsupported') {
      toast('当前浏览器不支持桌面通知', 'info');
    }
  });

  /* ---------------- 汇率 ---------------- */
  async function initRate() {
    const target = $('#rateTarget');
    try {
      const data = await api.get('/rates?base=CNY&symbols=USD,EUR,JPY,HKD,GBP,KRW,THB,SGD');
      const labels = { USD: '美元 USD', EUR: '欧元 EUR', JPY: '日元 JPY', HKD: '港币 HKD', GBP: '英镑 GBP', KRW: '韩元 KRW', THB: '泰铢 THB', SGD: '新加坡元 SGD' };
      target.innerHTML = Object.keys(data.rates).map((code) =>
        `<option value="${code}">${labels[code] || code}</option>`).join('');
      $('#rateSource').textContent = `${data.note} · 更新于 ${new Date(data.updatedAt).toLocaleString('zh-CN')}`;
      const convert = () => {
        const amount = Number($('#rateAmount').value) || 0;
        const rate = data.rates[target.value];
        $('#rateResult').textContent = rate
          ? `${money(amount)} ≈ ${(amount * rate).toFixed(2)} ${target.value}`
          : '暂不支持该币种';
      };
      target.addEventListener('change', convert);
      $('#rateAmount').addEventListener('input', convert);
      convert();
    } catch (err) {
      $('#rateResult').textContent = '汇率服务暂不可用';
      $('#rateSource').textContent = err.message;
    }
  }

  /* ---------------- 导出 / 导入 ---------------- */
  $('#exportJson').addEventListener('click', () => {
    api.download('/data/export?format=json', `拾光账本-全部-${todayStr()}.json`)
      .then(() => toast('JSON 已开始下载')).catch((e) => toast(e.message, 'error'));
  });
  $('#exportCsv').addEventListener('click', () => {
    api.download('/data/export?format=csv', `拾光账本-全部-${todayStr()}.csv`)
      .then(() => toast('CSV 已开始下载')).catch((e) => toast(e.message, 'error'));
  });

  const drop = $('#dropZone');
  const fileInput = $('#importFile');
  drop.addEventListener('click', () => fileInput.click());
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('dragover'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('dragover'));
  drop.addEventListener('drop', (e) => {
    e.preventDefault();
    drop.classList.remove('dragover');
    if (e.dataTransfer.files[0]) importFile(e.dataTransfer.files[0]);
  });
  fileInput.addEventListener('change', () => {
    if (fileInput.files[0]) importFile(fileInput.files[0]);
    fileInput.value = '';
  });

  async function importFile(file) {
    const isCsv = /\.csv$/i.test(file.name);
    if (!/\.(json|csv)$/i.test(file.name)) {
      toast('只支持 .json 或 .csv 文件', 'error');
      return;
    }
    try {
      const text = await fileToText(file);
      const res = await api.post('/data/import', { format: isCsv ? 'csv' : 'json', data: text });
      await store.loadMeta();
      toast(`导入完成：${res.result.transactions} 笔账单${res.result.skipped ? `，跳过 ${res.result.skipped} 行` : ''}`);
      ctx.refresh();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  /* ---------------- 本地备份 ---------------- */
  function renderBackups() {
    const list = readBackups();
    const box = $('#backupList');
    if (!list.length) {
      box.innerHTML = '<p class="hint" style="padding:10px 0">还没有本地快照，点击「立即备份」生成第一份。</p>';
      return;
    }
    box.innerHTML = list.map((b) => `
      <div class="backup-item" data-id="${b.id}">
        <span class="ico" style="font-size:18px">🗄️</span>
        <div style="min-width:0"><b>${esc(b.label)}</b>
          <span>${new Date(b.createdAt).toLocaleString('zh-CN')} · ${fmtSize(b.size)} · ${b.count} 笔</span></div>
        <div class="row-actions">
          <button class="icon-btn" data-restore="${b.id}" title="恢复到服务器">${icon('upload', 14)}</button>
          <button class="icon-btn" data-download="${b.id}" title="下载文件">${icon('download', 14)}</button>
          <button class="icon-btn danger" data-remove="${b.id}" title="删除快照">${icon('trash', 14)}</button>
        </div>
      </div>`).join('');
    refreshStorageHint();
  }

  function refreshStorageHint() {
    const used = Object.keys(localStorage).filter((k) => k.startsWith('sg.'))
      .reduce((sum, k) => sum + (localStorage.getItem(k)?.length || 0) * 2, 0);
    const sub = $('.card-sub', $('#backupList').closest('.card'));
    if (sub) sub.textContent = `已用 ${fmtSize(used)} · ${readBackups().length} 个快照`;
  }

  $('#saveBackup').addEventListener('click', async () => {
    try {
      const { snapshot, createdAt } = await api.get('/data/backup');
      const list = readBackups();
      const size = new Blob([JSON.stringify(snapshot)]).size;
      list.unshift({
        id: Date.now(),
        label: `快照 · ${new Date().toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}`,
        createdAt,
        size,
        count: snapshot.transactions.length,
        snapshot
      });
      while (list.length > 5) list.pop();
      if (writeBackups(list)) {
        toast('已备份到 localStorage');
        renderBackups();
      }
    } catch (err) { toast(err.message, 'error'); }
  });

  $('#backupList').addEventListener('click', async (e) => {
    const restoreBtn = e.target.closest('[data-restore]');
    const downloadBtn = e.target.closest('[data-download]');
    const removeBtn = e.target.closest('[data-remove]');
    if (!restoreBtn && !downloadBtn && !removeBtn) return;
    const id = Number(restoreBtn?.dataset.restore || downloadBtn?.dataset.download || removeBtn?.dataset.remove);
    const list = readBackups();
    const backup = list.find((b) => b.id === id);
    if (!backup) return;

    if (downloadBtn) {
      downloadText(JSON.stringify(backup.snapshot, null, 2), `拾光账本-快照-${id}.json`);
      return;
    }
    if (removeBtn) {
      if (!await confirmDialog({ title: '删除这份快照？', message: '只删除浏览器本地副本，不影响服务器数据。', confirmText: '删除', danger: true })) return;
      writeBackups(list.filter((b) => b.id !== id));
      renderBackups();
      return;
    }
    const ok = await confirmDialog({
      title: '恢复这份快照？',
      message: `将把 ${backup.count} 笔账单合并导入当前账号，可能与现有数据重复。`,
      confirmText: '合并导入'
    });
    if (!ok) return;
    try {
      const res = await api.post('/data/import', { format: 'json', data: backup.snapshot });
      await store.loadMeta();
      toast(`已恢复 ${res.result.transactions} 笔账单`);
      ctx.refresh();
    } catch (err) { toast(err.message, 'error'); }
  });

  /* ---------------- 密码 / 退出 ---------------- */
  $('#changePwd').addEventListener('click', async () => {
    const oldPassword = $('#oldPwd').value;
    const newPassword = $('#newPwd').value;
    if (!oldPassword || newPassword.length < 6) {
      toast('请填写原密码，新密码至少 6 位', 'error');
      return;
    }
    try {
      await api.post('/auth/password', { oldPassword, newPassword });
      $('#oldPwd').value = '';
      $('#newPwd').value = '';
      toast('密码已更新');
    } catch (err) { toast(err.message, 'error'); }
  });

  $('#logoutBtn').addEventListener('click', () => {
    session.clear();
    location.href = '/index.html';
  });

  /* ---------------- 危险区 ---------------- */
  $('#wipeBtn').addEventListener('click', () => {
    const body = document.createElement('div');
    body.innerHTML = `<p class="hint" style="line-height:1.8;margin-bottom:12px">
      将删除全部流水、预算与定期账单，并把账户余额清零。请输入 <b>DELETE</b> 确认。</p>
      <input class="input" id="wipeConfirm" placeholder="DELETE">`;
    const cancel = document.createElement('button');
    cancel.className = 'btn btn-ghost';
    cancel.textContent = '取消';
    cancel.onclick = closeModal;
    const ok = document.createElement('button');
    ok.className = 'btn btn-danger';
    ok.textContent = '确认清空';
    ok.onclick = async () => {
      if (body.querySelector('#wipeConfirm').value !== 'DELETE') {
        toast('请输入 DELETE 确认', 'error');
        return;
      }
      try {
        await api.post('/data/wipe', { confirm: 'DELETE' });
        await store.loadMeta();
        closeModal();
        toast('数据已清空');
        ctx.refresh();
      } catch (err) { toast(err.message, 'error'); }
    };
    openModal({ title: '清空所有账单', body, footer: [cancel, ok] });
  });
}