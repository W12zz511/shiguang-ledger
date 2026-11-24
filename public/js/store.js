/* 全局状态：用户、账户、分类、当前月份（持久化到 localStorage） */
import { api, session } from './api.js';

const MONTH_KEY = 'sg.month';

function readMonth() {
  try {
    const saved = JSON.parse(localStorage.getItem(MONTH_KEY) || 'null');
    if (saved?.year && saved?.month) return saved;
  } catch { /* ignore */ }
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

export const store = {
  user: null,
  accounts: [],
  categories: [],
  stats: null,
  month: readMonth(),
  _accountMap: new Map(),
  _categoryMap: new Map(),

  async bootstrap() {
    const data = await api.get('/auth/me');
    this.user = data.user;
    this.stats = data.stats;
    session.patchUser(data.user);
    await this.loadMeta();
    return data;
  },

  async loadMeta() {
    const [accounts, categories] = await Promise.all([
      api.get('/accounts'),
      api.get('/categories')
    ]);
    this.accounts = accounts.items;
    this.categories = categories.items;
    this._accountMap = new Map(this.accounts.map((a) => [a.id, a]));
    this._categoryMap = new Map(this.categories.map((c) => [c.id, c]));
    return { accounts, categories };
  },

  setMonth(year, month) {
    this.month = { year: Number(year), month: Number(month) };
    localStorage.setItem(MONTH_KEY, JSON.stringify(this.month));
  },

  get currency() { return this.user?.currency || 'CNY'; },
  get expenseCategories() { return this.categories.filter((c) => c.type === 'expense'); },
  get incomeCategories() { return this.categories.filter((c) => c.type === 'income'); },
  account(id) { return this._accountMap.get(Number(id)); },
  category(id) { return this._categoryMap.get(Number(id)); },
  categoriesOf(type) { return type === 'income' ? this.incomeCategories : this.expenseCategories; }
};

export const MONTH_STORAGE_KEY = MONTH_KEY;