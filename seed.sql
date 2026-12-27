-- 示例数据（可选）
INSERT OR IGNORE INTO tags (id, name, slug) VALUES
  (1, 'Cloudflare', 'cloudflare'),
  (2, '博客搭建', 'site-building'),
  (3, '笔记', 'notes');

INSERT OR IGNORE INTO posts (slug, title, excerpt, content_html, cover_url, kind, status, view_count, published_at)
VALUES (
  'hello-world',
  '你好，世界：我的第一篇博客',
  '这是博客的第一篇示例文章，用来确认文章发布、标签分类、搜索和阅读量功能是否正常。',
  '<h2>欢迎来到新博客</h2><p>这是一篇示例文章。你可以在后台删除它，或者把它改成自己的第一篇正式文章。</p><h3>这个博客支持什么</h3><ul><li>文章发布与草稿</li><li>分类与标签</li><li>富文本编辑</li><li>文章搜索</li><li>阅读量统计</li><li>自定义域名</li></ul><p>后台地址是 <code>/admin</code>。</p>',
  '',
  'post',
  'published',
  12,
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
);

INSERT OR IGNORE INTO post_categories (post_id, category_id)
SELECT p.id, 1 FROM posts p WHERE p.slug = 'hello-world';

INSERT OR IGNORE INTO post_tags (post_id, tag_id)
SELECT p.id, 1 FROM posts p WHERE p.slug = 'hello-world';
INSERT OR IGNORE INTO post_tags (post_id, tag_id)
SELECT p.id, 2 FROM posts p WHERE p.slug = 'hello-world';
INSERT OR IGNORE INTO post_tags (post_id, tag_id)
SELECT p.id, 3 FROM posts p WHERE p.slug = 'hello-world';
