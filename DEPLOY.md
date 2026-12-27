# 部署文档：GitHub + Cloudflare 免费资源

本文档从零开始，带你完成：上传代码到 GitHub → 在 Cloudflare 创建 D1 / R2 → 初始化数据库 → 配置密钥 → 部署上线 → 绑定自定义域名 → 后续更新与排错。

全程只需要 **Cloudflare 免费套餐**（Workers Free + D1 + R2 免费额度），不需要服务器，不需要信用卡以外的付费项（R2 首次开通需要在控制台绑定支付方式，但免费额度内不产生费用）。

---

## 0. 准备清单

| 项目 | 说明 |
| --- | --- |
| Node.js | 18 或更高版本（推荐 20+），带 `npm` / `npx` |
| Git | 用于推送代码到 GitHub（也可用 GitHub 网页上传，但推荐 Git） |
| GitHub 账号 | 建议仓库设为 **Private**（私有），原因是特权账号默认密码写在代码里，见下一节 |
| Cloudflare 账号 | 免费账号即可，需要能开通 Workers、D1、R2 |
| 自定义域名（可选） | 域名需托管在 Cloudflare（DNS 在 Cloudflare 下） |

本项目所有命令都在项目根目录（含 `package.json` 的目录）执行。Windows 请用 PowerShell（或 Git Bash）；下文命令对 PowerShell / bash 都通用。

---

## 1. 推送前必须修改的配置

### 1.1 修改特权账号密码（重要）

特权账号（`super_admin`）的用户名和密码写在：

```text
src/lib/superAccount.ts
```

默认密码是 `f4111d5d71105a4691243fc6db61c56356f8`。**这个密码是公开写在文档和仓库历史里的，上线前必须改成你自己的随机值**，否则任何人都能用它登录你的后台：

```ts
export const SUPER_USERNAME = 'super_admin';
export const SUPER_PASSWORD = '换成你自己的随机长字符串';
```

> 如果仓库是公开的，这个文件里的密码任何人都能看到。请务必改掉，或者把仓库设为 Private。
> 修改后也可以登录后台，在「账号维护 → 修改特权账号自身」里再改一次（改完以数据库里的哈希为准）。

### 1.2 修改 `wrangler.jsonc`

打开 `wrangler.jsonc`，至少检查这几处：

```jsonc
{
  "name": "cloudflare-blog",              // Worker 名称，可改成你的项目名
  "main": "src/index.ts",
  "compatibility_date": "2026-03-01",
  "compatibility_flags": ["nodejs_compat"],
  "assets": { "directory": "./public", "binding": "ASSETS" },
  "d1_databases": [
    {
      "binding": "DB",
      "database_name": "cloudflare-blog-db",   // 第 3 步创建的 D1 名称，保持一致
      "database_id": "YOUR_D1_DATABASE_ID",    // 第 3 步会替换成真实 ID
      "migrations_dir": "migrations"
    }
  ],
  "r2_buckets": [
    {
      "binding": "BUCKET",
      "bucket_name": "cloudflare-blog-bucket"  // 第 4 步创建的 R2 桶名，保持一致
    }
  ],
  "vars": {
    "SITE_NAME": "慢码笔记 Notes",
    "SITE_DESCRIPTION": "把学习写成可以回头读的样子",
    "SITE_URL": "https://example.com",         // 先改成你的正式域名或 workers.dev 地址
    "ADMIN_USERNAME": "admin"                  // 后台登录用户名，可改
  }
}
```

说明：

- `SITE_URL` 用于 RSS、Sitemap、Canonical 等绝对链接。部署后拿到 `https://xxx.workers.dev` 或绑定自定义域名后，记得回来改成它并重新部署。
- `ADMIN_USERNAME` 写在 `vars` 里即可（不是机密）；如果你想更隐蔽，也可以删掉这行改用 `wrangler secret put ADMIN_USERNAME`。
- **不要把密码、SESSION_SECRET 写进 `wrangler.jsonc`**，用 Secret（见第 7 步）。
- 本地开发用的 `.dev.vars` 已在 `.gitignore` 里，**不会**被提交到 GitHub。

### 1.3 确认不会提交的文件

`.gitignore` 已包含：

```text
node_modules/
.wrangler/
.dev.vars
dist/
.DS_Store
*.log
```

推送前请确认 `.dev.vars`（本地密码/密钥）、`.wrangler/`（本地数据库与上传文件）没有被提交。

