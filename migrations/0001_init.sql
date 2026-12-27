PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  excerpt TEXT NOT NULL DEFAULT '',
  content_html TEXT NOT NULL DEFAULT '',
  cover_url TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'post' CHECK (kind IN ('post', 'page')),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  view_count INTEGER NOT NULL DEFAULT 0,
  published_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_posts_status_kind_published_at
  ON posts (status, kind, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_slug ON posts (slug);
CREATE INDEX IF NOT EXISTS idx_posts_kind ON posts (kind);

CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS tags (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS post_categories (
  post_id INTEGER NOT NULL,
  category_id INTEGER NOT NULL,
  PRIMARY KEY (post_id, category_id),
  FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE,
  FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS post_tags (
  post_id INTEGER NOT NULL,
  tag_id INTEGER NOT NULL,
  PRIMARY KEY (post_id, tag_id),
  FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE,
  FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- 默认站点设置
INSERT OR IGNORE INTO settings (key, value) VALUES
  ('site_name', '慢码笔记 Notes'),
  ('site_description', '把学习写成可以回头读的样子'),
  ('site_about', '慢码笔记 Notes · 写慢一点，弄懂一点。'),
  ('site_footer', '© 2026 慢码笔记 Notes. All rights reserved.'),
  ('site_avatar_url', ''),
  ('nav_links', '[{"label":"首页","url":"/"},{"label":"关于","url":"/pages/about"},{"label":"文章","url":"/posts"}]'),
  ('social_links', '[]');

-- 默认分类
INSERT OR IGNORE INTO categories (id, name, slug, description) VALUES
  (1, '技术笔记', 'tech-notes', '记录技术学习与实践'),
  (2, '项目与折腾', 'projects', '项目记录与折腾经验'),
  (3, '随笔思考', 'thoughts', '一些想法与总结');

-- 默认关于页面
INSERT OR IGNORE INTO posts (id, slug, title, excerpt, content_html, kind, status, published_at)
VALUES (
  1,
  'about',
  '关于本站',
  '关于慢码笔记 Notes',
  '<h2>关于本站</h2><p>这里是一个基于 Cloudflare 免费资源搭建的个人博客。</p><p>把学习写成可以回头读的样子。</p><h3>你可以在这里看到</h3><ul><li>技术笔记</li><li>踩坑记录</li><li>项目实践</li><li>一些思考</li></ul>',
  'page',
  'published',
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
);
