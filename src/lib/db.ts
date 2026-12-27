import type { CategoryRow, PostKind, PostRow, PostStatus, PublicPost, SiteSettings, TagRow } from '../types';
import { getExcerpt, nowIso, safeJsonParse, stripHtml } from './utils';

type DB = D1Database;

const POST_SELECT = `
  SELECT id, slug, title, excerpt, content_html, cover_url, kind, status, view_count, published_at, created_at, updated_at
  FROM posts
`;

export async function getSettings(db: DB, envDefaults: Partial<SiteSettings> = {}): Promise<SiteSettings> {
  const { results } = await db.prepare('SELECT key, value FROM settings').all<{ key: string; value: string }>();
  const map = new Map<string, string>();
  for (const row of results || []) map.set(row.key, row.value);

  const navDefault = [
    { label: '首页', url: '/' },
    { label: '关于', url: '/pages/about' },
    { label: '文章', url: '/posts' },
  ];

  return {
    site_name: map.get('site_name') || envDefaults.site_name || '慢码笔记 Notes',
    site_description: map.get('site_description') || envDefaults.site_description || '把学习写成可以回头读的样子',
    site_about: map.get('site_about') || '慢码笔记 Notes · 写慢一点，弄懂一点。',
    site_footer: map.get('site_footer') || `© ${new Date().getFullYear()} 慢码笔记 Notes. All rights reserved.`,
    site_avatar_url: map.get('site_avatar_url') || '',
    nav_links: safeJsonParse(map.get('nav_links'), navDefault),
    social_links: safeJsonParse(map.get('social_links'), [] as Array<{ label: string; url: string }>),
  };
}

export async function saveSettings(db: DB, settings: Partial<SiteSettings>): Promise<void> {
  const entries: Array<[string, string]> = [];
  if (settings.site_name !== undefined) entries.push(['site_name', settings.site_name]);
  if (settings.site_description !== undefined) entries.push(['site_description', settings.site_description]);
  if (settings.site_about !== undefined) entries.push(['site_about', settings.site_about]);
  if (settings.site_footer !== undefined) entries.push(['site_footer', settings.site_footer]);
  if (settings.site_avatar_url !== undefined) entries.push(['site_avatar_url', settings.site_avatar_url]);
  if (settings.nav_links !== undefined) entries.push(['nav_links', JSON.stringify(settings.nav_links)]);
  if (settings.social_links !== undefined) entries.push(['social_links', JSON.stringify(settings.social_links)]);

  const stmt = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  for (const [key, value] of entries) {
    await stmt.bind(key, value).run();
  }
}

export async function getAccountValue(db: DB, key: string): Promise<string | null> {
  const row = await db.prepare('SELECT value FROM settings WHERE key = ?').bind(key).first<{ value: string }>();
  return row?.value ?? null;
}

export async function setAccountValue(db: DB, key: string, value: string): Promise<void> {
  const stmt = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  await stmt.bind(key, value).run();
}

async function getCategoriesForPostIds(db: DB, postIds: number[]): Promise<Map<number, CategoryRow[]>> {
  const map = new Map<number, CategoryRow[]>();
  if (postIds.length === 0) return map;
  const placeholders = postIds.map(() => '?').join(',');
  const { results } = await db.prepare(
    `SELECT pc.post_id, c.id, c.name, c.slug, c.description, c.created_at
     FROM post_categories pc
     JOIN categories c ON c.id = pc.category_id
     WHERE pc.post_id IN (${placeholders})
     ORDER BY c.name ASC`
  ).bind(...postIds).all<CategoryRow & { post_id: number }>();
  for (const row of results || []) {
    const list = map.get(row.post_id) || [];
    list.push({ id: row.id, name: row.name, slug: row.slug, description: row.description, created_at: row.created_at });
    map.set(row.post_id, list);
  }
  return map;
}