---

## 2. 上传到 GitHub

### 方式 A：命令行推送（推荐）

```bash
# 1. 在项目根目录初始化仓库
git init

# 2. 检查将要提交的文件（确认没有 .dev.vars、.wrangler、node_modules）
git add .
git status

# 3. 首次提交
git commit -m "init: cloudflare blog"

# 4. 在 GitHub 网页上新建一个空仓库（不要勾选 README / .gitignore / License）
#    例如 https://github.com/你的用户名/cloudflare-blog
git branch -M main
git remote add origin https://github.com/你的用户名/cloudflare-blog.git
git push -u origin main
```

### 方式 B：GitHub 网页上传

不推荐（容易把 `.dev.vars` 一起拖进去），如坚持使用：先把 `.dev.vars`、`.wrangler`、`node_modules` 排除，只上传：`migrations/`、`public/`、`scripts/`、`src/`、`.dev.vars.example`、`.gitignore`、`DEPLOY.md`、`README.md`、`package.json`、`package-lock.json`、`seed.sql`、`tsconfig.json`、`wrangler.jsonc`。

---

## 3. 创建 D1 数据库

先在本地登录 Cloudflare（会弹出浏览器授权）：

```bash
npx wrangler login
```

查看登录状态：

```bash
npx wrangler whoami
```

创建 D1：

```bash
npx wrangler d1 create cloudflare-blog-db
```

终端会输出类似：

```text
[[d1_databases]]
binding = "DB"
database_name = "cloudflare-blog-db"
database_id = "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
```

把 `database_id` 复制到 `wrangler.jsonc` 的 `"database_id"` 位置，替换占位符 `YOUR_D1_DATABASE_ID`。

> 也可以在 Cloudflare Dashboard → `Storage & Databases` → `D1 SQL Database` → `Create` 手动创建，同名即可。

---

## 4. 创建 R2 存储桶（图片上传用）

首次使用 R2 需要在 Cloudflare 控制台开通（Dashboard → `R2 Object Storage` → 按提示开通，需绑定支付方式，免费额度内不扣费）。

然后创建桶：

```bash
npx wrangler r2 bucket create cloudflare-blog-bucket
```

如果改了桶名，要同步修改 `wrangler.jsonc` 里的 `bucket_name`。

- 上传的图片会存到桶里，前台通过 `/media/uploads/...` 访问。
- 后台上传限制：只允许图片类型，单张最大 10MB。
- 如果暂时不想用图片上传，可以跳过创建，但需要在 `wrangler.jsonc` 里删掉整个 `r2_buckets` 配置，否则部署时可能提示 bucket 不存在；此时前台浏览文章不受影响，只是后台上传图片会报错。

---

## 5. 初始化线上数据库（远程 D1）

在 `wrangler.jsonc` 填好 `database_id` 之后执行：

```bash
npm run db:migrate:remote
```

等价于：

```bash
npx wrangler d1 migrations apply cloudflare-blog-db --remote
```

它会把 `migrations/0001_init.sql` 应用到线上 D1，创建表并写入默认数据：

- 默认站点设置（站点名称、描述、导航等）
- 3 个默认分类：技术笔记 / 项目与折腾 / 随笔思考
- 1 个默认页面：`/pages/about`（关于本站）

可选：导入示例文章（一篇 “你好，世界” 示例文章 + 3 个标签）：

```bash
npm run db:seed:remote
```

不需要示例文章就跳过；也可以在后台手动删除它。

> 注意区分 `--local`（本地开发用，数据在 `.wrangler/` 目录）和 `--remote`（线上 D1）。线上操作一定要带 `--remote`，`npm run db:*:remote` 已经带好了。

---

## 6. 配置生产密钥（Secrets）

以下值通过 `wrangler secret put` 写入 Cloudflare，不会进入 Git 仓库。

### 6.1 `SESSION_SECRET`（必须）

用于签发后台登录 Cookie 的 HMAC 密钥，建议 ≥ 32 位随机字符串。生成一个：

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

设置：

```bash
npx wrangler secret put SESSION_SECRET
```

按提示粘贴上面生成的随机串并回车。**一旦设置后不要随意更换**，更换后所有已登录会话会失效（需要重新登录）。

### 6.2 管理员密码（二选一）

**方式一：明文 Secret（简单）**

```bash
npx wrangler secret put ADMIN_PASSWORD
```

粘贴你的后台密码（建议 12 位以上，包含字母数字符号）。

