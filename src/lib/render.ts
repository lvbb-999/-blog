import type { CategoryRow, PublicPost, SiteSettings, TagRow } from '../types';
import { escapeHtml, formatDate, getExcerpt, readingTime, stripHtml } from './utils';

type LayoutOptions = {
  settings: SiteSettings;
  title?: string;
  description?: string;
  canonical?: string;
  body: string;
  extraHead?: string;
};

export function layout(opts: LayoutOptions): string {
  const siteName = escapeHtml(opts.settings.site_name);
  const title = opts.title ? `${escapeHtml(opts.title)} - ${siteName}` : siteName;
  const desc = escapeHtml(opts.description || opts.settings.site_description || '');
  const canonical = opts.canonical ? `<link rel="canonical" href="${escapeHtml(opts.canonical)}" />` : '';
  const nav = opts.settings.nav_links.map((n) => `<a class="nav-link" href="${escapeHtml(n.url)}">${escapeHtml(n.label)}</a>`).join('');
  const footerNav = opts.settings.nav_links.map((n) => `<li><a href="${escapeHtml(n.url)}">${escapeHtml(n.label)}</a></li>`).join('');
  const avatar = opts.settings.site_avatar_url
    ? `<img class="brand-avatar" src="${escapeHtml(opts.settings.site_avatar_url)}" alt="${siteName}" />`
    : `<div class="brand-avatar brand-avatar-fallback">${siteName.slice(0, 1)}</div>`;

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${title}</title>
  <meta name="description" content="${desc}" />
  ${canonical}
  <meta property="og:title" content="${title}" />
  <meta property="og:description" content="${desc}" />
  <meta property="og:type" content="website" />
  <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Ctext y='.9em' font-size='90'%3E%E2%9C%A6%3C/text%3E%3C/svg%3E" />
  <link rel="stylesheet" href="/styles.css" />
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/highlightjs/cdn-release@11.9.0/build/styles/github.min.css" />
  ${opts.extraHead || ''}
</head>
<body>
  <a class="skip-link" href="#main">跳到内容</a>
  <header class="site-header">
    <div class="container header-inner">
      <a class="brand" href="/">
        ${avatar}
        <span class="brand-name">${siteName}</span>
      </a>
      <button class="nav-toggle" id="navToggle" aria-label="打开菜单" aria-expanded="false">☰</button>
      <nav class="site-nav" id="siteNav">
        ${nav}
        <a class="nav-link nav-search" href="/search" aria-label="搜索" title="搜索">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>
        </a>
      </nav>
    </div>
  </header>
  <main id="main">${opts.body}</main>
  <footer class="site-footer">
    <div class="container footer-grid">
      <div>
        <div class="footer-brand">${avatar}<div><div class="footer-name">${siteName}</div><div class="footer-desc">${escapeHtml(opts.settings.site_description || '')}</div></div></div>
      </div>
      <div>
        <div class="footer-title">导航</div>
        <ul class="footer-links">${footerNav}</ul>
      </div>
      <div>
        <div class="footer-title">订阅</div>
        <ul class="footer-links">
          <li><a href="/rss.xml">RSS 订阅</a></li>
          <li><a href="/search">搜索文章</a></li>
        </ul>
      </div>
      <div>
        <div class="footer-title">关于</div>
        <div class="footer-about">${escapeHtml(opts.settings.site_about || '')}</div>
      </div>
    </div>
    <div class="container footer-bottom">
      <span>${escapeHtml(opts.settings.site_footer || '')}</span>
      <span class="footer-powered">Powered by Cloudflare Workers + D1</span>
    </div>
  </footer>
  <script src="https://cdn.jsdelivr.net/gh/highlightjs/cdn-release@11.9.0/build/highlight.min.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/mermaid@9.3.0/dist/mermaid.min.js"></script>
  <script>
    (function(){
      var btn=document.getElementById('navToggle');
      var nav=document.getElementById('siteNav');
      if(btn&&nav){btn.addEventListener('click',function(){var open=nav.classList.toggle('open');btn.setAttribute('aria-expanded',open?'true':'false');});}
    })();
    (function(){
      // Clean empty paragraphs from editor/markdown conversion artifacts
      document.querySelectorAll('.prose p').forEach(function(p){
        var html = (p.innerHTML || '').replace(/&nbsp;/g,' ').replace(/\u00a0/g,' ').trim();
        var text = (p.textContent || '').replace(/\u00a0/g,' ').trim();
        if ((html === '' || html === '<br>' || html === '<br/>' || html === '<br />') && text === '' && !p.querySelector('img,video,iframe,table')) {
          p.remove();
        }
      });

      function looksLikeMermaid(text) {
        var t = (text || '').trim();
        return /^(graph\\s|flowchart\\s|sequenceDiagram\\b|classDiagram\\b|stateDiagram\\b|erDiagram\\b|stateDiagram-v2\\b|journey\\b|gantt\\b|pie\\b|gitGraph\\b|mindmap\\b|timeline\\b|quadrantChart\\b|requirementDiagram\\b|C4Context\\b|sankey-beta\\b|xychart-beta\\b|block-beta\\b)/m.test(t);
      }

      // Normalize Quill code blocks (<pre class="ql-syntax">) to <pre><code>
      document.querySelectorAll('pre.ql-syntax, pre:not(.mermaid)').forEach(function(pre){
        if (pre.classList.contains('mermaid')) return;
        if (pre.closest('.code-block')) return;
        var code = pre.querySelector('code');
        if (!code) {
          // Quill/plain pre -> wrap content as code
          if (pre.classList.contains('ql-syntax') || pre.parentElement.classList.contains('prose')) {
            code = document.createElement('code');
            code.textContent = pre.textContent || '';
            pre.textContent = '';
            pre.appendChild(code);
          } else {
            return;
          }
        }
        var cls = (code.className || '');
        var hasLang = /language-([a-z0-9_+#-]+)/i.test(cls);
        var text = code.textContent || '';

        // Mermaid detection (explicit or heuristic)
        if (/language-mermaid|lang-mermaid/.test(cls) || (!hasLang && looksLikeMermaid(text))) {
          var mermaidPre = document.createElement('pre');
          mermaidPre.className = 'mermaid';
          mermaidPre.textContent = text;
          pre.parentNode.replaceChild(mermaidPre, pre);
          return;
        }

        // Default unlabeled code blocks to bash
        if (!hasLang) {
          code.className = (cls + ' language-bash').trim();
        }
      });

      var mermaidNodes = document.querySelectorAll('pre.mermaid, .mermaid');
      if (window.mermaid && mermaidNodes.length > 0) {
        try {
          mermaid.initialize({ startOnLoad: false, theme: (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'default' });
          if (typeof mermaid.run === 'function') {
            mermaid.run({ nodes: mermaidNodes });
          } else {
            mermaid.init(undefined, mermaidNodes);
          }
        } catch (e) {
          console.error('mermaid render error', e);
          try {
            mermaidNodes.forEach(function(node, i){ node.removeAttribute('data-processed'); node.id = node.id || ('mermaid-' + i); });
            mermaid.init(undefined, mermaidNodes);
          } catch(e2){ console.error('mermaid fallback error', e2); }
        }
      }

      if (window.hljs) {
        document.querySelectorAll('pre code').forEach(function(block){
          var cls = block.className || '';
          if (cls.indexOf('language-mermaid') === -1 && cls.indexOf('mermaid') === -1 && cls.indexOf('lang-mermaid') === -1) {
            try { window.hljs.highlightElement(block); } catch(e) {}
          }
        });
      }
      // Code block chrome (CSDN-like): language label + copy
      document.querySelectorAll('pre').forEach(function(pre){
        if (pre.classList.contains('mermaid')) return;
        if (pre.parentElement && pre.parentElement.classList.contains('code-block')) return;
        var code = pre.querySelector('code');
        var lang = '';
        if (code) {
          var m = (code.className || '').match(/language-([a-z0-9_+#-]+)/i);
          if (m) lang = m[1].toLowerCase();
          if (!lang) {
            // try hljs detected language
            var m2 = (code.className || '').match(/hljs language-([a-z0-9_+#-]+)/i);
            if (m2) lang = m2[1].toLowerCase();
          }
          if (!lang && code.result && code.result.language) lang = code.result.language;
        }
        var langLabel = lang || 'code';
        var wrap = document.createElement('div');
        wrap.className = 'code-block' + (lang ? ' code-lang-' + lang : '');
        var header = document.createElement('div');
        header.className = 'code-block-header';
        var left = document.createElement('span');
        left.className = 'code-block-lang';
        left.textContent = langLabel;
        var btn = document.createElement('button');
        btn.className = 'code-copy-btn';
        btn.type = 'button';
        btn.textContent = '复制';
        btn.addEventListener('click', function(){
          var text = code ? code.innerText : pre.innerText;
          navigator.clipboard.writeText(text).then(function(){
            btn.textContent = '已复制';
            setTimeout(function(){ btn.textContent = '复制'; }, 1500);
          }).catch(function(){
            var ta = document.createElement('textarea');
            ta.value = text; document.body.appendChild(ta); ta.select();
            try { document.execCommand('copy'); btn.textContent = '已复制'; setTimeout(function(){ btn.textContent='复制'; },1500);} catch(e){}
            document.body.removeChild(ta);
          });
        });
        header.appendChild(left);
        header.appendChild(btn);
        pre.parentNode.insertBefore(wrap, pre);
        wrap.appendChild(header);
        wrap.appendChild(pre);
      });
    })();
    (function(){
      // Lightbox: click image or mermaid diagram in article body to zoom / pan
      var overlay = null, stage = null, content = null, zoomLabel = null;
      var baseW = 0, baseH = 0, curScale = 1, tx = 0, ty = 0;
      var drag = null, pinch = null, activePointers = {}, lastDragEnd = 0;
      var MIN_SCALE = 0.2, MAX_SCALE = 12;

      function clampScale(s) { return Math.max(MIN_SCALE, Math.min(MAX_SCALE, s)); }

      function makeButton(act, text, title) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'lightbox-btn';
        b.setAttribute('data-lb', act);
        if (title) b.title = title;
        b.textContent = text;
        return b;
      }

      function ensureOverlay() {
        if (overlay) return;
        overlay = document.createElement('div');
        overlay.className = 'lightbox-overlay';
        overlay.id = 'lightboxOverlay';
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');
        overlay.setAttribute('aria-label', '图片预览');

        var toolbar = document.createElement('div');
        toolbar.className = 'lightbox-toolbar';
        toolbar.appendChild(makeButton('zoom-out', '−', '缩小'));
        zoomLabel = document.createElement('span');
        zoomLabel.className = 'lightbox-zoom';
        zoomLabel.textContent = '100%';
        toolbar.appendChild(zoomLabel);
        toolbar.appendChild(makeButton('zoom-in', '+', '放大'));
        toolbar.appendChild(makeButton('reset', '1:1', '重置'));
        toolbar.appendChild(makeButton('close', '×', '关闭 (Esc)'));
        toolbar.addEventListener('click', function(e) {
          var btn = e.target.closest ? e.target.closest('[data-lb]') : null;
          if (!btn) return;
          e.stopPropagation();
          var act = btn.getAttribute('data-lb');
          if (act === 'close') closeLightbox();
          else if (act === 'zoom-in') zoomAt(1.25, 0, 0);
          else if (act === 'zoom-out') zoomAt(1 / 1.25, 0, 0);
          else if (act === 'reset') { tx = 0; ty = 0; curScale = 1; applyTransform(); }
        });

        stage = document.createElement('div');
        stage.className = 'lightbox-stage';
        content = document.createElement('div');
        content.className = 'lightbox-content';
        stage.appendChild(content);

        var hint = document.createElement('div');
        hint.className = 'lightbox-hint';
        hint.textContent = '滚轮 / 双指缩放 · 拖动平移 · 双击放大或复位 · Esc 关闭';

        overlay.appendChild(toolbar);
        overlay.appendChild(stage);
        overlay.appendChild(hint);
        document.body.appendChild(overlay);

        stage.addEventListener('wheel', function(e) {
          e.preventDefault();
          var rect = stage.getBoundingClientRect();
          var cx = e.clientX - (rect.left + rect.width / 2);
          var cy = e.clientY - (rect.top + rect.height / 2);
          zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, cx, cy);
        }, { passive: false });

        stage.addEventListener('dblclick', function(e) {
          e.preventDefault();
          if (curScale > 1.01) {
            tx = 0; ty = 0; curScale = 1;
          } else {
            var rect = stage.getBoundingClientRect();
            var cx = e.clientX - (rect.left + rect.width / 2);
            var cy = e.clientY - (rect.top + rect.height / 2);
            zoomAt(2, cx, cy);
          }
          applyTransform();
        });

        stage.addEventListener('click', function(e) {
          if (e.target === stage && (Date.now() - lastDragEnd) > 250) closeLightbox();
        });

        stage.addEventListener('pointerdown', function(e) {
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          activePointers[e.pointerId] = { x: e.clientX, y: e.clientY };
          var ids = Object.keys(activePointers);
          if (ids.length === 1) {
            drag = { startX: e.clientX, startY: e.clientY, startTx: tx, startTy: ty, moved: false };
            stage.classList.add('dragging');
          } else if (ids.length === 2) {
            drag = null;
            var a = activePointers[ids[0]], b = activePointers[ids[1]];
            pinch = {
              dist: Math.hypot(a.x - b.x, a.y - b.y) || 1,
              scale: curScale,
              cx: (a.x + b.x) / 2,
              cy: (a.y + b.y) / 2,
              tx: tx,
              ty: ty
            };
          }
          e.preventDefault();
        });

        window.addEventListener('pointermove', function(e) {
          if (!activePointers[e.pointerId] || !overlay.classList.contains('open')) return;
          activePointers[e.pointerId] = { x: e.clientX, y: e.clientY };
          var ids = Object.keys(activePointers);
          var rect = stage.getBoundingClientRect();
          var ox = rect.left + rect.width / 2;
          var oy = rect.top + rect.height / 2;
          if (ids.length >= 2 && pinch) {
            var a = activePointers[ids[0]], b = activePointers[ids[1]];
            var d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
            var s2 = clampScale(pinch.scale * d / pinch.dist);
            var px = ((pinch.cx - ox) - pinch.tx) / pinch.scale;
            var py = ((pinch.cy - oy) - pinch.ty) / pinch.scale;
            curScale = s2;
            tx = ((a.x + b.x) / 2 - ox) - px * s2;
            ty = ((a.y + b.y) / 2 - oy) - py * s2;
            applyTransform();
          } else if (drag) {
            var dx = e.clientX - drag.startX, dy = e.clientY - drag.startY;
            if (Math.abs(dx) > 3 || Math.abs(dy) > 3) drag.moved = true;
            tx = drag.startTx + dx;
            ty = drag.startTy + dy;
            applyTransform();
          }
        });

        function endPointer(e) {
          if (!activePointers[e.pointerId]) return;
          delete activePointers[e.pointerId];
          var ids = Object.keys(activePointers);
          if (ids.length < 2) pinch = null;
          if (ids.length === 1) {
            var p = activePointers[ids[0]];
            drag = { startX: p.x, startY: p.y, startTx: tx, startTy: ty, moved: true };
          } else if (ids.length === 0) {
            if (drag && drag.moved) lastDragEnd = Date.now();
            drag = null;
            stage.classList.remove('dragging');
          }
        }
        window.addEventListener('pointerup', endPointer);
        window.addEventListener('pointercancel', endPointer);

        document.addEventListener('keydown', function(e) {
          if (e.key === 'Escape' && overlay.classList.contains('open')) closeLightbox();
        });
      }

      function applyTransform() {
        content.style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + curScale + ')';
        if (zoomLabel) zoomLabel.textContent = Math.round(curScale * 100) + '%';
      }

      function zoomAt(factor, cx, cy) {
        var s2 = clampScale(curScale * factor);
        if (s2 === curScale) return;
        tx = cx - (cx - tx) * (s2 / curScale);
        ty = cy - (cy - ty) * (s2 / curScale);
        curScale = s2;
        applyTransform();
      }

      function openLightbox(natW, natH, allowUpscale, fill) {
        ensureOverlay();
        overlay.classList.add('open');
        document.body.classList.add('lightbox-open');
        var maxW = Math.max(160, stage.clientWidth * 0.92);
        var maxH = Math.max(160, stage.clientHeight * 0.86);
        var f = Math.min(maxW / natW, maxH / natH);
        if (!allowUpscale) f = Math.min(f, 1);
        baseW = Math.max(1, Math.round(natW * f));
        baseH = Math.max(1, Math.round(natH * f));
        content.innerHTML = '';
        fill(content);
        content.style.width = baseW + 'px';
        content.style.height = baseH + 'px';
        content.style.marginLeft = (-baseW / 2) + 'px';
        content.style.marginTop = (-baseH / 2) + 'px';
        tx = 0; ty = 0; curScale = 1;
        applyTransform();
      }

      function closeLightbox() {
        if (!overlay) return;
        overlay.classList.remove('open');
        document.body.classList.remove('lightbox-open');
        activePointers = {}; drag = null; pinch = null;
        if (stage) stage.classList.remove('dragging');
        content.innerHTML = '';
      }

      function fitImageSrc(img) {
        return img.currentSrc || img.src || '';
      }

      function openImage(img) {
        var src = fitImageSrc(img);
        if (!src) return;
        var w = img.naturalWidth || img.width || 800;
        var h = img.naturalHeight || img.height || 600;
        openLightbox(w, h, false, function(box) {
          var big = document.createElement('img');
          big.src = src;
          big.alt = img.alt || '';
          big.draggable = false;
          box.appendChild(big);
        });
      }

      function openMermaid(node) {
        var svg = node.querySelector('svg');
        if (!svg) return;
        var vb = svg.viewBox && svg.viewBox.baseVal;
        var w = (vb && vb.width) || 0;
        var h = (vb && vb.height) || 0;
        if (!w || !h) {
          var r = svg.getBoundingClientRect();
          w = r.width || 600; h = r.height || 400;
        }
        var clone = svg.cloneNode(true);
        clone.removeAttribute('style');
        clone.setAttribute('width', w);
        clone.setAttribute('height', h);
        clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
        openLightbox(w, h, true, function(box) {
          var inner = document.createElement('div');
          inner.className = 'lightbox-diagram';
          inner.appendChild(clone);
          box.appendChild(inner);
        });
      }

      document.addEventListener('click', function(e) {
        var t = e.target;
        if (!t || !t.closest) return;
        if (overlay && overlay.classList.contains('open')) return;
        var img = t.closest('.prose img');
        if (img) {
          if (img.closest('.mermaid')) return;
          e.preventDefault();
          openImage(img);
          return;
        }
        var mm = t.closest('.prose pre.mermaid, .prose .mermaid');
        if (mm) {
          e.preventDefault();
          openMermaid(mm);
        }
      });
    })();
  </script>
</body>
</html>`;
}

function postMetaLine(post: PublicPost): string {
  const date = formatDate(post.published_at || post.created_at);
  const read = readingTime(post.content_html);
  return `<div class="post-meta"><span>${escapeHtml(date)}</span><span class="meta-dot">·</span><span>${escapeHtml(read)}</span><span class="meta-dot">·</span><span>${post.view_count} 次阅读</span></div>`;
}

function postTags(tags: TagRow[]): string {
  if (!tags.length) return '';
  return `<div class="post-tags">${tags.map((t) => `<a class="tag-chip" href="/tag/${encodeURIComponent(t.slug)}"># ${escapeHtml(t.name)}</a>`).join('')}</div>`;
}

function postCard(post: PublicPost, featured = false): string {
  const excerpt = escapeHtml(getExcerpt(post.excerpt, post.content_html, featured ? 180 : 120));
  const cover = post.cover_url
    ? `<a class="post-card-cover" href="/posts/${encodeURIComponent(post.slug)}"><img src="${escapeHtml(post.cover_url)}" alt="${escapeHtml(post.title)}" loading="lazy" /></a>`
    : '';
  const body = `<div class="post-card-body">
      ${postMetaLine(post)}
      <h2 class="post-card-title"><a href="/posts/${encodeURIComponent(post.slug)}">${escapeHtml(post.title)}</a></h2>
      <p class="post-card-excerpt">${excerpt}</p>
      <div class="post-card-footer">
        <span class="post-author">管理员</span>
        ${postTags(post.tags)}
      </div>
    </div>`;
  return `<article class="post-card ${featured ? 'post-card-featured' : ''} ${post.cover_url ? 'has-cover' : ''}">
    ${body}
    ${cover}
  </article>`;
}

export function renderHome(settings: SiteSettings, posts: PublicPost[]): string {
  const [featured, ...rest] = posts;
  const featuredHtml = featured
    ? `<section class="section"><div class="container">${postCard(featured, true)}</div></section>`
    : `<section class="section"><div class="container"><div class="empty-state"><h2>还没有文章</h2><p>去后台发布第一篇文章吧。</p></div></div></section>`;

  const latest = rest.length
    ? `<section class="section"><div class="container"><div class="section-head"><h2 class="section-title">最新文章</h2><a class="section-link" href="/posts">全部文章 →</a></div><div class="post-list">${rest.map((p) => postCard(p)).join('')}</div></div></section>`
    : '';

  const body = `
  <section class="hero">
    <div class="container hero-inner">
      <p class="hero-kicker">Blog</p>
      <h1 class="hero-title">${escapeHtml(settings.site_name)}</h1>
      <p class="hero-desc">${escapeHtml(settings.site_description)}</p>
      <div class="hero-actions">
        <a class="btn btn-primary" href="/posts">浏览文章</a>
        <a class="btn btn-ghost" href="/rss.xml">RSS 订阅</a>
      </div>
    </div>
  </section>
  ${featuredHtml}
  ${latest}`;

  return layout({ settings, title: undefined, description: settings.site_description, body });
}

export function renderPostList(settings: SiteSettings, posts: PublicPost[], opts: { title: string; subtitle?: string; page: number; totalPages: number; basePath: string; query?: string }): string {
  const list = posts.length
    ? `<div class="post-list">${posts.map((p) => postCard(p)).join('')}</div>`
    : `<div class="empty-state"><h2>暂无文章</h2><p>这里还没有内容。</p></div>`;

  const pager = renderPager(opts.page, opts.totalPages, opts.basePath, opts.query);
  const body = `
  <section class="page-hero">
    <div class="container">
      <p class="hero-kicker">Archive</p>
      <h1 class="page-title">${escapeHtml(opts.title)}</h1>
      ${opts.subtitle ? `<p class="page-subtitle">${escapeHtml(opts.subtitle)}</p>` : ''}
    </div>
  </section>
  <section class="section">
    <div class="container">
      ${list}
      ${pager}
    </div>
  </section>`;
  return layout({ settings, title: opts.title, description: opts.subtitle || settings.site_description, body });
}

function renderPager(page: number, totalPages: number, basePath: string, query?: string): string {
  if (totalPages <= 1) return '';
  const link = (p: number) => {
    const u = new URL(basePath, 'http://local');
    if (query) u.searchParams.set('q', query);
    if (p > 1) u.searchParams.set('page', String(p));
    const qs = u.searchParams.toString();
    return u.pathname + (qs ? `?${qs}` : '');
  };
  const prev = page > 1 ? `<a class="pager-link" href="${link(page - 1)}">← 上一页</a>` : '<span></span>';
  const next = page < totalPages ? `<a class="pager-link" href="${link(page + 1)}">下一页 →</a>` : '<span></span>';
  return `<div class="pager">${prev}<span class="pager-info">第 ${page} / ${totalPages} 页</span>${next}</div>`;
}

export function renderPostDetail(settings: SiteSettings, post: PublicPost, sidebar: { categories: CategoryRow[]; tags: TagRow[]; recent: PublicPost[]; archives: Array<{ archive: string; count: number }> }): string {
  const cover = post.cover_url ? `<div class="post-cover"><img src="${escapeHtml(post.cover_url)}" alt="${escapeHtml(post.title)}" /></div>` : '';
  const cats = post.categories.map((c) => `<a class="tag-chip" href="/category/${encodeURIComponent(c.slug)}">${escapeHtml(c.name)}</a>`).join('');
  const tags = post.tags.map((t) => `<a class="tag-chip" href="/tag/${encodeURIComponent(t.slug)}"># ${escapeHtml(t.name)}</a>`).join('');
  const archiveLinks = sidebar.archives.map((a) => `<li><a href="/archives/${encodeURIComponent(a.archive)}">${escapeHtml(a.archive.replace('-', ' 年 '))} 月</a><span>${a.count}</span></li>`).join('');
  const catLinks = sidebar.categories.map((c) => `<li><a href="/category/${encodeURIComponent(c.slug)}">${escapeHtml(c.name)}</a><span>${c.post_count ?? 0}</span></li>`).join('');
  const tagLinks = sidebar.tags.map((t) => `<a class="tag-chip tag-chip-sm" href="/tag/${encodeURIComponent(t.slug)}"># ${escapeHtml(t.name)}</a>`).join('');
  const recentLinks = sidebar.recent.map((p) => `<li><a href="/posts/${encodeURIComponent(p.slug)}">${escapeHtml(p.title)}</a><span class="side-date">${escapeHtml(formatDate(p.published_at || p.created_at))}</span></li>`).join('');

  const body = `
  <section class="page-hero post-hero">
    <div class="container">
      <a class="back-link" href="/posts">← 所有文章</a>
      <div class="post-taxonomy">${cats}${tags}</div>
      <h1 class="post-title">${escapeHtml(post.title)}</h1>
      ${post.excerpt ? `<p class="post-lead">${escapeHtml(post.excerpt)}</p>` : ''}
      <div class="post-meta post-meta-lg">
        <span>管理员</span>
        <span class="meta-dot">·</span>
        <span>${escapeHtml(formatDate(post.published_at || post.created_at))}</span>
        <span class="meta-dot">·</span>
        <span>${escapeHtml(readingTime(post.content_html))}</span>
        <span class="meta-dot">·</span>
        <span>${post.view_count} 次阅读</span>
      </div>
    </div>
  </section>
  <section class="section">
    <div class="container post-layout">
      <article class="post-main">
        ${cover}
        <div class="prose">${post.content_html}</div>
      </article>
      <aside class="post-sidebar">
        <div class="side-card">
          <h3 class="side-title">搜索</h3>
          <form class="side-search" action="/search" method="get">
            <input type="search" name="q" placeholder="搜索文章..." />
            <button type="submit">搜索</button>
          </form>
        </div>
        <div class="side-card">
          <h3 class="side-title">文章分类</h3>
          <ul class="side-list">${catLinks || '<li><span class="muted">暂无分类</span></li>'}</ul>
        </div>
        <div class="side-card">
          <h3 class="side-title">标签云</h3>
          <div class="side-tags">${tagLinks || '<span class="muted">暂无标签</span>'}</div>
        </div>
        <div class="side-card">
          <h3 class="side-title">最新文章</h3>
          <ul class="side-recent">${recentLinks || '<li><span class="muted">暂无文章</span></li>'}</ul>
        </div>
        <div class="side-card">
          <h3 class="side-title">文章归档</h3>
          <ul class="side-list">${archiveLinks || '<li><span class="muted">暂无归档</span></li>'}</ul>
        </div>
      </aside>
    </div>
  </section>`;

  return layout({ settings, title: post.title, description: getExcerpt(post.excerpt, post.content_html, 160), body });
}

export function renderPage(settings: SiteSettings, post: PublicPost): string {
  const body = `
  <section class="page-hero">
    <div class="container">
      <p class="hero-kicker">Page</p>
      <h1 class="page-title">${escapeHtml(post.title)}</h1>
      ${post.excerpt ? `<p class="page-subtitle">${escapeHtml(post.excerpt)}</p>` : ''}
    </div>
  </section>
  <section class="section">
    <div class="container narrow">
      <article class="prose">${post.content_html}</article>
    </div>
  </section>`;
  return layout({ settings, title: post.title, description: getExcerpt(post.excerpt, post.content_html, 160), body });
}

export function renderSearchPage(settings: SiteSettings, q: string, posts: PublicPost[], total: number): string {
  const result = q
    ? (posts.length
      ? `<div class="search-result-info">找到 ${total} 篇与 “${escapeHtml(q)}” 相关的文章</div><div class="post-list">${posts.map((p) => postCard(p)).join('')}</div>`
      : `<div class="empty-state"><h2>没有找到相关文章</h2><p>换个关键词试试，或者 <a href="/posts">浏览全部文章</a>。</p></div>`)
    : `<div class="search-hint">输入关键词搜索文章标题和正文。还没想好？<a href="/posts">浏览全部文章</a>。</div>`;

  const body = `
  <section class="page-hero">
    <div class="container narrow">
      <p class="hero-kicker">Search</p>
      <h1 class="page-title">你在找什么？</h1>
      <form class="search-form" action="/search" method="get">
        <input class="search-input" type="search" name="q" value="${escapeHtml(q)}" placeholder="搜索文章..." autofocus />
        <button class="btn btn-primary" type="submit">搜索</button>
      </form>
    </div>
  </section>
  <section class="section">
    <div class="container narrow">
      ${result}
    </div>
  </section>`;
  return layout({ settings, title: q ? `搜索：${q}` : '搜索', description: '搜索博客文章', body });
}

export function renderNotFound(settings: SiteSettings): string {
  const body = `
  <section class="section">
    <div class="container">
      <div class="empty-state not-found">
        <p class="hero-kicker">404</p>
        <h1>页面不存在</h1>
        <p>你访问的页面不存在，或者已经被移动。</p>
        <a class="btn btn-primary" href="/">返回首页</a>
      </div>
    </div>
  </section>`;
  return layout({ settings, title: '页面不存在', description: '页面不存在', body });
}

