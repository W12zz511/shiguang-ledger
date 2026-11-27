# 拾光账本 · 个人记账与预算管理

> Web 程序设计课程期末小组项目 · 第 17 组  
> HTML5 + CSS3 + 原生 JavaScript（ES Modules）+ Node.js / Express + SQLite

拾光账本是一个「记得住、看得懂、管得住」的个人记账与预算管理系统。前端不使用任何框架与图表库，所有页面、图表、拖拽与动效均由原生 DOM / Canvas 实现；后端提供完整 RESTful API、登录鉴权与 7 张关联表。

**演示账号：`demo` / `123456`**（已内置 约 250 笔近 5 个月流水、4 个账户、16 个分类、5 条预算与 4 条定期账单）

**在线演示（Railway）**：<https://shiguang-ledger-production.up.railway.app>  
已挂载 500MB 持久卷 `/app/data`，重新部署后数据仍在；HTTPS 由 Railway 自动提供。

| 总览 | 账单明细 |
| --- | --- |
| ![总览](docs/screenshots/dashboard.png) | ![账单明细](docs/screenshots/transactions.png) |

| 预算管理 | 统计报表 |
| --- | --- |
| ![预算](docs/screenshots/budgets.png) | ![报表](docs/screenshots/reports.png) |

---

## 目录