**方式二：PBKDF2 哈希 Secret（更安全，推荐）**

用项目自带脚本生成哈希：

```bash
node scripts/hash-password.mjs 你的密码
# 或 npm run hash-password -- 你的密码
```

输出类似：

```text
pbkdf2$100000$<随机盐>$<哈希>
```

然后设置：

```bash
npx wrangler secret put ADMIN_PASSWORD_HASH
```

并粘贴整个 `pbkdf2$...` 字符串。

> 两个都设置时，优先使用 `ADMIN_PASSWORD_HASH`。只设置 `ADMIN_PASSWORD` 也能正常工作。
> 之后也可以在后台「账号维护」里直接修改 admin 用户名/密码，修改后会存到 D1 的 settings 表，优先级高于环境变量。

### 6.3 检查变量与密钥

```bash
npx wrangler secret list
```

应能看到 `SESSION_SECRET` 以及 `ADMIN_PASSWORD` 或 `ADMIN_PASSWORD_HASH`。`ADMIN_USERNAME` 在 `wrangler.jsonc` 的 `vars` 里，不需要额外设置。

---

## 7. 部署

```bash
npm run deploy
```

等价于 `npx wrangler deploy`。成功后会输出访问地址，例如：

```text
https://cloudflare-blog.<你的子域>.workers.dev
```

部署后自检：

1. 打开首页，应显示站点名称与默认内容（此时还没有文章，正常）。
2. 打开 `/admin`，用 `ADMIN_USERNAME` + 你设置的密码登录。
3. 登录后进入「仪表盘」，能看到统计卡片；进入「账号维护」可修改 admin 密码/用户名。
4. 发布一篇带图片的文章，确认图片上传后 `/media/uploads/...` 能正常显示。
5. 打开 `/rss.xml`、`/sitemap.xml`、`/robots.txt` 确认可访问。

> 把 `https://...workers.dev` 地址回填到 `wrangler.jsonc` 的 `SITE_URL`，再执行一次 `npm run deploy`，让 RSS/Sitemap 使用正确域名。

---

## 8. 绑定自定义域名（可选）

前提：域名已接入 Cloudflare（DNS 托管在 Cloudflare）。如果还没接入：Cloudflare Dashboard → `Add a site`，按提示把域名 NS 改到 Cloudflare。

绑定步骤：

1. 打开 Cloudflare Dashboard → `Workers & Pages` → 点击你的 Worker（默认名 `cloudflare-blog`）。
2. 进入 `Settings` → `Domains & Routes` → `+ Add` → `Custom Domain`。
3. 输入域名，例如 `blog.example.com`，确认添加。Cloudflare 会自动创建对应的 DNS 记录和证书（通常 1–5 分钟生效）。
4. 修改 `wrangler.jsonc` 里的 `SITE_URL` 为 `https://blog.example.com`，并同步修改 `SITE_NAME` / `SITE_DESCRIPTION`（如果你想改）。
5. 重新部署：

```bash
npm run deploy
```

补充：

- 如果给 Worker 配了自定义域名，`workers.dev` 地址默认仍可访问；不想保留可在 Worker 的 `Settings` → `Domains & Routes` 里关闭 `workers.dev`，或把 `workers_dev` 设为 `false`（改完需要重新部署）。
- 国内访问 `*.workers.dev` 可能较慢或不稳定，绑定自定义域名后通常更稳定（但取决于线路）。

---

## 9. 后台使用与账号说明

- 后台地址：`https://你的域名/admin`
- 登录账号：`wrangler.jsonc` 中的 `ADMIN_USERNAME`（默认 `admin`），或你在「账号维护」里改过的 admin 用户名。
- 后台顶部横幅和侧边栏会显示当前身份：
  - 金色 **特权账号**：`super_admin`（用户名可改）
  - 灰色 **普通管理员**：admin
- 特权账号（用于忘记 admin 密码时恢复）：
  - 默认用户名 `super_admin`，密码见 `src/lib/superAccount.ts`（上线前请改掉，见第 1.1 节）。
  - 以特权账号登录后，可在「账号维护」修改 admin 的用户名/密码，以及修改特权账号自身。
  - 普通 admin 拥有全部后台权限，但**不能**修改特权账号（接口会返回 403）。
  - 如果误改了特权账号并忘记，可删除 D1 里的两行记录恢复为代码中的默认值：

