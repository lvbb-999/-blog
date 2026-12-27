import { Hono } from 'hono';
import type { Bindings, PostKind, PostStatus, PublicPost, SiteSettings } from './types';
import {
  createCategory,
  createPost,
  createTag,
  deleteCategory,
  deletePost,
  deleteTag,
  getAccountValue,
  getCategoryBySlug,
  getDashboardStats,
  getPostById,
  getPostBySlug,
  getSettings,
  getTagBySlug,
  incrementViewCount,
  listArchives,
  listCategories,
  listPosts,
  listRecentPosts,
  listTags,
  saveSettings,
  setAccountValue,
  updateCategory,
  updatePost,
  updateTag,
} from './lib/db';
import { clearSessionCookie, createSessionToken, getCookie, hashPassword, makeSessionCookie, timingSafeEqual, verifyPassword, verifySessionToken } from './lib/auth';
import { SUPER_PASSWORD, SUPER_USERNAME } from './lib/superAccount';
import { escapeHtml, getExcerpt, normalizeSlug, nowIso, safeJsonParse } from './lib/utils';
import { renderHome, renderNotFound, renderPage, renderPostDetail, renderPostList, renderSearchPage } from './lib/render';

type AppEnv = { Bindings: Bindings; Variables: { adminUser?: string; settings?: SiteSettings } };

const app = new Hono<AppEnv>();

function getSiteUrl(c: { env: Bindings; req: { url: string } }): string {
  const fromEnv = (c.env.SITE_URL || '').trim().replace(/\/$/, '');
  if (fromEnv) return fromEnv;
  const u = new URL(c.req.url);
  return `${u.protocol}//${u.host}`;
}

function html(c: any, body: string, status = 200) {
  return c.html(body, status);
}

async function loadSettings(c: any): Promise<SiteSettings> {
  if (c.get('settings')) return c.get('settings');
  const settings = await getSettings(c.env.DB, {
    site_name: c.env.SITE_NAME,
    site_description: c.env.SITE_DESCRIPTION,
  });
  c.set('settings', settings);
  return settings;
}

function isSecureRequest(c: any): boolean {
  const url = new URL(c.req.url);
  return url.protocol === 'https:';
}

function jsonError(c: any, message: string, status = 400) {
  return c.json({ ok: false, message }, status);
}

