(function () {
  const app = document.getElementById('app');
  const state = {
    user: null,
    route: 'dashboard',
    posts: [],
    postsTotal: 0,
    postsPage: 1,
    postsFilter: { kind: 'post', status: '', q: '' },
    categories: [],
    tags: [],
    settings: null,
    editingPost: null,
    notice: null,
    loading: false,
    isSuper: false,
    accountInfo: null,
  };

  function esc(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtDate(iso) {
    if (!iso) return '-';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('zh-CN', { hour12: false });
  }

  function slugify(input) {
    return String(input || '')
      .trim()
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/['\"]/g, '')
      .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .replace(/-{2,}/g, '');
  }

  async function api(path, options) {
    const res = await fetch(path, {
      headers: { 'Content-Type': 'application/json', ...(options && options.headers || {}) },
      credentials: 'same-origin',
      ...options,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) {
      const msg = data.message || ('请求失败 (' + res.status + ')');
      throw new Error(msg);
    }
    return data;
  }

  function setNotice(type, message) {
    state.notice = message ? { type, message } : null;
  }

  function noticeHtml() {
    if (!state.notice) return '';
    return '<div class="notice notice-' + esc(state.notice.type) + '">' + esc(state.notice.message) + '</div>';
  }

  function applySession(data) {
    state.user = data.user || null;
    state.isSuper = !!(data.user && data.user.isSuper);
    state.accountInfo = data.accounts || null;
  }

  function roleBadge() {
    return state.isSuper
      ? '<span class="role-badge role-super">特权账号</span>'
      : '<span class="role-badge role-admin">普通管理员</span>';
  }

  function navigate(route) {
    state.route = route;
    state.notice = null;
    render();
    loadRouteData();
  }

  async function loadRouteData() {
    try {
      if (state.route === 'dashboard') await loadDashboard();
      else if (state.route === 'posts') await loadPosts();
      else if (state.route === 'pages') await loadPosts('page');
      else if (state.route === 'post-edit') { /* editor rendered */ }
      else if (state.route === 'categories') await loadCategories();
      else if (state.route === 'tags') await loadTags();
      else if (state.route === 'account') await loadAccountInfo();
      else if (state.route === 'settings') await loadSettings();
    } catch (e) {
      setNotice('error', e.message);
      render();
    }
  }

  function render() {
    if (!state.user) {
      renderLogin();
      return;
    }
    app.innerHTML = `
      <div class="admin-app">
        <aside class="sidebar">
          <div class="side-brand">
            <div class="side-brand-name">博客后台</div>
            <div class="side-brand-sub">Cloudflare Blog Admin</div>
          </div>
          <nav class="side-nav">
            ${navList()}
          </nav>
          <div class="side-footer">
            <div class="side-user">已登录：${esc(state.user.username)} ${roleBadge()}</div>
            <a class="side-link" href="/" target="_blank" rel="noopener">查看前台 ↗</a>
            <button class="side-link" id="logoutBtn">退出登录</button>
          </div>
        </aside>
        <div class="main">
          <div class="whoami ${state.isSuper ? 'whoami-super' : 'whoami-admin'}">
            <span>当前身份：<strong>${esc(state.user.username)}</strong> ${roleBadge()}</span>
            <span class="whoami-tip">${state.isSuper ? '特权账号可修改自身，也可修改 admin 账号' : 'admin 账号可修改自身，但无法修改特权账号'}</span>
          </div>
          ${renderMain()}
        </div>
      </div>
    `;
    bindCommon();
    bindRoute();
  }

  function navBtn(route, label) {
    const active = state.route === route || (route === 'posts' && state.route === 'post-edit' && state.editingPost && state.editingPost.kind !== 'page') || (route === 'pages' && state.route === 'post-edit' && state.editingPost && state.editingPost.kind === 'page');
    return `<button class="side-link ${active ? 'active' : ''}" data-route="${route}">${label}</button>`;
  }

  function navList() {
    const items = [
      navBtn('dashboard', '仪表盘'),
      navBtn('posts', '文章管理'),
      navBtn('pages', '页面管理'),
      navBtn('categories', '分类管理'),
      navBtn('tags', '标签管理'),
      navBtn('account', '账号维护'),
      navBtn('settings', '站点设置'),
    ];
    return items.join('');
  }

  function renderMain() {
    if (state.route === 'dashboard') return renderDashboard();
    if (state.route === 'posts') return renderPosts('post');
    if (state.route === 'pages') return renderPosts('page');
    if (state.route === 'post-edit') return renderPostEditor();
    if (state.route === 'categories') return renderCategories();
    if (state.route === 'tags') return renderTags();
    if (state.route === 'account') return renderAccount();
    if (state.route === 'settings') return renderSettings();
    return renderDashboard();
  }

  function bindCommon() {
    app.querySelectorAll('[data-route]').forEach((el) => {
      el.addEventListener('click', () => navigate(el.getAttribute('data-route')));
    });
    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) logoutBtn.addEventListener('click', logout);
  }

  function renderLogin() {
    app.innerHTML = `
      <div class="login-wrap">
        <div class="login-card">
          <div class="login-brand">Cloudflare Blog</div>
          <h1 class="login-title">后台登录</h1>
          <p class="login-desc">使用管理员账号登录后即可管理文章、分类、标签和站点设置。</p>
          <p class="login-hint">忘记 admin 密码？可使用特权账号 super_admin 登录（凭代码中的密码）。</p>
          <div id="loginNotice"></div>
          <form id="loginForm">
            <div class="field">
              <label for="username">用户名</label>
              <input class="input" id="username" name="username" autocomplete="username" required />
            </div>
            <div class="field">
              <label for="password">密码</label>
              <input class="input" id="password" name="password" type="password" autocomplete="current-password" required />
            </div>
            <button class="btn btn-primary btn-block" type="submit">登录</button>
          </form>
        </div>
      </div>
    `;
    const form = document.getElementById('loginForm');
    const notice = document.getElementById('loginNotice');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      notice.innerHTML = '';
      const username = document.getElementById('username').value.trim();
      const password = document.getElementById('password').value;
      try {
        const data = await api('/api/admin/login', { method: 'POST', body: JSON.stringify({ username, password }) });
        applySession(data);
        navigate('dashboard');
      } catch (err) {
        notice.innerHTML = '<div class="notice notice-error">' + esc(err.message) + '</div>';
      }
    });
  }

  async function logout() {
    try { await api('/api/admin/logout', { method: 'POST', body: '{}' }); } catch (_) {}
    state.user = null;
    state.isSuper = false;
    state.accountInfo = null;
    state.notice = null;
    render();
  }

  /* ---------- Dashboard ---------- */
  function renderDashboard() {
    const s = state.stats || {};
    const recent = Array.isArray(s.recent) ? s.recent : [];
    const recentList = recent.length
      ? recent.map((p) => `<div class="mini-item"><span>${esc(p.title || p.slug || '(无标题)')}</span><strong>${esc(p.view_count ?? 0)} 次</strong></div>`).join('')
      : '<div class="empty">暂无已发布文章</div>';
    return `      <div class="topbar">
        <div>
          <h1 class="topbar-title">仪表盘</h1>
          <p class="topbar-sub">博客概览与常用操作</p>
        </div>
        <div class="topbar-actions">
          <button class="btn btn-secondary" id="quickNewCatBtn">新建分类</button>
          <button class="btn btn-secondary" id="quickNewTagBtn">新建标签</button>
          <button class="btn btn-primary" id="newPostBtn">写文章</button>
          <button class="btn btn-secondary" id="accountNavBtn">账号维护</button>
        </div>
      </div>
      <div class="content">
        ${noticeHtml()}
        <div class="grid-stats">
          <div class="stat-card"><div class="stat-label">文章总数</div><div class="stat-value">${esc(s.posts ?? '-')}</div></div>
          <div class="stat-card"><div class="stat-label">已发布</div><div class="stat-value">${esc(s.published ?? '-')}</div></div>
          <div class="stat-card"><div class="stat-label">草稿</div><div class="stat-value">${esc(s.drafts ?? '-')}</div></div>
          <div class="stat-card"><div class="stat-label">总阅读量</div><div class="stat-value">${esc(s.views ?? '-')}</div></div>
          <div class="stat-card"><div class="stat-label">分类数</div><div class="stat-value">${esc(s.categories ?? '-')}</div></div>
          <div class="stat-card"><div class="stat-label">标签数</div><div class="stat-value">${esc(s.tags ?? '-')}</div></div>
          <div class="stat-card"><div class="stat-label">页面数</div><div class="stat-value">${esc(s.pages ?? '-')}</div></div>
        </div>
        <div class="panel" style="margin-bottom:20px;">
          <div class="panel-header"><h2 class="panel-title">最新文章</h2></div>
          <div class="panel-body">
            ${recentList}
          </div>
        </div>
        <div class="split">
          <div class="panel">
            <div class="panel-header"><h2 class="panel-title">快速开始</h2></div>
            <div class="panel-body">
              <div class="help-box">
                <p><strong>1.</strong> 进入 <a href="javascript:void(0)" data-goto="settings">站点设置</a> 修改博客名称、描述和导航。</p>
                <p><strong>2.</strong> 进入 <a href="javascript:void(0)" data-goto="posts">文章管理</a> 发布你的第一篇文章。</p>
                <p><strong>3.</strong> 在文章编辑页可以上传封面图、设置分类标签、填写摘要。</p>
                <p><strong>4.</strong> 前台支持搜索、RSS、sitemap、阅读量统计。</p>
                <p><strong>5.</strong> 绑定自定义域名后，把 <code>SITE_URL</code> 改成你的正式域名。</p>
              </div>
            </div>
          </div>
          <div class="panel">
            <div class="panel-header"><h2 class="panel-title">站点信息</h2></div>
            <div class="panel-body">
              <div class="mini-list">
                <div class="mini-item"><span>分类数</span><strong>${esc(s.categories ?? '-')}</strong></div>
                <div class="mini-item"><span>标签数</span><strong>${esc(s.tags ?? '-')}</strong></div>
                <div class="mini-item"><span>页面数</span><strong>${esc(s.pages ?? '-')}</strong></div>
                <div class="mini-item"><span>前台地址</span><a href="/" target="_blank">打开首页 ↗</a></div>
                <div class="mini-item"><span>RSS</span><a href="/rss.xml" target="_blank">/rss.xml ↗</a></div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  async function loadDashboard() {
    const data = await api('/api/admin/dashboard');
    state.stats = data.stats;
    if (data.recent) state.stats.recent = data.recent;
    render();
  }

  /* ---------- Posts / Pages ---------- */
  function renderPosts(kind) {
    const isPage = kind === 'page';
    const title = isPage ? '页面管理' : '文章管理';
    const sub = isPage ? '管理独立页面（如关于页）' : '管理博客文章，支持草稿、发布、搜索和阅读量查看';
    const rows = (state.posts || []).map((p) => `
      <tr>
        <td>
          <div class="table-title">${esc(p.title || '(无标题)')}</div>
          <div class="table-meta">/${isPage ? 'pages' : 'posts'}/${esc(p.slug)} · ${esc(fmtDate(p.published_at || p.created_at))}</div>
        </td>
        <td>${p.status === 'published' ? '<span class="badge badge-green">已发布</span>' : '<span class="badge badge-gray">草稿</span>'}</td>
        <td>${esc(p.view_count ?? 0)}</td>
        <td>${esc(fmtDate(p.updated_at))}</td>
        <td>
          <div class="actions">
            <button class="btn btn-secondary btn-sm" data-edit-post="${p.id}">编辑</button>
            <a class="btn btn-secondary btn-sm" href="${isPage ? '/pages/' : '/posts/'}${encodeURIComponent(p.slug)}" target="_blank" rel="noopener">查看</a>
            <button class="btn btn-danger btn-sm" data-del-post="${p.id}">删除</button>
          </div>
        </td>
      </tr>
    `).join('');

    return `
      <div class="topbar">
        <div>
          <h1 class="topbar-title">${title}</h1>
          <p class="topbar-sub">${sub}</p>
        </div>
        <div class="topbar-actions">
          <button class="btn btn-primary" id="newPostBtn">${isPage ? '新建页面' : '写文章'}</button>
        </div>
      </div>
      <div class="content">
        ${noticeHtml()}
        <div class="panel">
          <div class="panel-header">
            <h2 class="panel-title">${title}</h2>
            <div class="toolbar">
              <input class="input" id="postSearchInput" placeholder="搜索标题/内容" value="${esc(state.postsFilter.q || '')}" />
              <select class="select" id="postStatusFilter">
                <option value="">全部状态</option>
                <option value="published" ${state.postsFilter.status === 'published' ? 'selected' : ''}>已发布</option>
                <option value="draft" ${state.postsFilter.status === 'draft' ? 'selected' : ''}>草稿</option>
              </select>
              <button class="btn btn-secondary" id="postSearchBtn">筛选</button>
            </div>
          </div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>标题</th><th>状态</th><th>阅读量</th><th>更新时间</th><th>操作</th></tr></thead>
              <tbody>${rows || '<tr><td colspan="5" class="empty">暂无内容</td></tr>'}</tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  }

  async function loadPosts(kind) {
    const k = kind || state.postsFilter.kind || 'post';
    state.postsFilter.kind = k;
    const q = state.postsFilter.q ? '&q=' + encodeURIComponent(state.postsFilter.q) : '';
    const st = state.postsFilter.status ? '&status=' + encodeURIComponent(state.postsFilter.status) : '';
    const data = await api('/api/admin/posts?kind=' + encodeURIComponent(k) + q + st + '&page=' + state.postsPage + '&limit=50');
    state.posts = data.posts || [];
    state.postsTotal = data.total || 0;
    render();
  }

  /* ---------- Post editor ---------- */
  function renderPostEditor() {
    const p = state.editingPost || {};
    const isPage = p.kind === 'page';
    const cats = state.categories || [];
    const tags = state.tags || [];
    const catChecks = cats.map((c) => `
      <label class="check-item"><input type="checkbox" name="categoryIds" value="${c.id}" ${(p.categoryIds || []).includes(c.id) ? 'checked' : ''} /> ${esc(c.name)}</label>
    `).join('');
    const tagChecks = tags.map((t) => `
      <label class="check-item"><input type="checkbox" name="tagIds" value="${t.id}" ${(p.tagIds || []).includes(t.id) ? 'checked' : ''} /> ${esc(t.name)}</label>
    `).join('');

    return `
      <div class="topbar">
        <div>
          <h1 class="topbar-title">${p.id ? '编辑' : '新建'}${isPage ? '页面' : '文章'}</h1>
          <p class="topbar-sub">支持富文本编辑、封面图上传、分类标签和草稿/发布</p>
        </div>
        <div class="topbar-actions">
          <button class="btn btn-secondary" id="backToListBtn">返回列表</button>
          <button class="btn btn-primary" id="savePostBtn">保存</button>
        </div>
      </div>
      <div class="content">
        ${noticeHtml()}
        <div class="split">
          <div class="panel">
            <div class="panel-body">
              <div class="field">
                <label for="postTitle">标题</label>
                <input class="input" id="postTitle" value="${esc(p.title || '')}" placeholder="输入标题" />
              </div>
              <div class="field">
                <label for="postSlug">Slug（URL 路径）</label>
                <input class="input" id="postSlug" value="${esc(p.slug || '')}" placeholder="例如：my-first-post" />
                <div class="field-hint">文章链接将是 /${isPage ? 'pages' : 'posts'}/<slug>。留空会根据标题自动生成（中文会保留）。</div>
              </div>
              <div class="field">
                <label for="postExcerpt">摘要</label>
                <textarea class="textarea" id="postExcerpt" placeholder="可选，用于列表页和 SEO 描述">${esc(p.excerpt || '')}</textarea>
              </div>
              <div class="field">
                <label>正文（富文本）</label>
                <div class="toolbar" style="margin-bottom:10px;">
                  <label class="btn btn-secondary btn-sm" style="cursor:pointer;">
                    导入 Markdown/Typora 文件
                    <input type="file" id="importMarkdownFile" accept=".md,.markdown,.txt,text/markdown,text/plain" style="display:none;" />
                  </label>
                  <button type="button" class="btn btn-secondary btn-sm" id="pasteMarkdownBtn">粘贴 Markdown</button>
                  <span class="field-hint" style="margin:0;">支持 .md 导入（可识别 Typora/frontmatter 的标题、日期、标签等）</span>
                </div>
                <div class="editor-wrap"><div id="editor"></div></div>
                <div class="field-hint">支持标题、列表、引用、代码块、链接、图片、表格、Mermaid。图片可本地上传或直接使用网络图床链接。</div>
              </div>
            </div>
          </div>
          <div>
            <div class="panel" style="margin-bottom:20px;">
              <div class="panel-header"><h2 class="panel-title">发布设置</h2></div>
              <div class="panel-body">
                <div class="field">
                  <label for="postStatus">状态</label>
                  <select class="select" id="postStatus">
                    <option value="draft" ${p.status !== 'published' ? 'selected' : ''}>草稿</option>
                    <option value="published" ${p.status === 'published' ? 'selected' : ''}>已发布</option>
                  </select>
                </div>
                <div class="field">
                  <label for="postKind">类型</label>
                  <select class="select" id="postKind">
                    <option value="post" ${!isPage ? 'selected' : ''}>文章（post）</option>
                    <option value="page" ${isPage ? 'selected' : ''}>页面（page）</option>
                  </select>
                </div>
                <div class="field">
                  <label for="postPublishedAt">发布时间</label>
                  <input class="input" id="postPublishedAt" type="datetime-local" value="${toLocalInputValue(p.published_at)}" />
                  <div class="field-hint">留空时，首次发布会自动使用当前时间。</div>
                </div>
              </div>
            </div>

            <div class="panel" style="margin-bottom:20px;">
              <div class="panel-header"><h2 class="panel-title">封面图</h2></div>
              <div class="panel-body">
                <div class="field">
                  <label for="postCoverUrl">封面图 URL</label>
                  <input class="input" id="postCoverUrl" value="${esc(p.cover_url || '')}" placeholder="https://... 或 /media/..." />
                </div>
                <div class="field">
                  <label for="coverFile">上传封面图（R2）</label>
                  <input class="input" id="coverFile" type="file" accept="image/*" />
                  <div class="field-hint">可选。支持本地上传或网络图片链接。首页会在标题右侧显示这张图（不插入正文）。</div>
                </div>
                <div id="coverPreview" style="margin-top:10px;">
                  ${p.cover_url ? '<img src="' + esc(p.cover_url) + '" alt="cover" style="max-width:100%;border-radius:10px;border:1px solid #e5e7eb;" />' : ''}
                </div>
              </div>
            </div>

            <div class="panel" style="margin-bottom:20px;">
              <div class="panel-header"><h2 class="panel-title">分类</h2></div>
              <div class="panel-body">
                <div class="check-list">${catChecks || '<span class="muted">暂无分类，可先去“分类管理”创建。</span>'}</div>
              </div>
            </div>

            <div class="panel">
              <div class="panel-header"><h2 class="panel-title">标签</h2></div>
              <div class="panel-body">
                <div class="check-list">${tagChecks || '<span class="muted">暂无标签，可先去“标签管理”创建。</span>'}</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function toLocalInputValue(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    const yyyy = d.getFullYear();
    const mm = pad(d.getMonth() + 1);
    const dd = pad(d.getDate());
    const hh = pad(d.getHours());
    const mi = pad(d.getMinutes());
    return `${yyyy}-${mm}-${dd}T${hh}:${mi}`;
  }

  let quill = null;

  function parseFrontmatter(text) {
    const raw = String(text || '').replace(/^\uFEFF/, '');
    const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
    if (!m) return { meta: {}, content: raw };
    const meta = {};
    const lines = m[1].split(/\r?\n/);
    for (const line of lines) {
      const idx = line.indexOf(':');
      if (idx === -1) continue;
      const key = line.slice(0, idx).trim().toLowerCase();
      let val = line.slice(idx + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
      if (val.startsWith('[') && val.endsWith(']')) {
        val = val.slice(1, -1).split(',').map(x => x.trim().replace(/^['"]|['"]$/g,'')).filter(Boolean);
      }
      meta[key] = val;
    }
    return { meta, content: m[2] || '' };
  }

  function markdownToHtml(md) {
    const text = String(md || '');
    if (window.marked) {
      window.marked.setOptions({
        gfm: true,
        breaks: true,
        headerIds: false,
        mangle: false,
      });
      return window.marked.parse(text);
    }
    // fallback: very basic
    return '<pre>' + esc(text) + '</pre>';
  }

  function extractTitleFromMarkdown(md, filename) {
    const m = String(md || '').match(/^#s+(.+)$/m);
    if (m) return m[1].trim();
    if (filename) return filename.replace(/.(md|markdown|txt)$/i, '').replace(/[-_]+/g, ' ').trim();
    return '';
  }

  function normalizeDateInput(val) {
    if (!val) return '';
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return '';
    return d.toISOString();
  }

  function openMarkdownPasteDialog() {
    const existing = document.getElementById('mdPasteModal');
    if (existing) existing.remove();
    const wrap = document.createElement('div');
    wrap.id = 'mdPasteModal';
    wrap.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;z-index:9999;padding:20px;';
    wrap.innerHTML = `
      <div style="background:#fff;max-width:900px;width:100%;border-radius:14px;padding:20px;box-shadow:0 10px 30px rgba(0,0,0,.2);">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:12px;">
          <h3 style="margin:0;font-size:20px;">粘贴 Markdown</h3>
          <button class="btn btn-secondary btn-sm" id="mdPasteClose">关闭</button>
        </div>
        <div class="field-hint" style="margin-bottom:10px;">可直接粘贴 Typora/Markdown 内容（支持 frontmatter、代码块、表格、图片链接、mermaid）。</div>
        <textarea id="mdPasteText" class="textarea" style="min-height:360px;font-family:ui-monospace,monospace;"></textarea>
        <div class="toolbar" style="margin-top:12px;justify-content:flex-end;">
          <button class="btn btn-secondary" id="mdPasteCancel">取消</button>
          <button class="btn btn-primary" id="mdPasteApply">导入</button>
        </div>
      </div>`;
    document.body.appendChild(wrap);
    wrap.querySelector('#mdPasteClose').onclick = () => wrap.remove();
    wrap.querySelector('#mdPasteCancel').onclick = () => wrap.remove();
    wrap.addEventListener('click', (e) => { if (e.target === wrap) wrap.remove(); });
    wrap.querySelector('#mdPasteApply').onclick = async () => {
      const text = wrap.querySelector('#mdPasteText').value || '';
      if (!text.trim()) { alert('请先粘贴 Markdown 内容'); return; }
      wrap.remove();
      try {
        await applyImportedMarkdown(text, 'pasted.md');
      } catch (err) {
        setNotice('error', 'Markdown 导入失败：' + err.message);
        render();
        initEditor();
      }
    };
  }

  async function applyImportedMarkdown(text, filename) {
    const { meta, content } = parseFrontmatter(text);
    const title = meta.title || extractTitleFromMarkdown(content, filename) || '';
    const bodyMd = content.replace(/^#\s+.+\n+/, (m) => {
      // if title came from first heading and meta.title not set, strip duplicate heading
      if (!meta.title) return '';
      return m;
    });
    const html = markdownToHtml(bodyMd);

    syncEditorStateFromDom();
    state.editingPost.title = state.editingPost.title || title;
    const slugMeta = meta.slug || meta.abbrlink || '';
    if (!state.editingPost.slug && slugMeta) state.editingPost.slug = slugify(String(slugMeta));
    if (!state.editingPost.slug && title) state.editingPost.slug = slugify(title);
    if (!state.editingPost.excerpt && meta.excerpt) state.editingPost.excerpt = String(meta.excerpt);
    if (!state.editingPost.excerpt && meta.description) state.editingPost.excerpt = String(meta.description);
    if (!state.editingPost.cover_url && (meta.cover || meta.image || meta.banner)) state.editingPost.cover_url = String(meta.cover || meta.image || meta.banner);
    if (meta.date) {
      const iso = normalizeDateInput(meta.date);
      if (iso) state.editingPost.published_at = iso;
    }

    // tags/categories by name (auto create if missing)
    const tagNames = Array.isArray(meta.tags) ? meta.tags : (meta.tags ? String(meta.tags).split(/[,，]/).map(s=>s.trim()).filter(Boolean) : []);
    const catNames = Array.isArray(meta.categories) ? meta.categories : (meta.categories ? String(meta.categories).split(/[,，]/).map(s=>s.trim()).filter(Boolean) : []);

    if (tagNames.length) {
      await ensureTagsByNames(tagNames);
    }
    if (catNames.length) {
      await ensureCategoriesByNames(catNames);
    }

    const hasExisting = (state.editingPost.content_html || '').replace(/<[^>]+>/g,'').trim().length > 0;
    if (hasExisting && !confirm('当前正文已有内容，导入 Markdown 将覆盖正文。是否继续？')) {
      render();
      initEditor();
      return;
    }

    state.editingPost.content_html = html;
    setNotice('success', 'Markdown 已导入（可继续编辑后保存）');
    render();
    initEditor();
  }

  async function ensureTagsByNames(names) {
    const existing = state.tags || [];
    const ids = new Set(state.editingPost.tagIds || []);
    for (const name of names) {
      const n = String(name).trim();
      if (!n) continue;
      let found = existing.find(t => t.name.toLowerCase() === n.toLowerCase() || t.slug === slugify(n));
      if (!found) {
        try {
          const res = await api('/api/admin/tags', { method: 'POST', body: JSON.stringify({ name: n, slug: slugify(n) }) });
          existing.push({ id: res.id, name: n, slug: slugify(n) });
          found = existing.find(t => t.id === res.id);
        } catch (_) {
          await loadTags(true);
          found = (state.tags || []).find(t => t.name.toLowerCase() === n.toLowerCase());
        }
      }
      if (found) ids.add(found.id);
    }
    state.editingPost.tagIds = Array.from(ids);
  }

  async function ensureCategoriesByNames(names) {
    const existing = state.categories || [];
    const ids = new Set(state.editingPost.categoryIds || []);
    for (const name of names) {
      const n = String(name).trim();
      if (!n) continue;
      let found = existing.find(c => c.name.toLowerCase() === n.toLowerCase() || c.slug === slugify(n));
      if (!found) {
        try {
          const res = await api('/api/admin/categories', { method: 'POST', body: JSON.stringify({ name: n, slug: slugify(n), description: '' }) });
          existing.push({ id: res.id, name: n, slug: slugify(n), description: '' });
          found = existing.find(c => c.id === res.id);
        } catch (_) {
          await loadCategories(true);
          found = (state.categories || []).find(c => c.name.toLowerCase() === n.toLowerCase());
        }
      }
      if (found) ids.add(found.id);
    }
    state.editingPost.categoryIds = Array.from(ids);
  }

  function initEditor() {
    const el = document.getElementById('editor');
    if (!el || !window.Quill) return;
    quill = new Quill('#editor', {
      theme: 'snow',
      placeholder: '开始写作...',
      modules: {
        toolbar: {
          container: [
            [{ header: [1, 2, 3, false] }],
            ['bold', 'italic', 'underline', 'strike'],
            ['blockquote', 'code-block'],
            [{ list: 'ordered' }, { list: 'bullet' }],
            [{ color: [] }, { background: [] }],
            ['link', 'image'],
            ['clean']
          ],
          handlers: {
            image: function () { uploadEditorImage(); }
          }
        }
      }
    });
    const content = (state.editingPost && state.editingPost.content_html) || '';
    if (content) {
      quill.clipboard.dangerouslyPasteHTML(content);
    }
  }

  function showImagePicker(onPick, opts) {
    const existing = document.getElementById('imgPickerModal');
    if (existing) existing.remove();
    const wrap = document.createElement('div');
    wrap.id = 'imgPickerModal';
    wrap.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;z-index:9999;padding:20px;';
    wrap.innerHTML = `
      <div style="background:#fff;max-width:560px;width:100%;border-radius:14px;padding:20px;box-shadow:0 10px 30px rgba(0,0,0,.2);">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:12px;">
          <h3 style="margin:0;font-size:20px;">${esc((opts && opts.title) || '插入图片')}</h3>
          <button class="btn btn-secondary btn-sm" id="imgPickerClose">关闭</button>
        </div>
        <div class="field">
          <label>方式一：输入图片链接（支持图床 URL）</label>
          <input class="input" id="imgPickerUrl" placeholder="https://..." />
        </div>
        <div class="field">
          <label>方式二：从本地选择图片上传</label>
          <input class="input" id="imgPickerFile" type="file" accept="image/*" />
          <div class="field-hint">本地图片会上传到 R2（需已配置 R2）。</div>
        </div>
        <div class="toolbar" style="margin-top:12px;justify-content:flex-end;">
          <button class="btn btn-secondary" id="imgPickerCancel">取消</button>
          <button class="btn btn-primary" id="imgPickerOk">确定</button>
        </div>
      </div>`;
    document.body.appendChild(wrap);
    const close = () => wrap.remove();
    wrap.querySelector('#imgPickerClose').onclick = close;
    wrap.querySelector('#imgPickerCancel').onclick = close;
    wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); });
    wrap.querySelector('#imgPickerOk').onclick = async () => {
      const url = wrap.querySelector('#imgPickerUrl').value.trim();
      const file = wrap.querySelector('#imgPickerFile').files[0];
      try {
        if (file) {
          const uploaded = await uploadImageFile(file);
          close();
          onPick(uploaded);
          return;
        }
        if (url) {
          close();
          onPick(url);
          return;
        }
        alert('请输入图片链接或选择本地图片');
      } catch (e) {
        alert('图片处理失败：' + e.message);
      }
    };
  }

  async function uploadEditorImage() {
    showImagePicker(async (src) => {
      const range = quill.getSelection(true);
      quill.insertEmbed(range ? range.index : quill.getLength(), 'image', src, 'user');
    }, { title: '插入图片（本地上传或网络链接）' });
  }

  async function uploadImageFile(file) {
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch('/api/admin/upload', { method: 'POST', body: fd, credentials: 'same-origin' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) throw new Error(data.message || '上传失败');
    return data.url;
  }

  function loadImageFile(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => { resolve({ img, url, width: img.naturalWidth, height: img.naturalHeight }); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('图片读取失败')); };
      img.src = url;
    });
  }

  function openImageCropDialog(file, opts) {
    const aspect = (opts && opts.aspect) || (16 / 10);
    return new Promise(async (resolve) => {
      let loaded;
      try { loaded = await loadImageFile(file); } catch (e) { alert(e.message); resolve(null); return; }
      const { img, url, width, height } = loaded;
      const ratio = width / height;
      const targetRatio = aspect;
      const needCrop = Math.abs(ratio - targetRatio) > 0.03;
      // If no crop needed, ask? still allow crop
      const wrap = document.createElement('div');
      wrap.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;z-index:10000;padding:20px;';
      wrap.innerHTML = `
        <div style="background:#fff;max-width:960px;width:100%;border-radius:14px;padding:20px;box-shadow:0 10px 30px rgba(0,0,0,.2);max-height:92vh;overflow:auto;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:10px;">
            <h3 style="margin:0;font-size:20px;">封面图裁剪</h3>
            <button class="btn btn-secondary btn-sm" id="cropClose">关闭</button>
          </div>
          <div class="field-hint" style="margin-bottom:10px;">原图尺寸：${width} × ${height}（${ratio.toFixed(2)}:1）。推荐封面比例 16:10（横图）。${needCrop ? '当前比例不一致，可拖动裁剪框调整。' : '当前比例接近推荐值，也可手动微调。'}</div>
          <div style="display:grid;grid-template-columns:1fr 280px;gap:16px;align-items:start;">
            <div style="background:#111;border-radius:10px;padding:10px;min-height:320px;display:flex;align-items:center;justify-content:center;">
              <canvas id="cropCanvas" style="max-width:100%;max-height:60vh;cursor:move;"></canvas>
            </div>
            <div>
              <div class="field"><label>缩放</label><input id="cropZoom" type="range" min="100" max="200" value="100" style="width:100%;"></div>
              <div class="field"><label>预览（首页封面比例）</label><canvas id="cropPreview" width="320" height="200" style="width:100%;border:1px solid #e5e7eb;border-radius:10px;background:#f5f5f5;"></canvas></div>
              <div class="help-box">拖动左侧图片调整裁剪位置；滚动/拖动缩放条调整裁剪范围。</div>
            </div>
          </div>
          <div class="toolbar" style="margin-top:14px;justify-content:flex-end;">
            <button class="btn btn-secondary" id="cropSkip">不裁剪，直接使用原图</button>
            <button class="btn btn-primary" id="cropOk">裁剪并使用</button>
          </div>
        </div>`;
      document.body.appendChild(wrap);

      const canvas = wrap.querySelector('#cropCanvas');
      const ctx = canvas.getContext('2d');
      const preview = wrap.querySelector('#cropPreview');
      const pctx = preview.getContext('2d');
      const zoom = wrap.querySelector('#cropZoom');

      // fit image into canvas display
      const maxW = 760, maxH = 520;
      const scale = Math.min(maxW / width, maxH / height, 1);
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);

      // crop box in image coords
      let cropW = width;
      let cropH = height;
      function resetCrop() {
        const z = Number(zoom.value) / 100;
        if (width / height > targetRatio) {
          cropH = height / z;
          cropW = cropH * targetRatio;
        } else {
          cropW = width / z;
          cropH = cropW / targetRatio;
        }
        cropX = (width - cropW) / 2;
        cropY = (height - cropH) / 2;
      }
      let cropX = 0, cropY = 0;
      resetCrop();

      function clamp() {
        cropW = Math.min(cropW, width);
        cropH = Math.min(cropH, height);
        if (cropX < 0) cropX = 0;
        if (cropY < 0) cropY = 0;
        if (cropX + cropW > width) cropX = width - cropW;
        if (cropY + cropH > height) cropY = height - cropH;
      }

      function draw() {
        clamp();
        ctx.clearRect(0,0,canvas.width,canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        // dark mask
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.fillRect(0,0,canvas.width,canvas.height);
        const sx = cropX * scale, sy = cropY * scale, sw = cropW * scale, sh = cropH * scale;
        ctx.save();
        ctx.beginPath();
        ctx.rect(sx, sy, sw, sh);
        ctx.clip();
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        ctx.restore();
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2;
        ctx.strokeRect(sx, sy, sw, sh);
        // preview
        pctx.clearRect(0,0,preview.width,preview.height);
        pctx.drawImage(img, cropX, cropY, cropW, cropH, 0, 0, preview.width, preview.height);
      }

      let dragging = false, lastX = 0, lastY = 0;
      canvas.addEventListener('mousedown', (e) => { dragging = true; lastX = e.clientX; lastY = e.clientY; });
      window.addEventListener('mouseup', () => { dragging = false; });
      window.addEventListener('mousemove', (e) => {
        if (!dragging) return;
        const dx = (e.clientX - lastX) / scale;
        const dy = (e.clientY - lastY) / scale;
        cropX -= dx; cropY -= dy;
        lastX = e.clientX; lastY = e.clientY;
        clamp(); draw();
      });
      // touch
      canvas.addEventListener('touchstart', (e)=>{ const t=e.touches[0]; dragging=true; lastX=t.clientX; lastY=t.clientY; }, {passive:true});
      canvas.addEventListener('touchend', ()=>{ dragging=false; }, {passive:true});
      canvas.addEventListener('touchmove', (e)=>{ if(!dragging) return; const t=e.touches[0]; const dx=(t.clientX-lastX)/scale; const dy=(t.clientY-lastY)/scale; cropX-=dx; cropY-=dy; lastX=t.clientX; lastY=t.clientY; clamp(); draw(); e.preventDefault(); }, {passive:false});

      zoom.addEventListener('input', () => {
        const cx = cropX + cropW/2, cy = cropY + cropH/2;
        const z = Number(zoom.value) / 100;
        if (width / height > targetRatio) { cropH = height / z; cropW = cropH * targetRatio; }
        else { cropW = width / z; cropH = cropW / targetRatio; }
        cropX = cx - cropW/2; cropY = cy - cropH/2;
        draw();
      });

      function cleanup() { URL.revokeObjectURL(url); wrap.remove(); }
      wrap.querySelector('#cropClose').onclick = () => { cleanup(); resolve(null); };
      wrap.querySelector('#cropSkip').onclick = () => { cleanup(); resolve(file); };
      wrap.querySelector('#cropOk').onclick = async () => {
        const out = document.createElement('canvas');
        const outW = Math.min(1600, Math.round(cropW));
        const outH = Math.round(outW / targetRatio);
        out.width = outW; out.height = outH;
        const octx = out.getContext('2d');
        octx.drawImage(img, cropX, cropY, cropW, cropH, 0, 0, outW, outH);
        out.toBlob((blob) => {
          cleanup();
          if (!blob) { resolve(file); return; }
          const cropped = new File([blob], (file.name || 'cover').replace(/.[^.]+$/, '') + '-cropped.jpg', { type: 'image/jpeg' });
          resolve(cropped);
        }, 'image/jpeg', 0.9);
      };

      draw();
    });
  }

  async function prepareCoverFile(file) {
    const { width, height } = await loadImageFile(file).then(v => { URL.revokeObjectURL(v.url); return v; });
    const ratio = width / height;
    const recommended = 16 / 10;
    const needCrop = Math.abs(ratio - recommended) > 0.03 || width < 800;
    if (needCrop) {
      const picked = await openImageCropDialog(file, { aspect: recommended });
      return picked; // null means cancelled
    }
    // even if ok, let user use directly
    return file;
  }

  async function openPostEditor(id, kind) {
    try {
      setNotice(null);
      await Promise.all([loadCategories(true), loadTags(true)]);
      if (id) {
        const data = await api('/api/admin/posts/' + id);
        const p = data.post;
        state.editingPost = {
          ...p,
          categoryIds: (p.categories || []).map((c) => c.id),
          tagIds: (p.tags || []).map((t) => t.id),
        };
      } else {
        const now = new Date();
        state.editingPost = {
          id: null,
          title: '',
          slug: '',
          excerpt: '',
          content_html: '',
          cover_url: '',
          kind: kind || 'post',
          status: 'draft',
          published_at: now.toISOString(),
          categoryIds: [],
          tagIds: [],
        };
      }
      state.route = 'post-edit';
      render();
    } catch (e) {
      setNotice('error', e.message);
      render();
    }
  }

  async function savePost() {
    const p = state.editingPost || {};
    const title = document.getElementById('postTitle').value.trim();
    let slug = document.getElementById('postSlug').value.trim();
    const excerpt = document.getElementById('postExcerpt').value.trim();
    const cover_url = document.getElementById('postCoverUrl').value.trim();
    const status = document.getElementById('postStatus').value;
    const kind = document.getElementById('postKind').value;
    const publishedAtLocal = document.getElementById('postPublishedAt').value;
    const content_html = quill ? quill.root.innerHTML : (p.content_html || '');

    if (!title) { setNotice('error', '标题不能为空'); render(); initEditor(); return; }
    if (!slug) slug = slugify(title) || ('post-' + Date.now());

    const categoryIds = Array.from(document.querySelectorAll('input[name="categoryIds"]:checked')).map((el) => Number(el.value));
    const tagIds = Array.from(document.querySelectorAll('input[name="tagIds"]:checked')).map((el) => Number(el.value));

    const payload = {
      title, slug, excerpt, content_html, cover_url, status, kind,
      published_at: publishedAtLocal ? new Date(publishedAtLocal).toISOString() : null,
      categoryIds, tagIds,
    };

    try {
      if (p.id) {
        await api('/api/admin/posts/' + p.id, { method: 'PUT', body: JSON.stringify(payload) });
        setNotice('success', '保存成功');
      } else {
        const data = await api('/api/admin/posts', { method: 'POST', body: JSON.stringify(payload) });
        state.editingPost.id = data.post.id;
        setNotice('success', '创建成功');
      }
      // 重新加载当前文章，确保 slug/id 等同步
      const savedId = state.editingPost.id;
      if (savedId) {
        const data = await api('/api/admin/posts/' + savedId);
        const sp = data.post;
        state.editingPost = { ...sp, categoryIds: (sp.categories || []).map((c) => c.id), tagIds: (sp.tags || []).map((t) => t.id) };
      }
      state.route = 'post-edit';
      render();
      initEditor();
    } catch (e) {
      setNotice('error', e.message);
      // 重新渲染但保留用户输入
      state.editingPost = { ...p, ...payload, categoryIds, tagIds };
      render();
      initEditor();
    }
  }

  /* ---------- Categories ---------- */
  function renderCategories() {
    const rows = (state.categories || []).map((c) => `
      <tr>
        <td><div class="table-title">${esc(c.name)}</div><div class="table-meta">/${esc(c.slug)}</div></td>
        <td>${esc(c.description || '-')}</td>
        <td>${esc(c.post_count ?? 0)}</td>
        <td>
          <div class="actions">
            <button class="btn btn-secondary btn-sm" data-edit-cat="${c.id}">编辑</button>
            <button class="btn btn-danger btn-sm" data-del-cat="${c.id}">删除</button>
          </div>
        </td>
      </tr>
    `).join('');

    const editing = state.editingCategory || { id: null, name: '', slug: '', description: '' };
    return `
      <div class="topbar">
        <div>
          <h1 class="topbar-title">分类管理</h1>
          <p class="topbar-sub">管理文章分类（如技术笔记、项目与折腾）</p>
        </div>
      </div>
      <div class="content">
        ${noticeHtml()}
        <div class="split">
          <div class="panel">
            <div class="panel-header"><h2 class="panel-title">分类列表</h2></div>
            <div class="table-wrap">
              <table>
                <thead><tr><th>名称 / Slug</th><th>描述</th><th>文章数</th><th>操作</th></tr></thead>
                <tbody>${rows || '<tr><td colspan="4" class="empty">暂无分类</td></tr>'}</tbody>
              </table>
            </div>
          </div>
          <div class="panel">
            <div class="panel-header"><h2 class="panel-title">${editing.id ? '编辑分类' : '新建分类'}</h2></div>
            <div class="panel-body">
              <div class="field"><label>名称</label><input class="input" id="catName" value="${esc(editing.name)}" /></div>
              <div class="field"><label>Slug</label><input class="input" id="catSlug" value="${esc(editing.slug)}" placeholder="例如 tech-notes" /></div>
              <div class="field"><label>描述</label><textarea class="textarea" id="catDesc">${esc(editing.description || '')}</textarea></div>
              <div class="toolbar">
                <button class="btn btn-primary" id="saveCatBtn">保存</button>
                ${editing.id ? '<button class="btn btn-secondary" id="cancelCatBtn">取消编辑</button>' : ''}
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  async function loadCategories(silent) {
    const data = await api('/api/admin/categories');
    state.categories = data.categories || [];
    if (!silent) render();
  }

  /* ---------- Tags ---------- */
  function renderTags() {
    const rows = (state.tags || []).map((t) => `
      <tr>
        <td><div class="table-title">${esc(t.name)}</div><div class="table-meta">/${esc(t.slug)}</div></td>
        <td>${esc(t.post_count ?? 0)}</td>
        <td>
          <div class="actions">
            <button class="btn btn-secondary btn-sm" data-edit-tag="${t.id}">编辑</button>
            <button class="btn btn-danger btn-sm" data-del-tag="${t.id}">删除</button>
          </div>
        </td>
      </tr>
    `).join('');

    const editing = state.editingTag || { id: null, name: '', slug: '' };
    return `
      <div class="topbar">
        <div>
          <h1 class="topbar-title">标签管理</h1>
          <p class="topbar-sub">管理文章标签（如 Cloudflare、Linux）</p>
        </div>
      </div>
      <div class="content">
        ${noticeHtml()}
        <div class="split">
          <div class="panel">
            <div class="panel-header"><h2 class="panel-title">标签列表</h2></div>
            <div class="table-wrap">
              <table>
                <thead><tr><th>名称 / Slug</th><th>文章数</th><th>操作</th></tr></thead>
                <tbody>${rows || '<tr><td colspan="3" class="empty">暂无标签</td></tr>'}</tbody>
              </table>
            </div>
          </div>
          <div class="panel">
            <div class="panel-header"><h2 class="panel-title">${editing.id ? '编辑标签' : '新建标签'}</h2></div>
            <div class="panel-body">
              <div class="field"><label>名称</label><input class="input" id="tagName" value="${esc(editing.name)}" /></div>
              <div class="field"><label>Slug</label><input class="input" id="tagSlug" value="${esc(editing.slug)}" placeholder="例如 cloudflare" /></div>
              <div class="toolbar">
                <button class="btn btn-primary" id="saveTagBtn">保存</button>
                ${editing.id ? '<button class="btn btn-secondary" id="cancelTagBtn">取消编辑</button>' : ''}
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  async function loadTags(silent) {
    const data = await api('/api/admin/tags');
    state.tags = data.tags || [];
    if (!silent) render();
  }

  /* ---------- Account maintenance ---------- */
  function renderAccount() {
    const acc = state.accountInfo || {};
    const admin = acc.admin || { username: 'admin' };
    const superAcc = acc.super || { username: 'super_admin' };
    return `
      <div class="topbar">
        <div>
          <h1 class="topbar-title">账号维护</h1>
          <p class="topbar-sub">修改 admin 账号/密码；特权账号可以修改自身（需确认）</p>
        </div>
      </div>
      <div class="content">
        ${noticeHtml()}
        <div class="identity-banner ${state.isSuper ? 'identity-super' : 'identity-admin'}">
          当前登录：<strong>${esc(state.user ? state.user.username : '')}</strong> ${roleBadge()}
          ${state.isSuper
            ? '—— 下方同时显示“修改特权账号自身”面板，普通 admin 登录时不会出现。'
            : '—— 普通 admin 只能修改下面的 admin 账号/密码，无法修改特权账号。'}
        </div>
        <div class="split">
          <div class="panel">
            <div class="panel-header"><h2 class="panel-title">修改 admin 账号/密码</h2></div>
            <div class="panel-body">
              <div class="field"><label>当前 admin 用户名</label><input class="input" value="${esc(admin.username)}" disabled /></div>
              <div class="field"><label>新用户名（留空则保持不变）</label><input class="input" id="accAdminUsername" placeholder="留空则不修改" /></div>
              <div class="field"><label>新密码（留空则不修改，至少 8 位）</label><input class="input" id="accAdminPassword" type="password" placeholder="留空则不修改" /></div>
              <div class="field-hint">修改后需使用新账号/密码重新登录（除非只改用户名）。</div>
              <div class="toolbar" style="margin-top:8px;"><button class="btn btn-primary" id="accAdminSave">确认修改</button></div>
            </div>
          </div>
          ${state.isSuper ? `<div class="panel panel-super">
            <div class="panel-header"><h2 class="panel-title">修改特权账号自身 <span class="role-badge role-super">特权账号</span></h2></div>
            <div class="panel-body">
              <div class="field"><label>特权账号用户名</label><input class="input" value="${esc(superAcc.username)}" disabled /></div>
              <div class="field"><label>新用户名（留空则保持不变）</label><input class="input" id="accSuperUsername" placeholder="留空则不修改" /></div>
              <div class="field"><label>新密码（留空则不修改，至少 8 位）</label><input class="input" id="accSuperPassword" type="password" placeholder="留空则不修改" /></div>
              <div class="field-hint">仅当前登录为特权账号（${esc(state.user ? state.user.username : 'super_admin')}）时可见；admin 账号无法修改特权账号。修改用户名或密码后需重新登录。</div>
              <div class="toolbar" style="margin-top:8px;"><button class="btn btn-danger" id="accSuperSave">确认修改特权账号</button></div>
            </div>
          </div>` : ''}
        </div>
      </div>
    `;
  }

  /* ---------- Settings ---------- */
  function renderSettings() {
    const s = state.settings || {};
    const navLinks = Array.isArray(s.nav_links) ? s.nav_links : [];
    const navRows = navLinks.map((n, i) => `
      <div class="nav-edit-row" data-nav-index="${i}" style="display:grid;grid-template-columns:1fr 1fr auto;gap:10px;align-items:end;margin-bottom:10px;">
        <div class="field" style="margin:0;">
          <label>名称</label>
          <input class="input nav-label" value="${esc(n.label || '')}" placeholder="例如：关于" />
        </div>
        <div class="field" style="margin:0;">
          <label>链接</label>
          <input class="input nav-url" value="${esc(n.url || '')}" placeholder="例如：/pages/about 或 https://..." />
        </div>
        <div class="toolbar" style="margin-bottom:2px;">
          <button type="button" class="btn btn-secondary btn-sm" data-nav-up="${i}">上移</button>
          <button type="button" class="btn btn-secondary btn-sm" data-nav-down="${i}">下移</button>
          <button type="button" class="btn btn-danger btn-sm" data-nav-del="${i}">删除</button>
        </div>
      </div>
    `).join('');

    return `
      <div class="topbar">
        <div>
          <h1 class="topbar-title">站点设置</h1>
          <p class="topbar-sub">配置博客名称、描述、导航和页脚信息</p>
        </div>
        <div class="topbar-actions">
          <button class="btn btn-primary" id="saveSettingsBtn">保存设置</button>
        </div>
      </div>
      <div class="content">
        ${noticeHtml()}
        <div class="split">
          <div class="panel">
            <div class="panel-header"><h2 class="panel-title">基本信息</h2></div>
            <div class="panel-body">
              <div class="field"><label>站点名称</label><input class="input" id="setSiteName" value="${esc(s.site_name || '')}" /></div>
              <div class="field"><label>站点描述</label><input class="input" id="setSiteDesc" value="${esc(s.site_description || '')}" /></div>
              <div class="field">
                <label>头像 URL（可选）</label>
                <input class="input" id="setAvatar" value="${esc(s.site_avatar_url || '')}" placeholder="https://... 或 /media/..." />
                <div class="toolbar" style="margin-top:8px;">
                  <input class="input" id="setAvatarFile" type="file" accept="image/*" style="max-width:320px;" />
                  <button type="button" class="btn btn-secondary btn-sm" id="uploadAvatarBtn">上传本地头像</button>
                </div>
                <div class="field-hint">可直接填网络图片链接，也可选择本地图片上传后自动回填。</div>
              </div>
              <div class="field"><label>页脚关于文案</label><textarea class="textarea" id="setAbout">${esc(s.site_about || '')}</textarea></div>
              <div class="field"><label>页脚版权文案</label><input class="input" id="setFooter" value="${esc(s.site_footer || '')}" /></div>
            </div>
          </div>
          <div class="panel">
            <div class="panel-header">
              <h2 class="panel-title">导航链接</h2>
              <button type="button" class="btn btn-secondary btn-sm" id="addNavBtn">新增导航</button>
            </div>
            <div class="panel-body">
              <div id="navEditorList">
                ${navRows || '<div class="empty">暂无导航，点击“新增导航”添加。</div>'}
              </div>
              <div class="field-hint">支持站内链接（如 <code>/</code>、<code>/posts</code>、<code>/pages/about</code>）和外部链接（如 <code>https://...</code>）。</div>
              <div class="help-box" style="margin-top:14px;">
                <p><strong>自定义域名</strong>：在 Cloudflare 绑定域名后，把 <code>wrangler.jsonc</code> 里的 <code>SITE_URL</code> 改成正式域名（如 https://blog.example.com），再重新部署。</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  async function loadAccountInfo() {
    try {
      const data = await api('/api/admin/accounts');
      state.accountInfo = data.accounts;
      render();
    } catch (e) {
      setNotice('error', e.message);
    }
  }

  async function loadSettings() {
    const data = await api('/api/admin/settings');
    state.settings = data.settings;
    render();
  }

  /* ---------- Bind route events ---------- */
  function bindRoute() {
    // dashboard
    const newPostBtn = document.getElementById('newPostBtn');
    if (newPostBtn) newPostBtn.addEventListener('click', () => openPostEditor(null, state.route === 'pages' ? 'page' : 'post'));
    const quickNewCatBtn = document.getElementById('quickNewCatBtn');
    if (quickNewCatBtn) quickNewCatBtn.addEventListener('click', () => navigate('categories'));
    const quickNewTagBtn = document.getElementById('quickNewTagBtn');
    if (quickNewTagBtn) quickNewTagBtn.addEventListener('click', () => navigate('tags'));
    const accountNavBtn = document.getElementById('accountNavBtn');
    if (accountNavBtn) accountNavBtn.addEventListener('click', () => navigate('account'));


    app.querySelectorAll('[data-goto]').forEach((el) => {
      el.addEventListener('click', () => navigate(el.getAttribute('data-goto')));
    });

    // posts list
    const searchBtn = document.getElementById('postSearchBtn');
    if (searchBtn) searchBtn.addEventListener('click', () => {
      state.postsFilter.q = document.getElementById('postSearchInput').value.trim();
      state.postsFilter.status = document.getElementById('postStatusFilter').value;
      state.postsPage = 1;
      loadPosts(state.route === 'pages' ? 'page' : 'post');
    });
    const searchInput = document.getElementById('postSearchInput');
    if (searchInput) searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); searchBtn.click(); }
    });

    app.querySelectorAll('[data-edit-post]').forEach((el) => {
      el.addEventListener('click', () => openPostEditor(Number(el.getAttribute('data-edit-post'))));
    });
    app.querySelectorAll('[data-del-post]').forEach((el) => {
      el.addEventListener('click', async () => {
        const id = Number(el.getAttribute('data-del-post'));
        if (!confirm('确定删除这篇内容吗？删除后不可恢复。')) return;
        try {
          await api('/api/admin/posts/' + id, { method: 'DELETE' });
          setNotice('success', '已删除');
          await loadPosts(state.route === 'pages' ? 'page' : 'post');
        } catch (e) { setNotice('error', e.message); render(); }
      });
    });

    // editor
    const backToListBtn = document.getElementById('backToListBtn');
    if (backToListBtn) backToListBtn.addEventListener('click', () => {
      const kind = (state.editingPost && state.editingPost.kind) || 'post';
      navigate(kind === 'page' ? 'pages' : 'posts');
    });
    const savePostBtn = document.getElementById('savePostBtn');
    if (savePostBtn) savePostBtn.addEventListener('click', savePost);

    const titleInput = document.getElementById('postTitle');
    const slugInput = document.getElementById('postSlug');
    if (titleInput && slugInput) {
      titleInput.addEventListener('input', () => {
        if (!slugInput.dataset.touched && !state.editingPost?.id) {
          slugInput.value = slugify(titleInput.value);
        }
      });
      slugInput.addEventListener('input', () => { slugInput.dataset.touched = '1'; });
    }

    const coverFile = document.getElementById('coverFile');
    if (coverFile) coverFile.addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        syncEditorStateFromDom();
        const prepared = await prepareCoverFile(file);
        if (!prepared) { e.target.value = ''; return; }
        setNotice('info', '正在上传封面图...');
        render();
        initEditor();
        const url = await uploadImageFile(prepared);
        state.editingPost.cover_url = url;
        setNotice('success', '封面图上传成功');
        render();
        initEditor();
      } catch (err) {
        setNotice('error', '封面上传失败：' + err.message);
        render();
        initEditor();
      } finally {
        const cf = document.getElementById('coverFile');
        if (cf) cf.value = '';
      }
    });

    const postKind = document.getElementById('postKind');
    if (postKind) postKind.addEventListener('change', () => {
      syncEditorStateFromDom();
      state.editingPost.kind = postKind.value;
      render();
      initEditor();
    });

    if (document.getElementById('editor')) initEditor();

    const importMd = document.getElementById('importMarkdownFile');
    if (importMd) importMd.addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        await applyImportedMarkdown(text, file.name);
      } catch (err) {
        setNotice('error', 'Markdown 导入失败：' + err.message);
        render();
        initEditor();
      } finally {
        e.target.value = '';
      }
    });

    const pasteMdBtn = document.getElementById('pasteMarkdownBtn');
    if (pasteMdBtn) pasteMdBtn.addEventListener('click', async () => {
      openMarkdownPasteDialog();
    });

    const accAdminSave = document.getElementById('accAdminSave');
    if (accAdminSave) accAdminSave.addEventListener('click', async () => {
      if (!confirm('确定要修改 admin 的用户名/密码吗？确认后立即生效（修改密码后需重新登录）。')) return;
      const username = (document.getElementById('accAdminUsername')?.value || '').trim();
      const password = document.getElementById('accAdminPassword')?.value || '';
      const payload = { target: 'admin' };
      if (username) payload.username = username;
      if (password) payload.password = password;
      if (!payload.username && !payload.password) { setNotice('error', '请至少修改用户名或密码'); return; }
      try {
        await api('/api/admin/account', { method: 'POST', body: JSON.stringify(payload) });
        setNotice('success', 'admin 账号已更新');
        await loadAccountInfo();
      } catch (e) { setNotice('error', e.message); render(); }
    });
    const accSuperSave = document.getElementById('accSuperSave');
    if (accSuperSave) accSuperSave.addEventListener('click', async () => {
      if (!confirm('确定要修改特权账号自身的用户名/密码吗？确认后立即生效（修改用户名或密码后需重新登录）。')) return;
      const username = (document.getElementById('accSuperUsername')?.value || '').trim();
      const password = document.getElementById('accSuperPassword')?.value || '';
      const payload = { target: 'self' };
      if (username) payload.username = username;
      if (password) payload.password = password;
      if (!payload.username && !payload.password) { setNotice('error', '请至少修改用户名或密码'); return; }
      try {
        await api('/api/admin/account', { method: 'POST', body: JSON.stringify(payload) });
        setNotice('success', '特权账号已更新');
        await loadAccountInfo();
      } catch (e) { setNotice('error', e.message); render(); }
    });


    // categories
    const saveCatBtn = document.getElementById('saveCatBtn');
    if (saveCatBtn) saveCatBtn.addEventListener('click', async () => {
      const name = document.getElementById('catName').value.trim();
      const slug = document.getElementById('catSlug').value.trim() || slugify(name);
      const description = document.getElementById('catDesc').value.trim();
      if (!name) { setNotice('error', '分类名称不能为空'); render(); return; }
      try {
        const editing = state.editingCategory;
        if (editing && editing.id) {
          await api('/api/admin/categories/' + editing.id, { method: 'PUT', body: JSON.stringify({ name, slug, description }) });
          setNotice('success', '分类已更新');
        } else {
          await api('/api/admin/categories', { method: 'POST', body: JSON.stringify({ name, slug, description }) });
          setNotice('success', '分类已创建');
        }
        state.editingCategory = null;
        await loadCategories();
      } catch (e) { setNotice('error', e.message); render(); }
    });
    const cancelCatBtn = document.getElementById('cancelCatBtn');
    if (cancelCatBtn) cancelCatBtn.addEventListener('click', () => { state.editingCategory = null; render(); });
    app.querySelectorAll('[data-edit-cat]').forEach((el) => {
      el.addEventListener('click', () => {
        const id = Number(el.getAttribute('data-edit-cat'));
        const c = (state.categories || []).find((x) => x.id === id);
        if (c) { state.editingCategory = { ...c }; render(); }
      });
    });
    app.querySelectorAll('[data-del-cat]').forEach((el) => {
      el.addEventListener('click', async () => {
        const id = Number(el.getAttribute('data-del-cat'));
        if (!confirm('确定删除该分类吗？')) return;
        try { await api('/api/admin/categories/' + id, { method: 'DELETE' }); setNotice('success', '分类已删除'); await loadCategories(); }
        catch (e) { setNotice('error', e.message); render(); }
      });
    });

    // tags
    const saveTagBtn = document.getElementById('saveTagBtn');
    if (saveTagBtn) saveTagBtn.addEventListener('click', async () => {
      const name = document.getElementById('tagName').value.trim();
      const slug = document.getElementById('tagSlug').value.trim() || slugify(name);
      if (!name) { setNotice('error', '标签名称不能为空'); render(); return; }
      try {
        const editing = state.editingTag;
        if (editing && editing.id) {
          await api('/api/admin/tags/' + editing.id, { method: 'PUT', body: JSON.stringify({ name, slug }) });
          setNotice('success', '标签已更新');
        } else {
          await api('/api/admin/tags', { method: 'POST', body: JSON.stringify({ name, slug }) });
          setNotice('success', '标签已创建');
        }
        state.editingTag = null;
        await loadTags();
      } catch (e) { setNotice('error', e.message); render(); }
    });
    const cancelTagBtn = document.getElementById('cancelTagBtn');
    if (cancelTagBtn) cancelTagBtn.addEventListener('click', () => { state.editingTag = null; render(); });
    app.querySelectorAll('[data-edit-tag]').forEach((el) => {
      el.addEventListener('click', () => {
        const id = Number(el.getAttribute('data-edit-tag'));
        const t = (state.tags || []).find((x) => x.id === id);
        if (t) { state.editingTag = { ...t }; render(); }
      });
    });
    app.querySelectorAll('[data-del-tag]').forEach((el) => {
      el.addEventListener('click', async () => {
        const id = Number(el.getAttribute('data-del-tag'));
        if (!confirm('确定删除该标签吗？')) return;
        try { await api('/api/admin/tags/' + id, { method: 'DELETE' }); setNotice('success', '标签已删除'); await loadTags(); }
        catch (e) { setNotice('error', e.message); render(); }
      });
    });

    // settings
    const uploadAvatarBtn = document.getElementById('uploadAvatarBtn');
    if (uploadAvatarBtn) uploadAvatarBtn.addEventListener('click', async () => {
      const f = document.getElementById('setAvatarFile');
      const file = f && f.files && f.files[0];
      if (!file) { alert('请先选择本地图片'); return; }
      try {
        setNotice('info', '正在上传头像...');
        // preserve form values
        const navVal = document.getElementById('setNavLinks') ? document.getElementById('setNavLinks').value : null;
        state.settings = {
          ...(state.settings || {}),
          site_name: document.getElementById('setSiteName')?.value || '',
          site_description: document.getElementById('setSiteDesc')?.value || '',
          site_avatar_url: document.getElementById('setAvatar')?.value || '',
          site_about: document.getElementById('setAbout')?.value || '',
          site_footer: document.getElementById('setFooter')?.value || '',
          nav_links: (() => { try { return JSON.parse(navVal || '[]'); } catch { return (state.settings&&state.settings.nav_links)||[]; } })(),
        };
        render();
        const url = await uploadImageFile(file);
        state.settings.site_avatar_url = url;
        setNotice('success', '头像上传成功（记得点击“保存设置”）');
        render();
      } catch (e) {
        setNotice('error', '头像上传失败：' + e.message);
        render();
      }
    });

    function collectNavLinksFromDom() {
      return Array.from(document.querySelectorAll('.nav-edit-row')).map((row) => ({
        label: (row.querySelector('.nav-label')?.value || '').trim(),
        url: (row.querySelector('.nav-url')?.value || '').trim(),
      })).filter((x) => x.label || x.url);
    }
    function syncSettingsFromDom() {
      state.settings = {
        ...(state.settings || {}),
        site_name: document.getElementById('setSiteName')?.value || '',
        site_description: document.getElementById('setSiteDesc')?.value || '',
        site_avatar_url: document.getElementById('setAvatar')?.value || '',
        site_about: document.getElementById('setAbout')?.value || '',
        site_footer: document.getElementById('setFooter')?.value || '',
        nav_links: collectNavLinksFromDom(),
      };
    }

    const addNavBtn = document.getElementById('addNavBtn');
    if (addNavBtn) addNavBtn.addEventListener('click', () => {
      syncSettingsFromDom();
      const links = Array.isArray(state.settings.nav_links) ? state.settings.nav_links : [];
      links.push({ label: '', url: '' });
      state.settings.nav_links = links;
      render();
    });
    app.querySelectorAll('[data-nav-del]').forEach((btn) => btn.addEventListener('click', () => {
      syncSettingsFromDom();
      const i = Number(btn.getAttribute('data-nav-del'));
      state.settings.nav_links.splice(i, 1);
      render();
    }));
    app.querySelectorAll('[data-nav-up]').forEach((btn) => btn.addEventListener('click', () => {
      syncSettingsFromDom();
      const i = Number(btn.getAttribute('data-nav-up'));
      if (i <= 0) return;
      const arr = state.settings.nav_links;
      [arr[i-1], arr[i]] = [arr[i], arr[i-1]];
      render();
    }));
    app.querySelectorAll('[data-nav-down]').forEach((btn) => btn.addEventListener('click', () => {
      syncSettingsFromDom();
      const i = Number(btn.getAttribute('data-nav-down'));
      const arr = state.settings.nav_links;
      if (i >= arr.length - 1) return;
      [arr[i+1], arr[i]] = [arr[i], arr[i+1]];
      render();
    }));

    const saveSettingsBtn = document.getElementById('saveSettingsBtn');
    if (saveSettingsBtn) saveSettingsBtn.addEventListener('click', async () => {
      syncSettingsFromDom();
      const navLinks = (state.settings.nav_links || []).filter((x) => x.label && x.url);
      const payload = {
        site_name: (document.getElementById('setSiteName').value || '').trim(),
        site_description: (document.getElementById('setSiteDesc').value || '').trim(),
        site_avatar_url: (document.getElementById('setAvatar').value || '').trim(),
        site_about: (document.getElementById('setAbout').value || '').trim(),
        site_footer: (document.getElementById('setFooter').value || '').trim(),
        nav_links: navLinks,
      };
      try {
        const data = await api('/api/admin/settings', { method: 'PUT', body: JSON.stringify(payload) });
        state.settings = data.settings;
        setNotice('success', '设置已保存');
        render();
      } catch (e) { setNotice('error', e.message); render(); }
    });
  }

  function syncEditorStateFromDom() {
    if (!state.editingPost) return;
    const g = (id) => document.getElementById(id);
    if (g('postTitle')) state.editingPost.title = g('postTitle').value;
    if (g('postSlug')) state.editingPost.slug = g('postSlug').value;
    if (g('postExcerpt')) state.editingPost.excerpt = g('postExcerpt').value;
    if (g('postCoverUrl')) state.editingPost.cover_url = g('postCoverUrl').value;
    if (g('postStatus')) state.editingPost.status = g('postStatus').value;
    if (g('postKind')) state.editingPost.kind = g('postKind').value;
    if (g('postPublishedAt')) state.editingPost.published_at = g('postPublishedAt').value;
    if (quill) state.editingPost.content_html = quill.root.innerHTML;
    state.editingPost.categoryIds = Array.from(document.querySelectorAll('input[name="categoryIds"]:checked')).map((el) => Number(el.value));
    state.editingPost.tagIds = Array.from(document.querySelectorAll('input[name="tagIds"]:checked')).map((el) => Number(el.value));
  }

  /* ---------- Init ---------- */
  async function init() {
    try {
      const data = await api('/api/admin/me');
      if (data.loggedIn) {
        applySession(data);
        await loadDashboard();
        return;
      }
    } catch (_) {}
    render();
  }

  init();
})();