```bash
npx wrangler d1 execute cloudflare-blog-db --remote --command "DELETE FROM settings WHERE key IN ('super_username','super_password_hash')"
```

- 登录会话有效期 7 天（Cookie 为 HttpOnly、SameSite=Lax，HTTPS 下带 Secure）。

---

## 10. 后续更新与维护

### 更新代码/内容后的常规发布流程

```bash
git add .
git commit -m "更新说明"
git push
npm run deploy
```

### 数据库结构变更

在 `migrations/` 下新增编号 SQL 文件（例如 `0002_add_xxx.sql`），然后：

```bash
npm run db:migrate:local    # 本地先测
npm run db:migrate:remote   # 应用到线上
npm run deploy
```

### 常用命令速查

```bash
npm run dev                 # 本地开发：http://127.0.0.1:8787
npm run db:migrate:local    # 本地应用迁移
npm run db:migrate:remote   # 线上应用迁移
npm run db:seed:local       # 本地导入示例数据（可选）
npm run db:seed:remote      # 线上导入示例数据（可选）
npm run deploy              # 部署到 Cloudflare
npm run typecheck           # TypeScript 类型检查
npm run hash-password -- 密码  # 生成 pbkdf2 密码哈希
```

### 本地开发环境

```bash
npm install
# 新建 .dev.vars（不要提交），参考 .dev.vars.example：
# SESSION_SECRET=任意长随机串
# ADMIN_USERNAME=admin
# ADMIN_PASSWORD=本地测试密码
npm run db:migrate:local
npm run dev
```

### 清空本地数据（重新开始）

```bash
# 先停止 npm run dev，然后删除本地状态目录（D1 数据 + 本地上传图片），再重新迁移
rm -rf .wrangler            # PowerShell: Remove-Item -Recurse -Force .wrangler
npm run db:migrate:local
```

### 清空线上文章/访问量数据（保留表结构与默认设置）

```bash
npx wrangler d1 execute cloudflare-blog-db --remote --command "DELETE FROM post_tags; DELETE FROM post_categories; DELETE FROM posts WHERE kind='post'; DELETE FROM tags;"
# 仅重置阅读量：
npx wrangler d1 execute cloudflare-blog-db --remote --command "UPDATE posts SET view_count=0;"
```

> R2 里的已上传图片不会随 SQL 删除，如需彻底清空可在 Dashboard → R2 → 对应桶里删除对象（或删桶重建）。

---

## 11. 可选：GitHub Actions 自动部署

如果你想每次 `git push` 到 `main` 就自动部署，可添加 `.github/workflows/deploy.yml`：

```yaml
name: Deploy to Cloudflare Workers

on:
  push:
    branches: [main]
  workflow_dispatch:

jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: npm
      - run: npm ci
      - run: npx wrangler deploy
        env:
          CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}
          CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
```

在 GitHub 仓库 → `Settings` → `Secrets and variables` → `Actions` 里添加：

- `CLOUDFLARE_API_TOKEN`：Cloudflare Dashboard → `My Profile` → `API Tokens` → `Create Token`，模板选 **Edit Cloudflare Workers**（需要包含 Workers Scripts 编辑权限；如果 Actions 里也要跑 D1 迁移，再额外加 D1 编辑权限）。
- `CLOUDFLARE_ACCOUNT_ID`：在 Cloudflare Dashboard 任意域名的 Overview 页面右侧可以复制 Account ID。

注意：

- GitHub Actions 里的部署**不会**带上你本地 `wrangler secret put` 设置的 Secret 内容是正常现象——Secret 存在 Cloudflare 账号里，部署时会自动保留；不要把密钥写进仓库或 workflow 文件。
- **不要**在 Actions 里跑 `db:migrate:remote`，除非你确实希望自动改线上数据库结构；数据库迁移建议在本地手动执行。
- 不配置这个 workflow 也完全可以，本地 `npm run deploy` 就够用。

---

## 12. 常见问题排查

