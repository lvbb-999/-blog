# Cloudflare Blog（Cloudflare 免费资源博客）

一个可部署在 Cloudflare 免费资源上的中文博客系统，包含前台博客页面和后台管理界面。

> 从零部署到 GitHub + Cloudflare 的完整图文步骤见 **[DEPLOY.md](./DEPLOY.md)**（创建 D1/R2、配置密钥、初始化数据库、绑定域名、更新与排错）。

## 功能

- 前台：首页、文章列表、文章详情、页面（关于页）、分类/标签/归档页、搜索、RSS、Sitemap、暗色模式（跟随系统）
- 文章：富文本编辑（Quill）、封面图、摘要、草稿/发布、Slug、自定义发布时间
- 阅读：正文图片与 mermaid 图表支持点击放大预览（滚轮/双指缩放、拖动平移、双击放大或复位、按钮缩放、Esc 或点击空白关闭）
- 统计：文章阅读量（详情页 PV 计数）
- 后台：`/admin` 单管理员登录，文章/页面/分类/标签/站点设置管理
- 存储：`D1` 存数据，`R2` 存图片上传
- 部署：Cloudflare Workers + Static Assets + D1 + R2

## 技术栈

- `Hono`（Web 框架）
- `Cloudflare Workers`（运行时/后端）
- `Cloudflare D1`（SQLite 数据库）
- `Cloudflare R2`（图片对象存储）
- `TypeScript`
- 前台服务端渲染 HTML，后台使用轻量原生 JS + Quill 富文本编辑器

## 目录结构

```text
cloudflare-blog/
├─ migrations/
│  └─ 0001_init.sql          # D1 初始化表结构和默认数据
├─ public/
│  ├─ styles.css             # 前台样式
│  ├─ admin.css              # 后台样式
│  └─ admin.js               # 后台前端逻辑
├─ src/
│  ├─ index.ts               # Worker 入口与路由（前台 + API + 后台）
│  ├─ types.ts               # 类型定义
│  └─ lib/
│     ├─ auth.ts             # 登录/会话/密码哈希
│     ├─ db.ts               # D1 数据访问
│     ├─ render.ts            # 前台页面渲染
│     ├─ superAccount.ts     # 特权账号（忘记 admin 密码时的恢复登录）
│     └─ utils.ts            # 工具函数
├─ scripts/
│  └─ hash-password.mjs      # 生成 ADMIN_PASSWORD_HASH（PBKDF2 哈希）
├─ seed.sql                  # 可选示例数据
├─ wrangler.jsonc            # Cloudflare 配置
├─ package.json
├─ tsconfig.json
├─ DEPLOY.md                 # 详细部署文档（GitHub + Cloudflare）
└─ README.md
```

## 特权账号（忘记 admin 密码时的恢复登录）

- 用户名 `super_admin`，密码写在代码文件 `src/lib/superAccount.ts`（部署时请改成随机值）。
- 忘记 admin 密码/用户名时，使用 `super_admin` + 代码中的密码登录。
- 以特权账号登录后，可通过「账号维护」：
  - 修改 admin 的用户名/密码；
  - 修改特权账号自身的用户名/密码（会弹出确认框）。
- admin 账号（普通登录）也有全部权限，但无法修改特权账号；只有特权账号可以修改自身。
- 后台顶部横幅和侧边栏都会显示当前身份（金色「特权账号」/ 灰色「普通管理员」），账号维护页也会显示当前登录身份。
- 如果误改了特权账号、想恢复成 `src/lib/superAccount.ts` 中的默认值，删除 `settings` 表里的两行即可（本地去掉 `--remote`）：
  ```bash
  npx wrangler d1 execute cloudflare-blog-db --remote --command "DELETE FROM settings WHERE key IN ('super_username','super_password_hash')"
  ```

## 一、本地开发

### 1. 安装依赖

```bash
npm install
```

### 2. 配置本地环境变量

在项目根目录新建 `.dev.vars`（不要提交到 Git）：

```ini
SESSION_SECRET=replace-with-a-long-random-string
ADMIN_USERNAME=admin
ADMIN_PASSWORD=your-strong-password
# 可选：如果你想用哈希密码，设置 ADMIN_PASSWORD_HASH（pbkdf2$... 格式）
# ADMIN_PASSWORD_HASH=pbkdf2$100000$...
```

> 说明：`SESSION_SECRET` 建议至少 32 位随机字符串。`ADMIN_PASSWORD` 会作为 Cloudflare Secret 使用，简单够用；如果你想更严格，可使用 `ADMIN_PASSWORD_HASH`。

### 3. 初始化本地 D1

```bash
npm run db:migrate:local
npm run db:seed:local
```

`seed.sql` 是可选示例文章，不需要可以跳过。

### 4. 启动本地开发

```bash
npm run dev
```

默认会启动本地 Wrangler 开发服务（终端会显示本地地址）。

- 前台：`http://127.0.0.1:8787/`
- 后台：`http://127.0.0.1:8787/admin`