function parseIntParam(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function sanitizePostInput(body: any) {
  const title = String(body?.title || '').trim();
  const content_html = String(body?.content_html || '').trim();
  const excerpt = String(body?.excerpt || '').trim();
  const cover_url = String(body?.cover_url || '').trim();
  const kind: PostKind = body?.kind === 'page' ? 'page' : 'post';
  const status: PostStatus = body?.status === 'published' ? 'published' : 'draft';
  const published_at_raw = String(body?.published_at || '').trim();
  let published_at: string | null = null;
  if (published_at_raw) {
    const d = new Date(published_at_raw);
    if (!Number.isNaN(d.getTime())) published_at = d.toISOString();
  }
  const slug = normalizeSlug(String(body?.slug || title || 'post'));
  const categoryIds = Array.isArray(body?.categoryIds) ? body.categoryIds.map((x: any) => Number(x)).filter((n: number) => Number.isFinite(n)) : [];
  const tagIds = Array.isArray(body?.tagIds) ? body.tagIds.map((x: any) => Number(x)).filter((n: number) => Number.isFinite(n)) : [];
  return { title, slug, excerpt, content_html, cover_url, kind, status, published_at, categoryIds, tagIds };
}

async function getAdminUser(c: any): Promise<string | null> {
  const secret = c.env.SESSION_SECRET;
  if (!secret) return null;
  const token = getCookie(c.req.raw, 'admin_session');
  const payload = await verifySessionToken(token, secret);
  return payload?.u || null;
}

async function requireAdmin(c: any): Promise<Response | null> {
  const user = await getAdminUser(c);
  if (!user) return c.json({ ok: false, message: '未登录' }, 401);
  c.set('adminUser', user);
  return null;
}

async function getSuperUsername(c: any): Promise<string> {
  const stored = await getAccountValue(c.env.DB, 'super_username');
  return stored || SUPER_USERNAME;
}

async function resolveAdminAccount(c: any): Promise<{ username: string; passwordHash: string | null }> {
  const storedUser = await getAccountValue(c.env.DB, 'admin_username');
  const username = storedUser || String((c.env.ADMIN_USERNAME || 'admin')).trim();
  let passwordHash: string | null = null;
  const storedHash = await getAccountValue(c.env.DB, 'admin_password_hash');
  if (storedHash) {
    passwordHash = storedHash;
  } else {
    const h = String((c.env as any).ADMIN_PASSWORD_HASH || '').trim();
    if (h) passwordHash = h;
  }
  return { username, passwordHash };
}

async function getAccountsInfo(c: any): Promise<{ admin: { username: string }; super: { username: string } }> {
  const admin = await resolveAdminAccount(c);
  const superUsername = await getSuperUsername(c);
  return { admin: { username: admin.username }, super: { username: superUsername } };
}

function renderAdminPage(): string {
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>博客后台管理</title>
  <link rel="stylesheet" href="/admin.css" />
  <link href="https://cdn.jsdelivr.net/npm/quill@1.3.7/dist/quill.snow.css" rel="stylesheet" />
  <link href="https://cdn.jsdelivr.net/gh/highlightjs/cdn-release@11.9.0/build/styles/github.min.css" rel="stylesheet" />
</head>
<body>
  <div id="app">
    <div class="admin-loading">加载中...</div>
  </div>
  <script src="https://cdn.jsdelivr.net/npm/quill@1.3.7/dist/quill.min.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/marked@12.0.2/marked.min.js"></script>
  <script src="https://cdn.jsdelivr.net/gh/highlightjs/cdn-release@11.9.0/build/highlight.min.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/mermaid@9.3.0/dist/mermaid.min.js"></script>
  <script src="/admin.js"></script>
</body>
</html>`;
}

/** ---------- Public pages ---------- */

app.get('/', async (c) => {
  const settings = await loadSettings(c);
  const { posts } = await listPosts(c.env.DB, { kind: 'post', status: 'published', limit: 6 });
  return html(c, renderHome(settings, posts));
});

app.get('/posts', async (c) => {
  const settings = await loadSettings(c);
  const page = Math.max(1, parseIntParam(c.req.query('page'), 1));
  const limit = 10;
  const offset = (page - 1) * limit;
  const { posts, total } = await listPosts(c.env.DB, { kind: 'post', status: 'published', limit, offset });
  const totalPages = Math.max(1, Math.ceil(total / limit));
  return html(c, renderPostList(settings, posts, {
    title: '所有文章',
    subtitle: '按时间倒序整理的全部文章。',
    page,
    totalPages,
    basePath: '/posts',
  }));
});

app.get('/posts/:slug', async (c) => {
  const settings = await loadSettings(c);
  const slug = c.req.param('slug');
  const post = await getPostBySlug(c.env.DB, slug, 'post');
  if (!post || post.status !== 'published') return html(c, renderNotFound(settings), 404);
  await incrementViewCount(c.env.DB, post.id);
  post.view_count += 1;
  const [categories, tags, recent, archives] = await Promise.all([
    listCategories(c.env.DB),
    listTags(c.env.DB),
    listRecentPosts(c.env.DB, 5),
    listArchives(c.env.DB),
  ]);
  return html(c, renderPostDetail(settings, post, { categories, tags, recent, archives }));
});

app.get('/pages/:slug', async (c) => {
  const settings = await loadSettings(c);
  const slug = c.req.param('slug');
  const page = await getPostBySlug(c.env.DB, slug, 'page');
  if (!page || page.status !== 'published') return html(c, renderNotFound(settings), 404);
  return html(c, renderPage(settings, page));
});

app.get('/category/:slug', async (c) => {
  const settings = await loadSettings(c);
  const slug = c.req.param('slug');
  const category = await getCategoryBySlug(c.env.DB, slug);
  if (!category) return html(c, renderNotFound(settings), 404);
  const page = Math.max(1, parseIntParam(c.req.query('page'), 1));
  const limit = 10;
  const offset = (page - 1) * limit;
  const { posts, total } = await listPosts(c.env.DB, { kind: 'post', status: 'published', categorySlug: slug, limit, offset });
  const totalPages = Math.max(1, Math.ceil(total / limit));
  return html(c, renderPostList(settings, posts, {
    title: `分类：${category.name}`,
    subtitle: category.description || `收录在“${category.name}”分类下的文章。`,
    page, totalPages, basePath: `/category/${encodeURIComponent(slug)}`,
  }));
});

app.get('/tag/:slug', async (c) => {
  const settings = await loadSettings(c);
  const slug = c.req.param('slug');
  const tag = await getTagBySlug(c.env.DB, slug);
  if (!tag) return html(c, renderNotFound(settings), 404);
  const page = Math.max(1, parseIntParam(c.req.query('page'), 1));
  const limit = 10;
  const offset = (page - 1) * limit;
  const { posts, total } = await listPosts(c.env.DB, { kind: 'post', status: 'published', tagSlug: slug, limit, offset });
  const totalPages = Math.max(1, Math.ceil(total / limit));
  return html(c, renderPostList(settings, posts, {
    title: `标签：${tag.name}`,
    subtitle: `带有 “#${tag.name}” 标签的文章。`,
    page, totalPages, basePath: `/tag/${encodeURIComponent(slug)}`,
  }));
});