- [1. 快速开始](#1-快速开始)
- [2. 功能清单](#2-功能清单)
- [3. 技术栈](#3-技术栈)
- [4. 项目结构](#4-项目结构)
- [5. 数据库设计](#5-数据库设计)
- [6. API 一览](#6-api-一览)
- [7. 关键实现](#7-关键实现)
- [8. 课程知识点对照](#8-课程知识点对照)
- [9. 测试与验收](#9-测试与验收)
- [10. 部署](#10-部署)
- [11. 团队分工](#11-团队分工)
- [12. 交付清单](#12-交付清单)
- [13. 已知限制](#13-已知限制)

---

## 1. 快速开始

### 环境要求

- **Node.js ≥ 24**（项目使用 Node 内置的 `node:sqlite`，无需安装数据库或编译原生模块）
- npm ≥ 10
- 现代浏览器（Chrome / Edge / Firefox / Safari 最新版）

### 本地运行

```bash
# 1. 安装依赖
npm install

# 2. 配置环境变量（可选，不配置则使用默认值）
copy .env.example .env        # Windows
cp .env.example .env          # macOS / Linux

# 3. 初始化演示数据（可选；服务首次启动也会自动创建）
npm run seed

# 4. 启动
npm start
```

打开 <http://localhost:3000>，使用 `demo / 123456` 登录，或点击「一键体验演示账号」。

> `npm run dev` 使用 `node --watch`，修改后端代码后自动重启。  
> 数据库文件默认位于 `data/ledger.db`，首次启动自动建表并写入演示数据。

### npm 脚本

| 命令 | 说明 |
| --- | --- |
| `npm start` | 启动生产服务（默认 3000 端口） |
| `npm run dev` | 开发模式，监听后端文件变化 |
| `npm run seed` | 创建演示账号（已存在则跳过） |
| `npm run reset` | 删除并重建演示账号数据 |
| `npm test` | 后端接口冒烟测试（自动启动独立测试服务与 `data/smoke.db`） |
| `npm run e2e` | 浏览器端到端测试（需先 `npm start`，使用本机 Edge / Chrome） |

---

## 2. 功能清单

共 **20 项**可交互功能，覆盖作业要求的「≥15 个功能 + 完整 CRUD + 动态交互」。

| # | 模块 | 功能 | 实现要点 |
| --- | --- | --- | --- |
| 1 | 账号 | 注册 / 登录 / 退出 | scrypt 加盐哈希 + HMAC 签名 Token |
| 2 | 账号 | 修改资料 / 密码 | 邮箱、默认币种、主题持久化 |
| 3 | 账单 | 新增 / 编辑 / 删除 / 查询 | 事务内同步账户余额，支持分页 |
| 4 | 账单 | 关键词 + 类型 + 分类 + 账户 + 日期 + 金额区间筛选 | 动态 SQL 条件拼接，参数化查询 |
| 5 | 账单 | 今日 / 本月 / 本年快捷统计 | 一键切换日期范围并重算汇总 |
| 6 | 账单 | 打印账单 | `window.print()` + 专用打印样式 |
| 7 | 分类 | 图标 / 颜色自定义 | 42 个 Emoji + 16 色色板 |
| 8 | 分类 | 拖拽排序 | HTML5 Drag & Drop + 批量排序接口 |
| 9 | 账户 | 多账户管理（现金 / 银行卡 / 信用卡 / 电子钱包） | 总资产汇总、余额随记账自动增减 |
| 10 | 账户 | 余额修正（对账） | 编辑账户直接修正余额 |
| 11 | 预算 | 总预算 + 分类预算 | 按自然月独立设置，唯一约束 + upsert |
| 12 | 预算 | 超支 / 预警提醒 | 80% 黄色、100% 红色，Toast + Notification |
| 13 | 预算 | 近三月平均支出建议 | `SUM / 3` 聚合查询 |
| 14 | 图表 | 手写 Canvas 折线 / 环形 / 柱状图 | DPR 适配、入场动画、悬停提示 |
| 15 | 日历 | 月历视图 + 单日明细 | DOM 动态渲染、按支出热度着色 |
| 16 | 定期 | 定期账单自动入账 | 服务端每 60 秒扫描 + 幂等推进日期 |
| 17 | 定期 | 秒级倒计时 / 启用暂停 / 立即入账 | `setInterval` 实时刷新 |
| 18 | 数据 | JSON / CSV 导入导出 | CSV 带 BOM，兼容 Excel；导入自动建分类账户 |
| 19 | 数据 | localStorage 快照备份 / 恢复 / 下载 | 最多保留 5 份，显示占用空间 |
| 20 | 体验 | 深色模式、响应式、快捷键 `Alt + N` | CSS 变量 + 媒体查询 + 键盘事件 |
| 21 | 工具 | 汇率换算（可选在线 API） | 3 秒超时自动降级到内置汇率表 |
| 22 | 安全 | 清空数据二次确认 | 输入 `DELETE` 才可执行 |

其他动态效果：落地页自动轮播、滚动显现、数字计数、骨架屏加载、弹窗、Toast、进度条动画。

---

## 3. 技术栈

**前端**

- HTML5 语义化标签（`header` / `nav` / `main` / `section` / `article` / `footer`）
- CSS3：Grid / Flex、CSS 变量主题、`transition` / `@keyframes`、媒体查询、`color-mix`
- 原生 JavaScript ES Modules（无框架、无构建步骤）
- DOM：动态创建/删除节点、事件委托、表单校验、节点遍历
- BOM：`localStorage`、`Notification`、`setInterval`、`location` / `history`、`window.print`、`scrollTo`
- Canvas 2D 手写图表（折线 / 环形 / 柱状 / 圆环）
- Fetch 封装、异步/并发请求、防抖

**后端**

- Node.js 24 + Express 4
- `node:sqlite`（SQLite 3，WAL 模式、外键约束、事务）
- `node:crypto`：scrypt 密码哈希、HMAC-SHA256 无状态 Token、`timingSafeEqual`
- RESTful API、统一错误处理、CORS、静态资源托管
- 定时任务：`setInterval` 扫描到期定期账单

**工程化**

- 分层目录（routes / views / 公共模块）
- 环境变量 `.env`、`.env.example`
- 自动化测试（API 冒烟 + 浏览器 E2E）
- Docker / docker-compose 部署
- Git 分支规范与提交规范（见 `docs/分工说明.md`）

---

## 4. 项目结构

```text
web/
├─ db/
│  └─ schema.sql              # 7 张表 + 索引 + 资产总览视图
├─ server/
│  ├─ index.js                # Express 入口、中间件、静态资源、定时任务
│  ├─ config.js               # .env 解析与配置
│  ├─ db.js                   # SQLite 连接、建表、Seed、定期账单扫描
│  ├─ auth.js                 # scrypt / HMAC / 鉴权中间件
│  ├─ util.js                 # 参数校验、分页、CSV 解析
│  └─ routes/
│     ├─ auth.js              # 注册、登录、资料、密码
│     ├─ accounts.js          # 账户 CRUD
│     ├─ categories.js        # 分类 CRUD + 拖拽排序
│     ├─ transactions.js      # 账单 CRUD + 组合筛选
│     ├─ budgets.js           # 预算 + 超支计算 + 建议
│     ├─ recurring.js         # 定期账单 + 手动入账
│     ├─ stats.js             # 仪表盘 / 日历 / 报表聚合
│     ├─ data.js              # 导入导出 / 快照 / 清空
│     └─ rates.js             # 汇率代理 + 降级
├─ public/
│  ├─ index.html              # 落地页（轮播、登录注册弹窗）
│  ├─ app.html                # 应用外壳（侧边栏 + 顶栏 + 视图容器）
│  ├─ css/style.css           # 设计系统与全部组件样式
│  ├─ css/extras.css          # 表单、布局补充、移动端修正
│  └─ js/
│     ├─ api.js               # Fetch 封装、Token、驼峰转换、下载
│     ├─ store.js             # 全局状态（用户 / 账户 / 分类 / 月份）
│     ├─ ui.js                # DOM 工具、金额日期格式化、弹窗、Toast、主题
│     ├─ charts.js            # Canvas 图表
│     ├─ forms.js             # 记账 / 账户 / 分类 / 预算 / 定期表单
│     ├─ app.js               # 路由、外壳交互、鉴权
│     ├─ landing.js           # 落地页交互
│     └─ views/               # 9 个页面模块
├─ scripts/
│  ├─ seed.js  reset.js       # 演示数据
│  ├─ smoke.js                # API 冒烟测试
│  ├─ e2e.mjs                 # CDP 浏览器端到端测试
│  └─ probe.mjs               # 页面尺寸/截图探针
├─ docs/                      # 需求、数据库、接口、分工、录屏、PPT、答辩
├─ data/                      # SQLite 数据文件（git 忽略）
├─ Dockerfile
├─ docker-compose.yml
├─ .env.example
└─ README.md
```

---

## 5. 数据库设计

SQLite，共 **7 张表**、1 个视图、9 个索引，全部启用外键约束与级联删除。

```mermaid
erDiagram
    users ||--o{ accounts : "1:N"
    users ||--o{ categories : "1:N"
    users ||--o{ transactions : "1:N"
    users ||--o{ budgets : "1:N"
    users ||--o{ recurring_bills : "1:N"
    users ||--o{ backups : "1:N"
    accounts ||--o{ transactions : "1:N"
    categories ||--o{ transactions : "1:N"
    accounts ||--o{ recurring_bills : "1:N"
    categories ||--o{ recurring_bills : "1:N"

    users {
        INTEGER id PK
        TEXT username UK
        TEXT email
        TEXT password_hash
        TEXT salt
        TEXT currency
        TEXT theme
        TEXT created_at
    }
    accounts {
        INTEGER id PK
        INTEGER user_id FK
        TEXT name
        TEXT type
        REAL balance
        TEXT icon
        TEXT color
        INTEGER sort
    }
    categories {
        INTEGER id PK
        INTEGER user_id FK
        TEXT name
        TEXT type
        TEXT icon
        TEXT color
        INTEGER sort
    }
    transactions {
        INTEGER id PK
        INTEGER user_id FK
        INTEGER account_id FK
        INTEGER category_id FK
        TEXT type
        REAL amount
        TEXT note
        TEXT occurred_at
        TEXT created_at
        TEXT updated_at
    }
    budgets {
        INTEGER id PK
        INTEGER user_id FK
        INTEGER category_id "0 = 总预算"
        INTEGER year
        INTEGER month
        REAL amount
    }
    recurring_bills {
        INTEGER id PK
        INTEGER user_id FK
        INTEGER account_id FK
        INTEGER category_id FK
        TEXT name
        TEXT type
        REAL amount
        TEXT frequency
        TEXT next_run
        TEXT last_run
        INTEGER auto_post
        INTEGER enabled
    }
    backups {
        INTEGER id PK
        INTEGER user_id FK
        TEXT label
        TEXT payload
        TEXT created_at
    }
```

**设计要点**

1. **余额一致性**：新增/修改/删除账单都在事务中先回滚旧余额再应用新余额；删除分类时先把该分类下所有流水对账户的影响回滚，再级联删除，避免资产虚高。
2. **预算唯一性**：`UNIQUE(user_id, category_id, year, month)`，`category_id = 0` 表示月度总预算，配合 `ON CONFLICT DO UPDATE` 实现「设置即覆盖」。
3. **定期账单幂等**：入账、余额调整、`next_run` 推进在同一事务内完成；单次最多补记 24 期，防止异常数据死循环。
4. **索引**：`(user_id, occurred_at)`、`(user_id, category_id)`、`(user_id, account_id)`、`(enabled, next_run)` 等覆盖高频查询。
5. **视图**：`v_account_overview` 汇总每个账户的流水数与收支合计，用于账户页与统计。

完整字段字典、DDL 与设计说明见 [`docs/数据库设计.md`](docs/数据库设计.md) 与 [`db/schema.sql`](db/schema.sql)。

### 5.1 快速查询数据库

项目自带只读查询工具（`node:sqlite`，无需安装数据库客户端）：

```bash
npm run db -- users        # 注册用户
npm run db -- counts       # 各表行数
npm run db -- tx           # 最近 20 笔流水
npm run db -- budgets      # 预算
npm run db -- sql "SELECT type, COUNT(*) AS n FROM transactions GROUP BY type"
```

默认读取 `data/ledger.db`，以只读方式打开，只允许 `SELECT / WITH / PRAGMA / EXPLAIN`。

线上 Railway 数据库在容器的 `/app/data/ledger.db`，与本地文件是两份独立数据。查询脚本已上传到持久卷，登录 Railway CLI 后可直接执行：

```bash
npm run db:remote -- users
npm run db:remote -- counts
npm run db:remote -- tx
```

等价于：

```bash
railway ssh -- node data/db.js users
railway ssh -- node data/db.js counts
```

> Railway 容器以 `node` 用户运行。通过 SSH 执行 `reset.js` 等写入操作后，数据库文件可能变成 `root` 所有，应用会报 `attempt to write a readonly database`。修复并重启：
>
> ```bash
> railway ssh -- chown -R node:node /app/data
> railway redeploy --yes
> ```

换一台机器或卷被重建时，重新上传一次：

```bash
railway volume files --volume shiguang-ledger-volume upload scripts/db.js /db.js
```

也可以下载数据库副本后本地查询：`npm run db -- --file railway-ledger.db users`。

---

## 6. API 一览

- Base URL：`/api`
- 鉴权：`Authorization: Bearer <token>`（7 天有效）
- 响应：JSON；错误格式 `{ "error": "错误描述" }`
- 分页：`page` / `pageSize`，返回 `items / total / pages / summary`

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/auth/register` | 注册并初始化默认账户/分类 |
| POST | `/auth/login` | 登录，返回 Token |
| GET | `/auth/me` | 当前用户 + 累计统计 |
| PATCH | `/auth/me` | 修改邮箱 / 币种 / 主题 |
| POST | `/auth/password` | 修改密码 |
| DELETE | `/auth/me` | 注销账号（级联删除数据） |
| GET/POST | `/accounts` | 账户列表 / 新建 |
| PATCH/DELETE | `/accounts/:id` | 修改 / 删除（`?force=1`） |
| GET/POST | `/categories` | 分类列表（`?type=`）/ 新建 |
| PATCH/DELETE | `/categories/:id` | 修改 / 删除（`?force=1`） |
| PUT | `/categories/order` | 拖拽排序 `{ ids: [] }` |
| GET | `/transactions` | 组合筛选 + 分页 + 汇总 |
| GET | `/transactions/years` | 有流水的年份 |
| POST | `/transactions` | 新增账单 |
| GET/PATCH/DELETE | `/transactions/:id` | 详情 / 修改 / 删除 |
| GET | `/budgets` | 某月预算 + 已用金额 + 状态 |
| POST | `/budgets` | 新增或覆盖预算 |
| PATCH/DELETE | `/budgets/:id` | 调整 / 删除 |
| GET | `/budgets/suggest` | 近三月分类平均支出 |
| GET/POST | `/recurring` | 定期账单列表（触发扫描）/ 新建 |
| PATCH/DELETE | `/recurring/:id` | 修改 / 删除 |
| POST | `/recurring/:id/run` | 立即入账一期 |
| POST | `/recurring/process` | 手动扫描全部到期账单 |
| GET | `/stats/summary` | 仪表盘/报表聚合数据 |
| GET | `/stats/calendar` | 月历每日收支 |
| GET | `/data/export` | 导出 JSON / CSV（支持筛选） |
| GET | `/data/backup` | 全量快照 |
| POST | `/data/import` | 导入 JSON / CSV |
| POST | `/data/wipe` | 清空当前账号账单 |
| GET | `/rates` | 汇率（在线 + 降级） |
| GET | `/health` | 健康检查 |

完整请求/响应示例见 [`docs/接口文档.md`](docs/接口文档.md)。

---

## 7. 关键实现

### 7.1 登录鉴权

- 密码：`crypto.scryptSync(password, salt, 64)`，每个用户独立 16 字节随机盐。
- Token：`base64url(payload).HMAC-SHA256(payload)`，payload 含 `uid` 与过期时间；校验使用 `timingSafeEqual` 防时序攻击。
- 前端 Token 存 `localStorage`，Fetch 统一携带；401 自动清理并跳转登录。

### 7.2 余额与流水一致性

```js
// 修改账单：先回滚旧值，再写入新值
applyBalance(old.account_id, old.type === 'income' ? -old.amount : old.amount);
updateTransaction(...);
applyBalance(new.account.id, new.type === 'income' ? new.amount : -new.amount);
```

新增、修改、删除、删除分类、定期入账、CSV 导入均走这一策略；所有多步操作包在 `BEGIN / COMMIT / ROLLBACK` 中。

### 7.3 预算提醒（BOM: Notification）

- 后端按 `SUM(expense)` 与预算金额计算 `ratio` 与 `status`（safe / warn / over）。
- 前端启动时请求 `/budgets`，超支时 Toast + `new Notification(...)`；同一天同一预算只提醒一次（localStorage 去重）。
- 通知权限必须由用户手势触发，因此顶栏铃铛与设置页提供「开启通知」按钮。

### 7.4 定期账单（定时任务模拟）

- 服务端每 60 秒调用 `processRecurring()`；每次请求 `/recurring` 也会触发一次，保证演示即时生效。
- 到期账单按 `next_run` 补记，支持周 / 月 / 年；月末日期采用「 clamped 」策略（1 月 31 日 + 1 月 = 2 月 28/29 日）。
- 前端每秒刷新倒计时，显示「6 天 14:34:52」。

### 7.5 Canvas 图表

- 按 `devicePixelRatio` 缩放画布，避免高分屏模糊。
- `requestAnimationFrame` + `easeOutCubic` 实现 800ms 入场动画。
- 环形图按鼠标角度命中扇区，中心文字切换为分类占比；折线/柱状图计算最近数据点并显示浮层。
- `ResizeObserver` 监听容器尺寸，窗口缩放自动重绘；主题切换后重新取 CSS 变量颜色。

### 7.6 导入导出

- CSV 导出带 UTF-8 BOM（`\uFEFF`），Excel 打开不乱码；解析器支持引号、逗号、换行与 `2024/1/5` 等日期写法。
- JSON 导出包含账户、分类、流水、预算、定期账单；导入为「合并模式」，自动创建缺失的分类与账户，预算按唯一键覆盖，定期账单按名称 + 日期去重。

### 7.7 本地备份（BOM: localStorage）

- `GET /data/backup` 拉取全量快照，写入 `localStorage['sg.backups']`，最多保留 5 份。
- 显示每份快照的时间、大小、流水数；支持恢复（合并导入）、下载 JSON、删除。
- 捕获 `QuotaExceededError`，提示清理旧快照。

### 7.8 主题与响应式

- 所有颜色以 CSS 变量定义，`[data-theme="dark"]` 覆盖一套暗色令牌。
- 桌面固定侧边栏；≤1024px 抽屉式侧栏；≤560px 顶栏折成两行，月份切换保持可用。
- 图表、表格、日历、预算列表均有独立断点。

---

## 8. 课程知识点对照

| 知识点 | 覆盖方式 | 主要代码位置 |
| --- | --- | --- |
| HTML 语义化 | `header/nav/main/section/article/footer/table/form` | `public/index.html`、`public/app.html`、各视图 |
| 多媒体 | 真实界面截图 `<img>`、Emoji 图标、Canvas 图形 | `public/index.html`、`public/assets/` |
| 表单元素 | 登录、记账、账户、分类、预算、定期、筛选 | `public/js/forms.js`、`views/*.js` |
| 表格 | 账单明细表、汇总表头 | `views/transactions.js` |
| CSS 布局 | Grid + Flex 双布局、卡片系统 | `public/css/style.css` |
| 响应式 | 1180 / 1024 / 720 / 560 / 420 五档断点 | `style.css`、`extras.css` |
| 动画 | 轮播、骨架屏、Toast、弹窗、进度条、数字计数 | `style.css`、`landing.js` |
| 变量主题 | 亮/暗两套 CSS 变量 | `style.css`、`ui.js` |
| JS 基础 | 数组/对象、事件、异步、模块化、防抖 | `public/js/*.js` |
| DOM | 动态创建/删除节点、事件委托、表单校验、遍历 | `views/*.js`、`ui.js` |
| BOM | localStorage、sessionStorage、Notification、定时器、location/history、print、scrollY/scrollTo | `ui.js`、`app.js`、`settings.js`、`recurring.js` |
| 数据库 | 7 张关联表、外键、事务、索引、分页、聚合 | `db/schema.sql`、`server/db.js`、`routes/*.js` |
| 前后端交互 | RESTful API、Fetch、鉴权、错误处理、CSV/JSON | `public/js/api.js`、`server/routes/*` |
| 动效 | 轮播、图表动画、拖拽、弹窗、倒计时 | `landing.js`、`charts.js`、`views/categories.js` |

---

## 9. 测试与验收

### 9.1 自动化测试

```bash
npm test        # 28 项后端接口断言，自动使用独立数据库
npm run e2e     # 21 项浏览器断言（需先 npm start）
```

`npm test` 覆盖：健康检查、未登录拦截、注册初始化、账单增删改查与余额回滚、筛选、预算、定期入账、CSV/JSON 导入导出、删除分类余额回滚、汇率、注销。

`npm run e2e` 通过 Chrome DevTools Protocol 驱动本机 Edge/Chrome，逐页渲染 9 个视图、打开记账弹窗、真实新增并删除一笔账单、切换深色模式与移动端，并收集控制台异常。最近一次结果：**21 项全部通过，页面错误 0**。

### 9.2 手工验收清单

- [x] 注册新账号 → 自动生成 4 个账户与 16 个分类
- [x] 记一笔支出 → 账户余额减少、总览与图表同步
- [x] 编辑金额 / 账户 / 分类 → 余额正确重算
- [x] 删除账单 → 余额回滚
- [x] 搜索 + 分类 + 日期 + 金额区间组合筛选
- [x] 预算超支 → 页面横幅 + Toast + 浏览器通知
- [x] 定期账单到期 → 自动生成流水并推进下次日期
- [x] 日历点击某天 → 显示当天明细并可补记
- [x] 分类拖拽排序 → 刷新后顺序保持
- [x] 导出 CSV → Excel 中文不乱码
- [x] 导入 JSON → 流水与预算恢复
- [x] 深色模式刷新后保持
- [x] localStorage 备份 / 恢复 / 下载
- [x] 手机宽度（390px）无横向滚动

### 9.3 截图

更多界面截图位于 [`docs/screenshots`](docs/screenshots)：

| 记账日历 | 分类拖拽 |
| --- | --- |
| ![日历](docs/screenshots/calendar.png) | ![分类](docs/screenshots/categories.png) |

| 定期账单 | 深色模式 |
| --- | --- |
| ![定期](docs/screenshots/recurring.png) | ![深色](docs/screenshots/dashboard-dark.png) |

---

## 10. 部署

**当前线上实例**：<https://shiguang-ledger-production.up.railway.app>（Railway，Node 24，持久卷 `/app/data`）

### 方案 A：Docker（推荐）

```bash
docker compose up -d --build
# 访问 http://服务器IP:3000
```

`docker-compose.yml` 使用命名卷持久化 `/app/data`，升级容器不会丢数据。

### 方案 B：Railway / Render / Fly.io

1. 推送到 GitHub；
2. 新建 Web Service，构建命令 `npm install`，启动命令 `npm start`；
3. **挂载持久化磁盘到 `/app/data`**（SQLite 必须持久卷）；
4. 配置 `AUTH_SECRET`、`DB_FILE=data/ledger.db`；
5. 部署完成后访问分配的域名。

### 方案 C：云服务器 + Nginx

```bash
git clone <repo> && cd web
npm install --omit=dev
cp .env.example .env && vi .env
npm install -g pm2
pm2 start server/index.js --name shiguang-ledger
pm2 save && pm2 startup
```

Nginx 反向代理与 HTTPS 配置、备份脚本见 [`docs/部署指南.md`](docs/部署指南.md)。

> 注意：浏览器 `Notification` 只在 `https://` 或 `localhost` 下可用；生产部署请配置 HTTPS。

---

## 11. 团队分工

| 成员（学号） | 角色 | 主要工作 | 占比 |
| --- | --- | --- | --- |
| 王鑫祺（240403011） | 组长 / 后端 | 架构、鉴权、部署、代码评审 | 20% |
| 刘谦（240403043） | 后端 | 数据库、账单/预算/定期接口、测试 | 20% |
| 郑浩然（240403041） | 前端 | 路由、总览、Canvas 图表、报表 | 20% |
| 白佳树（240410039） | 前端 | 记账、日历、分类拖拽、定期页面 | 20% |
| 陈卓（240410007） | 设计 / 文档 | 视觉、响应式、落地页、PPT、录屏 | 20% |

详细任务拆解、Git 分支规范、提交记录规划见 [`docs/分工说明.md`](docs/分工说明.md)。

---

## 12. 交付清单

- [x] 源代码（Express + SQLite + 原生前端）
- [x] `README.md`、数据库 SQL（`db/schema.sql`）、`.env.example`
- [x] 需求文档、数据库设计、接口文档（`docs/`）
- [x] 原型图与页面结构（`docs/原型图.md`）
- [x] 在线访问链接：<https://shiguang-ledger-production.up.railway.app>
- [x] PPT（`docs/拾光账本-课程设计.pptx`）与 PDF（`docs/拾光账本-课程设计.pdf`）
- [x] 录屏脚本（`docs/录屏脚本.md`，5–10 分钟）
- [x] 核心代码讲解卡（`docs/核心代码讲解.md`，录屏 2 分 30 秒）
- [ ] 录屏 MP4（按脚本录制后放入 `docs/录屏.mp4`）
- [x] 分工说明（`docs/分工说明.md`）
- [x] 答辩问答（`docs/答辩问答.md`）
- [x] 答辩讲稿（`docs/答辩讲稿.md` / `docs/答辩讲稿.docx`）

---

## 13. 已知限制

1. SQLite 为单写者模型，适合个人/课程规模；高并发场景应迁移 MySQL/PostgreSQL。
2. 无多端实时同步；同一账号多设备需要手动刷新。
3. 汇率接口可能因网络不可用而降级为内置演示汇率，页面会标注来源。
4. 导入采用合并模式，同一文件重复导入会产生重复流水（页面已提示）。
5. 定期账单依赖服务进程运行；进程停止期间不会入账，但下次启动会补记到期期数（最多 24 期）。

---

## License

MIT · 仅用于课程学习与演示。