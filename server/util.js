'use strict';

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** 包装异步路由，把异常交给统一错误处理中间件 */
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const fail = (status, message) => {
  throw new ApiError(status, message);
};

const pad = (n) => String(n).padStart(2, '0');

function isValidDate(str) {
  return typeof str === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(str) &&
    !Number.isNaN(new Date(`${str}T00:00:00`).getTime());
}

function monthRange(year, month) {
  const y = Number(year);
  const m = Number(month);
  if (!Number.isInteger(y) || y < 1970 || y > 3000 || !Number.isInteger(m) || m < 1 || m > 12) {
    fail(400, '年月参数不合法');
  }
  const start = `${y}-${pad(m)}-01`;
  const end = `${y}-${pad(m)}-${pad(new Date(y, m, 0).getDate())}`;
  return { year: y, month: m, start, end, days: new Date(y, m, 0).getDate() };
}

function toAmount(value, field = '金额') {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) fail(400, `${field}必须是大于 0 的数字`);
  if (n > 1e9) fail(400, `${field}超出合理范围`);
  return Math.round(n * 100) / 100;
}

/** 只接受 #RRGGBB，防止把任意字符串注入内联样式 */
function sanitizeColor(value, fallback = '#64748b') {
  return /^#[0-9a-fA-F]{6}$/.test(String(value || '')) ? String(value) : fallback;
}

function toInt(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

function clampPaging(query) {
  const page = Math.max(1, toInt(query.page, 1));
  const pageSize = Math.min(100, Math.max(1, toInt(query.pageSize, 10)));
  return { page, pageSize, offset: (page - 1) * pageSize };
}

/* ------------------------------- CSV ------------------------------- */
function csvCell(value) {
  const s = value == null ? '' : String(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCSV(headers, rows) {
  const lines = [headers.map(csvCell).join(',')];
  for (const row of rows) lines.push(row.map(csvCell).join(','));
  return `\uFEFF${lines.join('\r\n')}`; // BOM 让 Excel 正确识别 UTF-8
}

/** 支持双引号转义、引号内逗号与换行的 CSV 解析 */
function parseCSV(text) {
  const src = String(text).replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') { cell += '"'; i++; } else { quoted = false; }
      } else cell += ch;
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      row.push(cell); cell = '';
    } else if (ch === '\n') {
      row.push(cell); rows.push(row); row = []; cell = '';
    } else if (ch === '\r') {
      // 忽略，等待 \n
    } else {
      cell += ch;
    }
  }
  if (cell.length || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => String(c).trim() !== ''));
}

module.exports = {
  ApiError, wrap, fail, isValidDate, monthRange, toAmount, toInt,
  clampPaging, toCSV, parseCSV, pad, sanitizeColor
};