app.get('/archives/:ym', async (c) => {
  const settings = await loadSettings(c);
  const ym = c.req.param('ym');
  if (!/^\d{4}-\d{2}$/.test(ym)) return html(c, renderNotFound(settings), 404);
  const page = Math.max(1, parseIntParam(c.req.query('page'), 1));
  const limit = 10;
  const offset = (page - 1) * limit;
  const { posts, total } = await listPosts(c.env.DB, { kind: 'post', status: 'published', archive: ym, limit, offset });
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const [year, month] = ym.split('-');
  return html(c, renderPostList(settings, posts, {
    title: `归档：${year} 年 ${month} 月`,
    subtitle: `发布于 ${year} 年 ${month} 月的文章。`,
    page, totalPages, basePath: `/archives/${ym}`,
  }));
});

app.get('/search', async (c) => {
  const settings = await loadSettings(c);
  const q = String(c.req.query('q') || '').trim().slice(0, 100);
  let posts: PublicPost[] = [];
  let total = 0;
  if (q) {
    const res = await listPosts(c.env.DB, { kind: 'post', status: 'published', search: q, limit: 20, offset: 0 });
    posts = res.posts;
    total = res.total;
  }
  return html(c, renderSearchPage(settings, q, posts, total));
});

app.get('/rss.xml', async (c) => {
  const settings = await loadSettings(c);
  const siteUrl = getSiteUrl(c);
  const { posts } = await listPosts(c.env.DB, { kind: 'post', status: 'published', limit: 20 });
  const items = posts.map((p) => {
    const link = `${siteUrl}/posts/${encodeURIComponent(p.slug)}`;
    const pubDate = p.published_at ? new Date(p.published_at).toUTCString() : new Date(p.created_at).toUTCString();
    const description = escapeHtml(getExcerpt(p.excerpt, p.content_html, 200));
    return `\n    <item>\n      <title>${escapeHtml(p.title)}</title>\n      <link>${escapeHtml(link)}</link>\n      <guid>${escapeHtml(link)}</guid>\n      <pubDate>${pubDate}</pubDate>\n      <description>${description}</description>\n    </item>`;
  }).join('');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>${escapeHtml(settings.site_name)}</title>
    <link>${escapeHtml(siteUrl)}</link>
    <description>${escapeHtml(settings.site_description)}</description>
    <language>zh-CN</language>${items}
  </channel>
</rss>`;
  return c.body(xml, 200, { 'Content-Type': 'application/xml; charset=utf-8' });
});

app.get('/sitemap.xml', async (c) => {
  const siteUrl = getSiteUrl(c);
  const { posts } = await listPosts(c.env.DB, { status: 'published', limit: 1000 });
  const staticUrls = ['/', '/posts', '/search'];
  const urls = [
    ...staticUrls.map((p) => `${siteUrl}${p}`),
    ...posts.filter((p) => p.kind === 'post').map((p) => `${siteUrl}/posts/${encodeURIComponent(p.slug)}`),
    ...posts.filter((p) => p.kind === 'page').map((p) => `${siteUrl}/pages/${encodeURIComponent(p.slug)}`),
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${escapeHtml(u)}</loc></url>`).join('\n')}
</urlset>`;
  return c.body(xml, 200, { 'Content-Type': 'application/xml; charset=utf-8' });
});

app.get('/robots.txt', (c) => {
  const siteUrl = getSiteUrl(c);
  return c.text(`User-agent: *\nAllow: /\nSitemap: ${siteUrl}/sitemap.xml\n`);
});

/** ---------- Media (R2) ---------- */
app.get('/media/*', async (c) => {
  const key = c.req.path.replace(/^\/media\//, '');
  if (!key) return c.notFound();
  if (!c.env.BUCKET) return c.text('R2 未绑定', 500);
  const object = await c.env.BUCKET.get(key);
  if (!object) return c.notFound();
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set('etag', object.httpEtag);
  headers.set('cache-control', 'public, max-age=31536000, immutable');
  return new Response(object.body, { headers });
});

/** ---------- Admin page ---------- */
app.get('/admin', async (c) => c.html(renderAdminPage()));
app.get('/admin/*', async (c) => c.html(renderAdminPage()));

/** ---------- Admin auth API ---------- */
app.post('/api/admin/login', async (c) => {
  const body = await c.req.json().catch(() => ({} as any));
  const username = String((body as any).username || '').trim();
  const password = String((body as any).password || '');
  const secret = c.env.SESSION_SECRET;
  if (!secret) return jsonError(c, '服务端未配置 SESSION_SECRET', 500);
  const { username: adminUsername, passwordHash } = await resolveAdminAccount(c);
  const superUsername = await getSuperUsername(c);

  // 特权账号（用户名与密码写在 src/lib/superAccount.ts）
  if (username === superUsername) {
    let ok = false;
    const storedSuperHash = await getAccountValue(c.env.DB, 'super_password_hash');
    if (storedSuperHash) {
      ok = await verifyPassword(password, storedSuperHash);
    } else {
      ok = timingSafeEqual(password, SUPER_PASSWORD);
    }
    if (!ok) return jsonError(c, '用户名或密码错误', 401);
    const token = await createSessionToken(username, secret);
    const accounts = await getAccountsInfo(c);
    return new Response(JSON.stringify({ ok: true, user: { username, isSuper: true }, accounts }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Set-Cookie': makeSessionCookie(token, isSecureRequest(c)),
      },
    });
  }

  if (username !== adminUsername) return jsonError(c, '用户名或密码错误', 401);
  if (!passwordHash && !String((c.env as any).ADMIN_PASSWORD || '').trim()) {
    return jsonError(c, '服务端未配置管理员密码', 500);
  }

  let ok = false;
  if (passwordHash) {
    ok = await verifyPassword(password, passwordHash);
  } else {
    // 明文 secret 比较（常量时间）
    const passwordPlain = String((c.env as any).ADMIN_PASSWORD || '');
    if (password.length !== passwordPlain.length) ok = false;
    else {
      let diff = 0;
      for (let i = 0; i < password.length; i++) diff |= password.charCodeAt(i) ^ passwordPlain.charCodeAt(i);
      ok = diff === 0;
    }
  }
  if (!ok) return jsonError(c, '用户名或密码错误', 401);

  const token = await createSessionToken(username, secret);
  const accounts = await getAccountsInfo(c);
  return new Response(JSON.stringify({ ok: true, user: { username }, accounts }), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Set-Cookie': makeSessionCookie(token, isSecureRequest(c)),
    },
  });
});

app.post('/api/admin/logout', async (c) => {
  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Set-Cookie': clearSessionCookie(isSecureRequest(c)),
    },
  });
});

app.get('/api/admin/me', async (c) => {
  const user = await getAdminUser(c);
  if (!user) return c.json({ ok: true, loggedIn: false });
  const accounts = await getAccountsInfo(c);
  return c.json({ ok: true, loggedIn: true, user: { username: user, isSuper: user === accounts.super.username }, accounts });
});

app.get('/api/admin/accounts', async (c) => {
  const accounts = await getAccountsInfo(c);
  return c.json({ ok: true, accounts });
});

app.post('/api/admin/account', async (c) => {
  const user = await getAdminUser(c);
  if (!user) return jsonError(c, '未登录', 401);
  let body: any;
  try {
    body = await c.req.json();
  } catch {
    return jsonError(c, '请求体格式错误', 400);
  }
  const target = String(body.target || '');
  if (target !== 'admin' && target !== 'self') return jsonError(c, 'target 无效（admin 或 self）', 400);
  // 只有特权账号可以修改自身；admin 账号不能改特权账号
  if (target === 'self' && user !== (await getSuperUsername(c))) {
    return jsonError(c, '只有特权账号可以修改自身', 403);
  }
  const newUsername = body.username !== undefined ? String(body.username || '').trim() : undefined;
  const newPassword = body.password !== undefined ? String(body.password || '') : undefined;
  if (newUsername !== undefined && !newUsername) return jsonError(c, '用户名不能为空', 400);
  if (newUsername !== undefined && target === 'admin' && newUsername === (await getSuperUsername(c))) {
    return jsonError(c, 'admin 用户名不能与特权账号同名', 400);
  }
  if (newPassword !== undefined && newPassword && newPassword.length < 8) return jsonError(c, '密码长度至少 8 位', 400);
  const updates: Array<[string, string]> = [];
  if (target === 'admin') {
    if (newUsername !== undefined) updates.push(['admin_username', newUsername]);
    if (newPassword) {
      const hash = await hashPassword(newPassword);
      updates.push(['admin_password_hash', hash]);
    }
  } else {
    if (newUsername !== undefined) updates.push(['super_username', newUsername]);
    if (newPassword) {
      const hash = await hashPassword(newPassword);
      updates.push(['super_password_hash', hash]);
    }
  }
  if (updates.length === 0) return jsonError(c, '请至少修改一项（用户名或密码）');
  for (const [key, value] of updates) await setAccountValue(c.env.DB, key, value);
  return c.json({ ok: true, message: '账号已更新' });
});

/** ---------- Admin APIs (protected) ---------- */
app.use('/api/admin/*', async (c, next) => {
  const path = new URL(c.req.url).pathname;
  if (path === '/api/admin/login' || path === '/api/admin/logout' || path === '/api/admin/me') {
    return next();
  }
  const unauthorized = await requireAdmin(c);
  if (unauthorized) return unauthorized;
  return next();
});

app.get('/api/admin/dashboard', async (c) => {
  const stats = await getDashboardStats(c.env.DB);
  const recent = await listRecentPosts(c.env.DB, 5);
  return c.json({ ok: true, stats, recent });
});

app.get('/api/admin/posts', async (c) => {
  const kind = (c.req.query('kind') as PostKind) || undefined;
  const status = (c.req.query('status') as PostStatus) || undefined;
  const q = String(c.req.query('q') || '').trim();
  const page = Math.max(1, parseIntParam(c.req.query('page'), 1));
  const limit = Math.min(50, Math.max(1, parseIntParam(c.req.query('limit'), 20)));
  const offset = (page - 1) * limit;
  const { posts, total } = await listPosts(c.env.DB, {
    kind: kind === 'page' ? 'page' : kind === 'post' ? 'post' : undefined,
    status: status === 'published' ? 'published' : status === 'draft' ? 'draft' : undefined,
    search: q || undefined,
    limit,
    offset,
  });
  return c.json({ ok: true, posts, total, page, limit });
});

app.get('/api/admin/posts/:id', async (c) => {
  const id = Number(c.req.param('id'));
  if (!Number.isFinite(id)) return jsonError(c, '无效 ID');
  const post = await getPostById(c.env.DB, id);
  if (!post) return jsonError(c, '文章不存在', 404);
  return c.json({ ok: true, post });
});

app.post('/api/admin/posts', async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body) return jsonError(c, '请求体格式错误');
  const data = sanitizePostInput(body);
  if (!data.title) return jsonError(c, '标题不能为空');
  try {
    const id = await createPost(c.env.DB, data);
    const post = await getPostById(c.env.DB, id);
    return c.json({ ok: true, post });
  } catch (e: any) {
    const msg = String(e?.message || e);
    if (msg.includes('UNIQUE')) return jsonError(c, 'Slug 已存在，请修改', 409);
    return jsonError(c, '创建失败：' + msg, 500);
  }
});

app.put('/api/admin/posts/:id', async (c) => {
  const id = Number(c.req.param('id'));
  if (!Number.isFinite(id)) return jsonError(c, '无效 ID');
  const body = await c.req.json().catch(() => null);
  if (!body) return jsonError(c, '请求体格式错误');
  const data = sanitizePostInput(body);
  if (!data.title) return jsonError(c, '标题不能为空');
  const existing = await getPostById(c.env.DB, id);
  if (!existing) return jsonError(c, '文章不存在', 404);
  try {
    await updatePost(c.env.DB, id, data);
    const post = await getPostById(c.env.DB, id);
    return c.json({ ok: true, post });
  } catch (e: any) {
    const msg = String(e?.message || e);
    if (msg.includes('UNIQUE')) return jsonError(c, 'Slug 已存在，请修改', 409);
    return jsonError(c, '更新失败：' + msg, 500);
  }
});

app.delete('/api/admin/posts/:id', async (c) => {
  const id = Number(c.req.param('id'));
  if (!Number.isFinite(id)) return jsonError(c, '无效 ID');
  const existing = await getPostById(c.env.DB, id);
  if (!existing) return jsonError(c, '文章不存在', 404);
  await deletePost(c.env.DB, id);
  return c.json({ ok: true });
});

/** ---------- Categories / Tags ---------- */
app.get('/api/admin/categories', async (c) => {
  const categories = await listCategories(c.env.DB);
  return c.json({ ok: true, categories });
});

app.post('/api/admin/categories', async (c) => {
  const body = await c.req.json().catch(() => ({} as any));
  const name = String((body as any).name || '').trim();
  const slug = normalizeSlug(String((body as any).slug || name || 'category'));
  const description = String((body as any).description || '').trim();
  if (!name) return jsonError(c, '分类名称不能为空');
  try {
    const id = await createCategory(c.env.DB, { name, slug, description });
    return c.json({ ok: true, id });
  } catch (e: any) {
    const msg = String(e?.message || e);
    if (msg.includes('UNIQUE')) return jsonError(c, '分类 slug 已存在', 409);
    return jsonError(c, '创建失败：' + msg, 500);
  }
});

app.put('/api/admin/categories/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const body = await c.req.json().catch(() => ({} as any));
  const name = String((body as any).name || '').trim();
  const slug = normalizeSlug(String((body as any).slug || name || 'category'));
  const description = String((body as any).description || '').trim();
  if (!name) return jsonError(c, '分类名称不能为空');
  await updateCategory(c.env.DB, id, { name, slug, description });
  return c.json({ ok: true });
});

app.delete('/api/admin/categories/:id', async (c) => {
  const id = Number(c.req.param('id'));
  await deleteCategory(c.env.DB, id);
  return c.json({ ok: true });
});

app.get('/api/admin/tags', async (c) => {
  const tags = await listTags(c.env.DB);
  return c.json({ ok: true, tags });
});

app.post('/api/admin/tags', async (c) => {
  const body = await c.req.json().catch(() => ({} as any));
  const name = String((body as any).name || '').trim();
  const slug = normalizeSlug(String((body as any).slug || name || 'tag'));
  if (!name) return jsonError(c, '标签名称不能为空');
  try {
    const id = await createTag(c.env.DB, { name, slug });
    return c.json({ ok: true, id });
  } catch (e: any) {
    const msg = String(e?.message || e);
    if (msg.includes('UNIQUE')) return jsonError(c, '标签 slug 已存在', 409);
    return jsonError(c, '创建失败：' + msg, 500);
  }
});

app.put('/api/admin/tags/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const body = await c.req.json().catch(() => ({} as any));
  const name = String((body as any).name || '').trim();
  const slug = normalizeSlug(String((body as any).slug || name || 'tag'));
  if (!name) return jsonError(c, '标签名称不能为空');
  await updateTag(c.env.DB, id, { name, slug });
  return c.json({ ok: true });
});

app.delete('/api/admin/tags/:id', async (c) => {
  const id = Number(c.req.param('id'));
  await deleteTag(c.env.DB, id);
  return c.json({ ok: true });
});

/** ---------- Settings ---------- */
app.get('/api/admin/settings', async (c) => {
  const settings = await loadSettings(c);
  return c.json({ ok: true, settings });
});

app.put('/api/admin/settings', async (c) => {
  const body = await c.req.json().catch(() => ({} as any));
  const next: Partial<SiteSettings> = {};
  if (typeof (body as any).site_name === 'string') next.site_name = (body as any).site_name.trim();
  if (typeof (body as any).site_description === 'string') next.site_description = (body as any).site_description.trim();
  if (typeof (body as any).site_about === 'string') next.site_about = (body as any).site_about.trim();
  if (typeof (body as any).site_footer === 'string') next.site_footer = (body as any).site_footer.trim();
  if (typeof (body as any).site_avatar_url === 'string') next.site_avatar_url = (body as any).site_avatar_url.trim();
  if (Array.isArray((body as any).nav_links)) {
    next.nav_links = (body as any).nav_links
      .filter((x: any) => x && typeof x.label === 'string' && typeof x.url === 'string')
      .map((x: any) => ({ label: String(x.label).trim(), url: String(x.url).trim() }))
      .filter((x: any) => x.label && x.url);
  }
  if (Array.isArray((body as any).social_links)) {
    next.social_links = (body as any).social_links
      .filter((x: any) => x && typeof x.label === 'string' && typeof x.url === 'string')
      .map((x: any) => ({ label: String(x.label).trim(), url: String(x.url).trim() }))
      .filter((x: any) => x.label && x.url);
  }
  await saveSettings(c.env.DB, next);
  const settings = await getSettings(c.env.DB);
  return c.json({ ok: true, settings });
});

/** ---------- Upload (R2) ---------- */
app.post('/api/admin/upload', async (c) => {
  if (!c.env.BUCKET) return jsonError(c, 'R2 存储桶未绑定，请先在 wrangler.jsonc 中配置 r2_buckets 并创建 bucket', 500);
  const contentType = c.req.header('content-type') || '';
  if (!contentType.includes('multipart/form-data')) {
    return jsonError(c, '请使用 multipart/form-data 上传文件');
  }
  const form = await c.req.formData();
  const file = form.get('file');
  if (!(file instanceof File)) return jsonError(c, '未找到文件字段 file');
  if (!file.type.startsWith('image/')) return jsonError(c, '仅支持图片上传');
  if (file.size > 10 * 1024 * 1024) return jsonError(c, '图片大小不能超过 10MB');

  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
  const key = `uploads/${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}.${ext}`;
  await c.env.BUCKET.put(key, await file.arrayBuffer(), {
    httpMetadata: { contentType: file.type },
  });
  const url = `/media/${key}`;
  return c.json({ ok: true, url, key });
});

/** ---------- Utility: hash password ---------- */
app.post('/api/admin/hash-password', async (c) => {
  // 仅已登录管理员可用，用于生成密码哈希
  const unauthorized = await requireAdmin(c);
  if (unauthorized) return unauthorized;
  const body = await c.req.json().catch(() => ({} as any));
  const password = String((body as any).password || '');
  if (!password || password.length < 8) return jsonError(c, '密码至少 8 位');
  const hash = await hashPassword(password);
  return c.json({ ok: true, hash });
});

app.notFound(async (c) => {
  const path = new URL(c.req.url).pathname;
  if (path.startsWith('/api/')) return c.json({ ok: false, message: 'Not Found' }, 404);
  const settings = await loadSettings(c);
  return html(c, renderNotFound(settings), 404);
});

app.onError((err, c) => {
  console.error(err);
  const path = new URL(c.req.url).pathname;
  if (path.startsWith('/api/')) return c.json({ ok: false, message: err.message || '服务器错误' }, 500);
  return c.text('Internal Server Error', 500);
});

export default app;