## 二、部署到 Cloudflare（免费资源）

以下命令都在项目根目录执行。

### 1. 登录 Cloudflare

```bash
npx wrangler login
```

### 2. 创建 D1 数据库

```bash
npx wrangler d1 create cloudflare-blog-db
```

执行后终端会返回 `database_id`。把它填到 `wrangler.jsonc` 里的：

```jsonc
"d1_databases": [
  {
    "binding": "DB",
    "database_name": "cloudflare-blog-db",
    "database_id": "这里填你的真实 database_id",
    "migrations_dir": "migrations"
  }
]
```

### 3. 创建 R2 存储桶（用于图片上传）

```bash
npx wrangler r2 bucket create cloudflare-blog-bucket
```

如果你改了桶名，记得同步修改 `wrangler.jsonc` 里的 `bucket_name`。

> 如果暂时不需要图片上传，也可以先不上传图片；但建议创建 R2，后台封面图上传和正文插图上传会用到它。

### 4. 配置生产环境密钥（Secrets）

```bash
npx wrangler secret put SESSION_SECRET
npx wrangler secret put ADMIN_USERNAME
npx wrangler secret put ADMIN_PASSWORD
```

输入建议：

- `SESSION_SECRET`：长随机字符串（不要用简单密码）
- `ADMIN_USERNAME`：后台用户名（如 `admin`）
- `ADMIN_PASSWORD`：后台密码（强密码）

### 5. 应用远程数据库迁移

```bash
npm run db:migrate:remote
```

可选：导入示例数据

```bash
npm run db:seed:remote
```

### 6. 部署

```bash
npm run deploy
```

部署成功后，终端会输出 `*.workers.dev` 访问地址。

## 三、绑定自己的域名

1. 打开 Cloudflare Dashboard，进入你的 Worker（`cloudflare-blog`）。
2. 进入 `Settings` / `Domains & Routes`（或 `Triggers` -> `Custom Domains`，以控制台界面为准）。
3. 添加自定义域名（例如 `blog.example.com`）。
4. 确保该域名已在 Cloudflare 托管（DNS 在 Cloudflare）。
5. 绑定完成后，修改 `wrangler.jsonc` 中的 `SITE_URL`：

```jsonc
"vars": {
  "SITE_NAME": "慢码笔记 Notes",
  "SITE_DESCRIPTION": "把学习写成可以回头读的样子",
  "SITE_URL": "https://blog.example.com",
  "ADMIN_USERNAME": "admin"
}
```

然后重新部署：

```bash
npm run deploy
```

`SITE_URL` 会用于 RSS / Sitemap / Canonical 等链接。

## 四、后台使用说明

- 后台地址：`/admin`
- 登录账号：你设置的 `ADMIN_USERNAME`
- 登录密码：你设置的 `ADMIN_PASSWORD`（或对应哈希）

后台支持：

- 文章管理：新建/编辑/删除/草稿/发布
- 页面管理：如“关于”页面
- 富文本编辑：标题、加粗、列表、引用、代码块、链接、图片
- 图片上传：上传到 R2，自动插入正文或作为封面
- 分类/标签管理
- 站点设置：站点名称、描述、头像、导航、页脚文案
- 阅读量查看：文章列表与前台详情页显示浏览次数

## 五、常用维护命令

```bash
# 本地开发
npm run dev

# 本地迁移
npm run db:migrate:local

# 远程迁移
npm run db:migrate:remote

# 部署
npm run deploy
```

查看远程 D1 数据（示例）：

```bash
npx wrangler d1 execute cloudflare-blog-db --remote --command "SELECT id,title,status,view_count FROM posts ORDER BY id DESC;"
```

## 六、注意事项

- 本项目使用单管理员模式（环境变量账号密码），没有接入 Cloudflare Access。
- 密码推荐通过 `wrangler secret put` 设置，不要写入仓库。
- 富文本内容以 HTML 形式存储在 D1（适合个人博客后台发布）。
- 阅读量为简单 PV 累加（每次打开文章详情 +1），没有做去重。
- `wrangler.jsonc` 里的 `database_id` 是占位符，部署前必须替换为你自己的 D1 ID。
- R2 未绑定时，图片上传会失败；前台文章浏览不受影响。

## 七、可选：生成密码哈希（PBKDF2）

本地直接生成（最简单）：

```bash
node scripts/hash-password.mjs 你的密码
# 或 npm run hash-password -- 你的密码
```

把输出的 `pbkdf2$100000$...` 整串用于 `npx wrangler secret put ADMIN_PASSWORD_HASH`。

也可以登录后台后调用接口生成哈希（需要已登录）：

```bash
curl -X POST https://你的域名/api/admin/hash-password ^
  -H "Content-Type: application/json" ^
  -H "Cookie: admin_session=你的登录Cookie" ^
  -d "{\"password\":\"你的新密码\"}"
```

拿到 `hash` 后设置：

```bash
npx wrangler secret put ADMIN_PASSWORD_HASH
```

并移除 `ADMIN_PASSWORD`（可选）。