async function getTagsForPostIds(db: DB, postIds: number[]): Promise<Map<number, TagRow[]>> {
  const map = new Map<number, TagRow[]>();
  if (postIds.length === 0) return map;
  const placeholders = postIds.map(() => '?').join(',');
  const { results } = await db.prepare(
    `SELECT pt.post_id, t.id, t.name, t.slug, t.created_at
     FROM post_tags pt
     JOIN tags t ON t.id = pt.tag_id
     WHERE pt.post_id IN (${placeholders})
     ORDER BY t.name ASC`
  ).bind(...postIds).all<TagRow & { post_id: number }>();
  for (const row of results || []) {
    const list = map.get(row.post_id) || [];
    list.push({ id: row.id, name: row.name, slug: row.slug, created_at: row.created_at });
    map.set(row.post_id, list);
  }
  return map;
}

export async function attachTaxonomy(db: DB, posts: PostRow[]): Promise<PublicPost[]> {
  const ids = posts.map((p) => p.id);
  const [cats, tags] = await Promise.all([getCategoriesForPostIds(db, ids), getTagsForPostIds(db, ids)]);
  return posts.map((p) => ({
    ...p,
    categories: cats.get(p.id) || [],
    tags: tags.get(p.id) || [],
  }));
}

export type PostListOptions = {
  kind?: PostKind;
  status?: PostStatus;
  search?: string;
  categorySlug?: string;
  tagSlug?: string;
  archive?: string; // YYYY-MM
  limit?: number;
  offset?: number;
};