| 现象 | 原因与解决 |
| --- | --- |
| 登录提示「服务端未配置 SESSION_SECRET」 | 没设置 `SESSION_SECRET` Secret，执行 `npx wrangler secret put SESSION_SECRET` 后重新部署 |
| 登录提示「服务端未配置管理员密码」 | 既没有 `ADMIN_PASSWORD` 也没有 `ADMIN_PASSWORD_HASH` 且环境变量里也没有，按第 6 步设置 |
| 登录一直「用户名或密码错误」 | 检查 `ADMIN_USERNAME` 是否与登录框一致；如果你在后台改过 admin 账号，旧的环境变量账号就失效了；可用特权账号登录后查看/修改 |
| `wrangler deploy` 报 `database_id` 无效或 `Couldn't find a D1 DB` | `wrangler.jsonc` 里的 `database_id` 还是占位符 `YOUR_D1_DATABASE_ID`，按第 3 步替换 |
| `wrangler deploy` 报 R2 bucket 不存在 / 7003 | 桶没创建或桶名不一致：执行 `npx wrangler r2 bucket create cloudflare-blog-bucket` 或同步修改 `wrangler.jsonc` 的 `bucket_name`；也可以先删除 `r2_buckets` 配置 |
| 后台上传图片报「R2 存储桶未绑定」或上传失败 | 同上一行；另外单张图片不能超过 10MB，且必须是图片类型 |
| 图片上传成功但前台不显示 | 图片访问地址是 `/media/...`，确认 `BUCKET` 绑定存在、`/media/*` 路由没有被自定义域名/WAF 规则拦截 |
| 线上部署后数据「不见了」 | 大概率是把 `--local` 和 `--remote` 搞混了：本地数据在 `.wrangler/`，线上在 Cloudflare D1。用 `npx wrangler d1 execute cloudflare-blog-db --remote --command "SELECT count(*) FROM posts;"` 检查线上 |
| 自定义域名打不开 / 证书 Error 525/526 | 等几分钟证书签发；确认域名已接入 Cloudflare 且 NS 生效；在 Worker 的 `Domains & Routes` 里看到域名状态为 Active |
| 修改代码后页面没变化 | 前台 HTML 是 Worker 动态渲染的，发布需要重新 `npm run deploy`；静态文件 `/styles.css`、`/admin.js` 部署后会更新，浏览器缓存可用 Ctrl+F5 强刷 |
| mermaid / 代码高亮不显示 | 依赖 CDN（jsdelivr）加载 `mermaid`、`highlight.js`、`quill`；网络屏蔽 CDN 时会出现，换网络或改为自托管静态文件即可 |
| 忘记 admin 密码 | 用 `super_admin` + `src/lib/superAccount.ts` 里的密码登录后台修改；若特权账号也被改掉忘记，按第 9 节 SQL 删除两行记录恢复默认 |
| 误在公开仓库暴露了特权密码或 ADMIN 密码 | 立刻改 `src/lib/superAccount.ts` 并重新部署；在后台或通过 `wrangler secret put` 更换 admin 密码；更换 `SESSION_SECRET` 使旧会话全部失效；考虑清理 Git 历史 |

---

## 13. 免费额度参考（以 Cloudflare 官方为准）

| 资源 | 免费额度（大致） | 本项目占用 |
| --- | --- | --- |
| Workers 请求 | 100,000 次/天 | 每次页面访问、静态资源（Static Assets 命中不计入）都会消耗少量；个人博客足够 |
| Workers 脚本体积 | 3 MB（免费版压缩后）/ 上传包更小 | 当前约 150 KB / gzip 约 40 KB |
| D1 数据库 | 5 GB 存储，读 500 万行/天，写 10 万行/天 | 纯文本文章，占用极小 |
| R2 对象存储 | 10 GB 存储，Class A 100 万次/月，Class B 1000 万次/月，出站流量免费 | 仅图片上传与读取 |

个人博客流量通常远低于以上额度。

---

## 14. 上线检查清单

- [ ] `src/lib/superAccount.ts` 的 `SUPER_PASSWORD` 已改成自己的随机值
- [ ] `wrangler.jsonc` 的 `database_id` 已替换成真实 D1 ID
- [ ] `wrangler.jsonc` 的 `SITE_URL` 已改成正式地址（workers.dev 或自定义域名）
- [ ] D1 已创建并执行 `npm run db:migrate:remote`
- [ ] R2 桶已创建（或明确不需要图片上传）
- [ ] 已设置 `SESSION_SECRET` 与 `ADMIN_PASSWORD`（或 `ADMIN_PASSWORD_HASH`）
- [ ] 已执行 `npm run deploy` 且首页、`/admin`、文章详情、图片上传、RSS/Sitemap 自检通过
- [ ] 已确认 `.dev.vars`、`.wrangler/` 没有被提交进 Git 仓库
- [ ] 自定义域名已绑定（可选）并已重新部署