export async function listPosts(db: DB, options: PostListOptions = {}): Promise<{ posts: PublicPost[]; total: number }> {
  const where: string[] = [];
  const params: unknown[] = [];

  if (options.kind) { where.push('p.kind = ?'); params.push(options.kind); }
  if (options.status) { where.push('p.status = ?'); params.push(options.status); }
  if (options.search) {
    where.push('(p.title LIKE ? OR p.excerpt LIKE ? OR p.content_html LIKE ?)');
    const q = `%${options.search}%`;
    params.push(q, q, q);
  }
  if (options.categorySlug) {
    where.push('EXISTS (SELECT 1 FROM post_categories pc JOIN categories c ON c.id = pc.category_id WHERE pc.post_id = p.id AND c.slug = ?)');
    params.push(options.categorySlug);
  }
  if (options.tagSlug) {
    where.push('EXISTS (SELECT 1 FROM post_tags pt JOIN tags t ON t.id = pt.tag_id WHERE pt.post_id = p.id AND t.slug = ?)');
    params.push(options.tagSlug);
  }
  if (options.archive) {
    where.push("strftime('%Y-%m', p.published_at) = ?");
    params.push(options.archive);
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const limit = Math.max(1, Math.min(options.limit ?? 20, 100));
  const offset = Math.max(0, options.offset ?? 0);

  const totalRow = await db.prepare(`SELECT COUNT(*) as count FROM posts p ${whereSql}`).bind(...params).first<{ count: number }>();
  const total = totalRow?.count ?? 0;

  const { results } = await db.prepare(
    `SELECT p.id, p.slug, p.title, p.excerpt, p.content_html, p.cover_url, p.kind, p.status, p.view_count, p.published_at, p.created_at, p.updated_at
     FROM posts p
     ${whereSql}
     ORDER BY CASE WHEN p.published_at IS NULL THEN 1 ELSE 0 END, p.published_at DESC, p.created_at DESC
     LIMIT ? OFFSET ?`
  ).bind(...params, limit, offset).all<PostRow>();

  const posts = await attachTaxonomy(db, results || []);
  return { posts, total };
}

export async function getPostBySlug(db: DB, slug: string, kind?: PostKind): Promise<PublicPost | null> {
  const sql = kind
    ? `${POST_SELECT} WHERE slug = ? AND kind = ? LIMIT 1`
    : `${POST_SELECT} WHERE slug = ? LIMIT 1`;
  const stmt = kind ? db.prepare(sql).bind(slug, kind) : db.prepare(sql).bind(slug);
  const row = await stmt.first<PostRow>();
  if (!row) return null;
  const [post] = await attachTaxonomy(db, [row]);
  return post;
}

export async function getPostById(db: DB, id: number): Promise<PublicPost | null> {
  const row = await db.prepare(`${POST_SELECT} WHERE id = ? LIMIT 1`).bind(id).first<PostRow>();
  if (!row) return null;
  const [post] = await attachTaxonomy(db, [row]);
  return post;
}

export async function incrementViewCount(db: DB, id: number): Promise<void> {
  await db.prepare('UPDATE posts SET view_count = view_count + 1 WHERE id = ?').bind(id).run();
}

export async function listCategories(db: DB): Promise<CategoryRow[]> {
  const { results } = await db.prepare(
    `SELECT c.id, c.name, c.slug, c.description, c.created_at,
            COUNT(CASE WHEN p.status = 'published' AND p.kind = 'post' THEN pc.post_id END) as post_count
     FROM categories c
     LEFT JOIN post_categories pc ON pc.category_id = c.id
     LEFT JOIN posts p ON p.id = pc.post_id
     GROUP BY c.id
     ORDER BY c.name ASC`
  ).all<CategoryRow>();
  return results || [];
}

export async function listTags(db: DB): Promise<TagRow[]> {
  const { results } = await db.prepare(
    `SELECT t.id, t.name, t.slug, t.created_at,
            COUNT(CASE WHEN p.status = 'published' AND p.kind = 'post' THEN pt.post_id END) as post_count
     FROM tags t
     LEFT JOIN post_tags pt ON pt.tag_id = t.id
     LEFT JOIN posts p ON p.id = pt.post_id
     GROUP BY t.id
     ORDER BY t.name ASC`
  ).all<TagRow>();
  return results || [];
}

export async function getCategoryBySlug(db: DB, slug: string): Promise<CategoryRow | null> {
  return await db.prepare('SELECT id, name, slug, description, created_at FROM categories WHERE slug = ?').bind(slug).first<CategoryRow>();
}

export async function getTagBySlug(db: DB, slug: string): Promise<TagRow | null> {
  return await db.prepare('SELECT id, name, slug, created_at FROM tags WHERE slug = ?').bind(slug).first<TagRow>();
}

export async function listArchives(db: DB): Promise<Array<{ archive: string; count: number }>> {
  const { results } = await db.prepare(
    `SELECT strftime('%Y-%m', published_at) as archive, COUNT(*) as count
     FROM posts
     WHERE status = 'published' AND kind = 'post' AND published_at IS NOT NULL
     GROUP BY archive
     ORDER BY archive DESC`
  ).all<{ archive: string; count: number }>();
  return (results || []).filter((r) => r.archive);
}

export async function listRecentPosts(db: DB, limit = 5): Promise<PublicPost[]> {
  const { posts } = await listPosts(db, { kind: 'post', status: 'published', limit });
  return posts;
}

export async function createPost(db: DB, data: {
  slug: string; title: string; excerpt: string; content_html: string; cover_url: string;
  kind: PostKind; status: PostStatus; published_at: string | null; categoryIds: number[]; tagIds: number[];
}): Promise<number> {
  const now = nowIso();
  const publishedAt = data.status === 'published' ? (data.published_at || now) : data.published_at;
  const res = await db.prepare(
    `INSERT INTO posts (slug, title, excerpt, content_html, cover_url, kind, status, published_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    data.slug, data.title, data.excerpt, data.content_html, data.cover_url,
    data.kind, data.status, publishedAt, now, now
  ).run();
  const id = Number(res.meta.last_row_id);
  await replacePostCategories(db, id, data.categoryIds);
  await replacePostTags(db, id, data.tagIds);
  return id;
}

export async function updatePost(db: DB, id: number, data: {
  slug: string; title: string; excerpt: string; content_html: string; cover_url: string;
  kind: PostKind; status: PostStatus; published_at: string | null; categoryIds: number[]; tagIds: number[];
}): Promise<void> {
  const now = nowIso();
  const existing = await db.prepare('SELECT published_at FROM posts WHERE id = ?').bind(id).first<{ published_at: string | null }>();
  let publishedAt = data.published_at;
  if (data.status === 'published' && !publishedAt) {
    publishedAt = existing?.published_at || now;
  }
  if (data.status === 'draft' && !data.published_at) {
    publishedAt = existing?.published_at || null;
  }
  await db.prepare(
    `UPDATE posts SET slug=?, title=?, excerpt=?, content_html=?, cover_url=?, kind=?, status=?, published_at=?, updated_at=? WHERE id=?`
  ).bind(
    data.slug, data.title, data.excerpt, data.content_html, data.cover_url,
    data.kind, data.status, publishedAt, now, id
  ).run();
  await replacePostCategories(db, id, data.categoryIds);
  await replacePostTags(db, id, data.tagIds);
}

export async function deletePost(db: DB, id: number): Promise<void> {
  await db.prepare('DELETE FROM posts WHERE id = ?').bind(id).run();
}

async function replacePostCategories(db: DB, postId: number, categoryIds: number[]): Promise<void> {
  await db.prepare('DELETE FROM post_categories WHERE post_id = ?').bind(postId).run();
  for (const cid of [...new Set(categoryIds)].filter((n) => Number.isFinite(n) && n > 0)) {
    await db.prepare('INSERT OR IGNORE INTO post_categories (post_id, category_id) VALUES (?, ?)').bind(postId, cid).run();
  }
}

async function replacePostTags(db: DB, postId: number, tagIds: number[]): Promise<void> {
  await db.prepare('DELETE FROM post_tags WHERE post_id = ?').bind(postId).run();
  for (const tid of [...new Set(tagIds)].filter((n) => Number.isFinite(n) && n > 0)) {
    await db.prepare('INSERT OR IGNORE INTO post_tags (post_id, tag_id) VALUES (?, ?)').bind(postId, tid).run();
  }
}

export async function createCategory(db: DB, data: { name: string; slug: string; description: string }): Promise<number> {
  const res = await db.prepare('INSERT INTO categories (name, slug, description) VALUES (?, ?, ?)').bind(data.name, data.slug, data.description).run();
  return Number(res.meta.last_row_id);
}

export async function updateCategory(db: DB, id: number, data: { name: string; slug: string; description: string }): Promise<void> {
  await db.prepare('UPDATE categories SET name=?, slug=?, description=? WHERE id=?').bind(data.name, data.slug, data.description, id).run();
}

export async function deleteCategory(db: DB, id: number): Promise<void> {
  await db.prepare('DELETE FROM categories WHERE id = ?').bind(id).run();
}

export async function createTag(db: DB, data: { name: string; slug: string }): Promise<number> {
  const res = await db.prepare('INSERT INTO tags (name, slug) VALUES (?, ?)').bind(data.name, data.slug).run();
  return Number(res.meta.last_row_id);
}

export async function updateTag(db: DB, id: number, data: { name: string; slug: string }): Promise<void> {
  await db.prepare('UPDATE tags SET name=?, slug=? WHERE id=?').bind(data.name, data.slug, id).run();
}

export async function deleteTag(db: DB, id: number): Promise<void> {
  await db.prepare('DELETE FROM tags WHERE id = ?').bind(id).run();
}

export async function getDashboardStats(db: DB) {
  const [posts, published, drafts, pages, categories, tags, views] = await Promise.all([
    db.prepare("SELECT COUNT(*) as c FROM posts WHERE kind='post'").first<{ c: number }>(),
    db.prepare("SELECT COUNT(*) as c FROM posts WHERE kind='post' AND status='published'").first<{ c: number }>(),
    db.prepare("SELECT COUNT(*) as c FROM posts WHERE kind='post' AND status='draft'").first<{ c: number }>(),
    db.prepare("SELECT COUNT(*) as c FROM posts WHERE kind='page'").first<{ c: number }>(),
    db.prepare('SELECT COUNT(*) as c FROM categories').first<{ c: number }>(),
    db.prepare('SELECT COUNT(*) as c FROM tags').first<{ c: number }>(),
    db.prepare("SELECT COALESCE(SUM(view_count),0) as c FROM posts WHERE kind='post'").first<{ c: number }>(),
  ]);
  return {
    posts: posts?.c ?? 0,
    published: published?.c ?? 0,
    drafts: drafts?.c ?? 0,
    pages: pages?.c ?? 0,
    categories: categories?.c ?? 0,
    tags: tags?.c ?? 0,
    views: views?.c ?? 0,
  };
}

export function makePostSummary(post: PublicPost) {
  return {
    ...post,
    excerpt: getExcerpt(post.excerpt, post.content_html, 160),
    plain: stripHtml(post.content_html),
  };
}
