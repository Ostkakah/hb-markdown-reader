/* ============================================================
   md-reader · 前端逻辑
   ============================================================ */
(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  const state = {
    tree: [],            // 服务端返回的全部根目录及其文件树
    file: null,          // 当前打开的文件路径
    outline: [],
    mode: 'read',        // read | edit（编辑模式是左源码右预览的分栏）
    dirty: false,        // 当前文件是否有未保存的修改
    writable: true,      // 当前文件是否可写（只读文件不允许保存）
    bookmarks: [],       // 当前文件的书签
    roots: [],           // 根目录路径列表
    activeRoot: null,    // 当前正在显示的根目录
  };
  let previewTimer = null;

  // ── 本地存储 ────────────────────────────────────────────
  const store = {
    get(k, d) {
      try {
        const v = localStorage.getItem('md-reader:' + k);
        return v == null ? d : JSON.parse(v);
      } catch {
        return d;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem('md-reader:' + k, JSON.stringify(v));
      } catch {
        /* 隐私模式下忽略 */
      }
    },
  };

  // ── API ─────────────────────────────────────────────────
  async function api(path, opts = {}) {
    const url = path + (path.includes('?') ? '&' : '?') + 't=' + encodeURIComponent(window.MD_TOKEN);
    const res = await fetch(url, {
      ...opts,
      headers: { 'x-md-token': window.MD_TOKEN, ...(opts.headers || {}) },
    });
    if (!res.ok) {
      let msg = 'HTTP ' + res.status;
      try {
        const j = await res.json();
        if (j && j.error) msg = j.error;
      } catch {
        /* ignore */
      }
      throw new Error(msg);
    }
    return res.json();
  }

  // ── 工具 ─────────────────────────────────────────────────
  const escapeHtml = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /**
   * 立即滚动到指定位置。
   * 全局 html{scroll-behavior:smooth} 会让 scrollTo 也走平滑动画，
   * 打开新文件时从几万像素高的文末缓缓滚回顶部体验很差 —— 这里强制瞬时。
   */
  function jumpTo(y) {
    const html = document.documentElement;
    const prev = html.style.scrollBehavior;
    html.style.scrollBehavior = 'auto';
    window.scrollTo(0, y);
    html.style.scrollBehavior = prev;
  }

  let toastTimer;
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (el.hidden = true), 2200);
  }

  /** GitHub 风格 slug，保留中文 */
  function slug(text) {
    return String(text)
      .trim()
      .toLowerCase()
      .replace(/[\s　]+/g, '-')
      .replace(/[^\p{L}\p{N}\-_]/gu, '')
      .replace(/-{2,}/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  // ── 书签 ─────────────────────────────────────────────────
  /** 友好时间：刚刚 / N 分钟前 / N 小时前 / 具体日期 */
  function fmtTime(ts) {
    const d = new Date(ts);
    const diff = Date.now() - ts;
    if (diff < 60 * 1000) return '刚刚';
    if (diff < 3600 * 1000) return Math.floor(diff / 60000) + ' 分钟前';
    if (diff < 86400 * 1000) return Math.floor(diff / 3600000) + ' 小时前';
    const p2 = (n) => String(n).padStart(2, '0');
    const sameYear = d.getFullYear() === new Date().getFullYear();
    return (sameYear ? '' : d.getFullYear() + '-') + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) +
      ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes());
  }

  /** 取当前阅读位置：最近的标题 + 相对偏移 + 一句上下文 */
  function currentAnchor() {
    const heads = $$('#content h1, #content h2, #content h3, #content h4');
    const pos = window.pageYOffset + 80;
    let heading = null;
    for (const h of heads) {
      if (h.getBoundingClientRect().top + window.pageYOffset <= pos) heading = h;
      else break;
    }
    let quote = '';
    const nodes = $$('#content p, #content li, #content h1, #content h2, #content h3, #content h4, #content pre, #content blockquote');
    for (const n of nodes) {
      const t = n.getBoundingClientRect().top + window.pageYOffset;
      if (t >= pos - 30) {
        quote = (n.textContent || '').trim().replace(/\s+/g, ' ');
        break;
      }
    }
    const hTop = heading ? heading.getBoundingClientRect().top + window.pageYOffset : 0;
    return {
      headingId: heading ? heading.id : null,
      headingText: heading ? heading.textContent.trim() : null,
      offset: heading ? Math.max(0, Math.round(pos - hTop)) : Math.round(window.pageYOffset),
      scrollY: Math.round(window.pageYOffset),
      quote: quote.slice(0, 100),
    };
  }

  async function loadBookmarks() {
    if (!state.file) {
      state.bookmarks = [];
      renderBookmarks();
      return;
    }
    try {
      const r = await api('/api/bookmarks?path=' + encodeURIComponent(state.file));
      state.bookmarks = r.bookmarks || [];
    } catch (e) {
      state.bookmarks = [];
    }
    renderBookmarks();
  }

  function renderBookmarks() {
    const box = $('#bmList');
    if (!box) return;
    box.innerHTML = '';
    const list = state.bookmarks || [];
    const badge = $('#bmBadge');
    badge.textContent = list.length;
    badge.hidden = list.length === 0;
    $('#btnResume').hidden = list.length === 0;

    if (!list.length) {
      box.innerHTML = '<div class="bm-empty">还没有书签<br><span class="muted">点「标记当前位置」记下你读到这里</span></div>';
      return;
    }
    for (const b of list) {
      const row = document.createElement('div');
      row.className = 'bm-item';
      const main = document.createElement('div');
      main.className = 'bm-main';
      const t = document.createElement('div');
      t.className = 'bm-time';
      t.textContent = fmtTime(b.createdAt);
      t.title = new Date(b.createdAt).toLocaleString('zh-CN');
      const c = document.createElement('div');
      c.className = 'bm-ctx';
      c.textContent = b.headingText
        ? b.headingText + (b.quote ? ' · ' + b.quote : '')
        : (b.quote || '（文档开头）');
      main.appendChild(t);
      main.appendChild(c);
      const del = document.createElement('button');
      del.className = 'bm-del';
      del.type = 'button';
      del.title = '删除书签';
      del.textContent = '🗑';
      del.addEventListener('click', async (e) => {
        e.stopPropagation();
        try {
          await api('/api/bookmarks?id=' + encodeURIComponent(b.id), { method: 'DELETE' });
          await loadBookmarks();
          toast('已删除书签');
        } catch (err) {
          toast('删除失败：' + err.message);
        }
      });
      row.appendChild(main);
      row.appendChild(del);
      row.addEventListener('click', () => jumpToBookmark(b));
      box.appendChild(row);
    }
  }

  /** 在当前位置打个书签 */
  async function addBookmark() {
    if (!state.file) return toast('先打开一个文件');
    try {
      const a = currentAnchor();
      const r = await api('/api/bookmarks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.assign({ path: state.file }, a)),
      });
      await loadBookmarks();
      openBmPanel();
      toast('已标记书签 · ' + fmtTime(r.bookmark.createdAt));
    } catch (e) {
      toast('标记失败：' + e.message);
    }
  }

  /** 跳到书签位置（优先按标题定位，标题没了再退回滚动值） */
  function jumpToBookmark(b) {
    let y = b.scrollY || 0;
    if (b.headingId) {
      const h = document.getElementById(b.headingId);
      if (h) y = h.getBoundingClientRect().top + window.pageYOffset + (b.offset || 0);
    }
    jumpTo(Math.max(0, y));
    flashAt(y);
    $('#bmPanel').hidden = true;
    toast('已跳转到书签 · 标记于 ' + fmtTime(b.createdAt));
  }

  /** 回到最近一次标记的位置 */
  function resumeLastBookmark() {
    const list = state.bookmarks || [];
    if (!list.length) return toast('这个文件还没有书签');
    jumpToBookmark(list[0]);
  }

  /** 在目标位置闪一下 */
  function flashAt(y) {
    const nodes = $$('#content p, #content li, #content h1, #content h2, #content h3, #content h4, #content pre, #content blockquote');
    let target = null;
    for (const n of nodes) {
      const t = n.getBoundingClientRect().top + window.pageYOffset;
      if (t >= y - 40) {
        target = n;
        break;
      }
    }
    if (!target) return;
    target.classList.add('flash');
    setTimeout(() => target.classList.remove('flash'), 1900);
  }

  function openBmPanel() {
    $('#bmPanel').hidden = false;
    loadBookmarks();
  }

  // ── Markdown 渲染 ───────────────────────────────────────
  let slugSeen = {};
  marked.use({
    gfm: true,
    breaks: false,
    renderer: {
      heading({ tokens, depth }) {
        const text = this.parser.parseInline(tokens);
        let id = slug(text) || 'h';
        if (slugSeen[id]) id = id + '-' + ++slugSeen[id];
        else slugSeen[id] = 0;
        return `<h${depth} id="${escapeHtml(id)}">${text}</h${depth}>`;
      },
      code({ text, lang }) {
        const language = lang && hljs.getLanguage(lang) ? lang : 'plaintext';
        let html;
        try {
          html = hljs.highlight(text, { language }).value;
        } catch {
          html = escapeHtml(text);
        }
        const label = (lang || 'text').toLowerCase();
        return (
          '<div class="codeblk">' +
          `<span class="lang">${escapeHtml(label)}</span>` +
          '<button class="copy" type="button">复制</button>' +
          `<pre><code class="hljs language-${escapeHtml(language)}">${html}</code></pre>` +
          '</div>'
        );
      },
    },
  });

  // ── 渲染后处理 ───────────────────────────────────────────
  function postProcess(container) {
    // 表格包一层，便于横向滚动
    $$('table', container).forEach((t) => {
      if (t.parentElement && t.parentElement.classList.contains('tbl-wrap')) return;
      const w = document.createElement('div');
      w.className = 'tbl-wrap';
      t.parentNode.insertBefore(w, t);
      w.appendChild(t);
    });

    // 代码块复制按钮
    $$('.codeblk', container).forEach((blk) => {
      const btn = $('.copy', blk);
      const code = $('code', blk);
      if (!btn || !code) return;
      btn.addEventListener('click', async () => {
        const text = code.innerText;
        try {
          await navigator.clipboard.writeText(text);
        } catch {
          const ta = document.createElement('textarea');
          ta.value = text;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          document.body.removeChild(ta);
        }
        btn.textContent = '已复制';
        btn.classList.add('ok');
        setTimeout(() => {
          btn.textContent = '复制';
          btn.classList.remove('ok');
        }, 1400);
      });
    });

    // 站内锚点跳转
    $$('a[href^="#"]', container).forEach((a) => {
      a.addEventListener('click', (e) => {
        const el = document.getElementById(decodeURIComponent(a.getAttribute('href').slice(1)));
        if (!el) return;
        e.preventDefault();
        jumpTo(el.getBoundingClientRect().top + window.pageYOffset - 66);
      });
    });
  }

  // ── 大纲 ─────────────────────────────────────────────────
  function buildOutline() {
    const box = $('#outlineNav');
    box.innerHTML = '';
    state.outline = [];

    $$('#content h2, #content h3, #content h4').forEach((h) => {
      if (!h.id) return;
      const a = document.createElement('a');
      a.href = '#' + h.id;
      a.textContent = h.textContent.trim();
      const lv = Number(h.tagName[1]);
      a.className = lv >= 4 ? 'lv4' : lv === 3 ? 'lv3' : '';
      a.addEventListener('click', (e) => {
        e.preventDefault();
        jumpTo(h.getBoundingClientRect().top + window.pageYOffset - 66);
      });
      box.appendChild(a);
      state.outline.push({ el: h, a });
    });
    spy();
  }

  function spy() {
    if (!state.outline.length) return;
    // 取「最后一个已滚过顶部的标题」作为当前章节；还在文档顶部时高亮第一个标题
    let best = state.outline[0];
    for (const o of state.outline) {
      if (o.el.getBoundingClientRect().top <= 80) best = o;
      else break;
    }
    state.outline.forEach((o) => o.a.classList.remove('active'));
    if (best) {
      best.a.classList.add('active');
      const box = $('#outlineNav');
      const top = best.a.offsetTop;
      if (top < box.scrollTop + 40 || top > box.scrollTop + box.clientHeight - 60) {
        box.scrollTop = Math.max(0, top - box.clientHeight / 2);
      }
    }
  }

  // ── 打开文件 ─────────────────────────────────────────────
  async function openFile(path, opts = {}) {
    // 切文件前先把没保存的改动存下来，避免丢内容
    if (state.dirty && state.file && state.file !== path) {
      await saveFile({ silent: true });
    }
    try {
      const f = await api('/api/file?path=' + encodeURIComponent(path));
      state.file = f.path;
      store.set('lastFile', f.path);

      $('#empty').hidden = true;
      $('#workspace').hidden = false;
      $('#src').value = f.content;
      setDirty(false);
      renderPreview(f.content);

      // 只读文件：提示并禁用「保存」，但仍可「另存为」
      state.writable = f.writable !== false;
      $('#roBadge').hidden = state.writable;
      $('#btnSave').disabled = !state.writable;
      $('#btnSave').title = state.writable ? '保存 (Ctrl+S)' : '该文件是只读的，请用「另存为」';

      $('#crumb').innerHTML = `<span title="${escapeHtml(f.path)}">${escapeHtml(f.name)}</span>`;
      markActiveTree();
      loadBookmarks();
      jumpTo(0);
      updateProgress();
      // 同步到地址栏：刷新不丢当前文件，也方便把链接发给同事
      try {
        history.replaceState(null, '', '?file=' + encodeURIComponent(f.path));
      } catch {
        /* ignore */
      }

      if (opts.highlight) highlightInContent(opts.highlight);
    } catch (e) {
      if (!opts.quiet) toast('打开失败：' + e.message);
    }
  }

  /** 渲染 Markdown 到右侧预览区 */
  function renderPreview(md) {
    slugSeen = {};
    $('#content').innerHTML = marked.parse(md == null ? '' : md);
    postProcess($('#content'));
    buildOutline();
  }

  // ── 阅读 / 编辑（分栏）模式 ───────────────────────────────
  function setMode(mode) {
    state.mode = mode === 'edit' ? 'edit' : 'read';
    const edit = state.mode === 'edit';
    $('#workspace').className = 'workspace ' + (edit ? 'split' : 'read');
    $('#srcPane').hidden = !edit;
    $('#modeRead').classList.toggle('on', !edit);
    $('#modeEdit').classList.toggle('on', edit);
    $('#modeRead').setAttribute('aria-selected', String(!edit));
    $('#modeEdit').setAttribute('aria-selected', String(edit));
    if (edit) {
      // 光标停在开头：否则聚焦会把整页滚到文末（长文档尤其明显）
      const ta = $('#src');
      ta.focus();
      try {
        ta.setSelectionRange(0, 0);
      } catch (e) {
        /* ignore */
      }
      ta.scrollTop = 0;
      ta.scrollLeft = 0;
      jumpTo(0);
    }
    updateProgress();
  }

  function setDirty(v) {
    state.dirty = !!v;
    $('#dirtyBadge').hidden = !v;
  }

  /** 保存当前文件 */
  async function saveFile(opts = {}) {
    if (!state.file) {
      if (!opts.silent) toast('没有正在编辑的文件');
      return false;
    }
    try {
      const r = await api('/api/file', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: state.file, content: $('#src').value }),
      });
      setDirty(false);
      if (!opts.silent) toast('已保存 ' + r.path.split(/[\/]/).pop());
      return true;
    } catch (e) {
      const msg = String((e && e.message) || e);
      if (/只读/.test(msg)) {
        toast(msg);
        // 直接引导另存为，别让用户卡在这
        setTimeout(() => saveAs(), 600);
      } else {
        toast('保存失败：' + msg);
      }
      return false;
    }
  }

  /** 另存为新文件 */
  async function saveAs() {
    if (!state.file) return toast('没有正在编辑的文件');
    const dir = state.activeRoot || state.roots[0];
    if (!dir) return toast('请先添加一个目录');
    const base = (state.file.split(/[\/]/).pop() || 'note').replace(/\.(md|markdown|mdx|mdown|mkd)$/i, '');
    const name = await openModal({
      title: '另存为',
      hint: '将创建在：' + dir,
      placeholder: '新文件名',
      value: base + '-副本',
    });
    if (!name) return;
    try {
      const r = await api('/api/new-file', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dir: dir, name: name, content: $('#src').value }),
      });
      await loadTree(state.activeRoot);
      await openFile(r.path);
      setMode('edit');
      toast('已另存为 ' + r.name);
    } catch (e) {
      toast('另存为失败：' + e.message);
    }
  }

  /** 新建 Markdown 文件 */
  async function newFile() {
    const dir = state.activeRoot || state.roots[0];
    if (!dir) return toast('请先添加一个目录');
    const name = await openModal({
      title: '新建 Markdown 文件',
      hint: '将创建在：' + dir,
      placeholder: '文件名，例如 面试话术整理',
      value: '',
    });
    if (!name) return;
    try {
      const r = await api('/api/new-file', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dir: dir, name: name }),
      });
      await loadTree(state.activeRoot);
      await openFile(r.path);
      setMode('edit');
      toast('已创建 ' + r.name);
    } catch (e) {
      toast('新建失败：' + e.message);
    }
  }

  // ── 通用弹窗 ─────────────────────────────────────────────
  function openModal(opts) {
    return new Promise((resolve) => {
      const modal = $('#modal');
      const input = $('#modalInput');
      const err = $('#modalErr');
      $('#modalTitle').textContent = opts.title || '';
      $('#modalHint').textContent = opts.hint || '';
      $('#modalHint').hidden = !opts.hint;
      input.placeholder = opts.placeholder || '';
      input.value = opts.value || '';
      err.hidden = true;
      modal.hidden = false;
      setTimeout(() => {
        input.focus();
        input.select();
      }, 0);

      function done(v) {
        modal.hidden = true;
        $('#modalOk').removeEventListener('click', onOk);
        $('#modalCancel').removeEventListener('click', onCancel);
        input.removeEventListener('keydown', onKey);
        modal.removeEventListener('mousedown', onBackdrop);
        resolve(v);
      }
      function onOk() {
        const v = input.value.trim();
        if (!v) {
          err.textContent = '请填写内容';
          err.hidden = false;
          input.focus();
          return;
        }
        done(v);
      }
      function onCancel() { done(null); }
      function onKey(e) {
        if (e.key === 'Enter') { e.preventDefault(); onOk(); }
        else if (e.key === 'Escape') { e.preventDefault(); done(null); }
      }
      function onBackdrop(e) { if (e.target === modal) done(null); }
      $('#modalOk').addEventListener('click', onOk);
      $('#modalCancel').addEventListener('click', onCancel);
      input.addEventListener('keydown', onKey);
      modal.addEventListener('mousedown', onBackdrop);
    });
  }

  /** 在正文里高亮第一个命中位置 */
  function highlightInContent(q) {
    $$('#content mark').forEach((m) => {
      const p = m.parentNode;
      p.replaceChild(document.createTextNode(m.textContent), m);
      p.normalize();
    });
    if (!q) return;
    const needle = q.toLowerCase();
    const walker = document.createTreeWalker($('#content'), NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const idx = node.nodeValue.toLowerCase().indexOf(needle);
      if (idx < 0) continue;
      const range = document.createRange();
      range.setStart(node, idx);
      range.setEnd(node, idx + q.length);
      const mark = document.createElement('mark');
      try {
        range.surroundContents(mark);
        jumpTo(mark.getBoundingClientRect().top + window.pageYOffset - window.innerHeight / 2);
        return;
      } catch {
        /* 跨节点则放弃 */
      }
    }
  }

  // ── 文件树 ───────────────────────────────────────────────
  function buildTreeModel(items) {
    const root = { type: 'dir', name: '', path: '', children: [] };
    const dirs = new Map([['', root]]);
    const files = [];

    for (const it of items) {
      if (it.type === 'dir') dirs.set(it.rel, { type: 'dir', name: it.name, path: it.path, rel: it.rel, children: [] });
      else files.push(it);
    }
    const parentOf = (rel) => {
      const i = rel.lastIndexOf('/');
      return i < 0 ? root : dirs.get(rel.slice(0, i)) || root;
    };
    for (const [rel, node] of dirs) {
      if (rel === '') continue;
      parentOf(rel).children.push(node);
    }
    for (const f of files) {
      parentOf(f.rel).children.push({ type: 'file', name: f.name, path: f.path, rel: f.rel, size: f.size, mtime: f.mtime });
    }
    const sort = (n) => {
      n.children.sort((a, b) =>
        a.type !== b.type ? (a.type === 'dir' ? -1 : 1) : a.name.localeCompare(b.name, 'zh-Hans-CN')
      );
      n.children.forEach((c) => c.type === 'dir' && sort(c));
    };
    sort(root);
    return root.children;
  }

  /** 底部/下拉框里显示的目录说明 */
  function updateRootInfo() {
    $('#rootInfo').textContent = state.activeRoot
      ? state.activeRoot + (state.roots.length > 1 ? `  (共 ${state.roots.length} 个目录)` : '')
      : '未设置目录';
  }

  /** 渲染根目录下拉框 */
  function renderRootSelect() {
    const sel = $('#rootSelect');
    sel.innerHTML = '';
    state.roots.forEach((p) => {
      const o = document.createElement('option');
      o.value = p;
      o.textContent = p;
      if (p === state.activeRoot) o.selected = true;
      sel.appendChild(o);
    });
    // 有多个目录时，给一个「移除当前目录」的出口
    if (state.roots.length > 1) {
      const o = document.createElement('option');
      o.value = '__remove__';
      o.textContent = '— 移除当前目录 —';
      sel.appendChild(o);
    }
    sel.title = state.activeRoot || '';
    updateRootInfo();
  }

  /** 切换当前显示的根目录 */
  function switchRoot(p) {
    // 必须是已登记的目录，否则下拉框会变成空白
    if (!p || !state.roots.includes(p) || p === state.activeRoot) {
      renderRootSelect();
      return;
    }
    state.activeRoot = p;
    store.set('activeRoot', p);
    renderRootSelect();
    renderTree();
    // 目录换了，之前打开的文件可能已不在范围内
    if (state.file && !state.file.toLowerCase().startsWith(p.toLowerCase())) {
      $('#crumb').innerHTML = '<span class="muted">未打开文件</span>';
      $('#empty').hidden = false;
      $('#workspace').hidden = true;
      $('#src').value = '';
      setDirty(false);
      state.file = null;
      buildOutline();
    }
  }

  function renderTree() {
    const box = $('#tree');
    box.innerHTML = '';
    const filter = $('#fileFilter').value.trim().toLowerCase();

    const roots = state.activeRoot
      ? state.tree.filter((r) => r.path === state.activeRoot)
      : state.tree;

    if (!roots.length) {
      const empty = document.createElement('div');
      empty.className = 'muted';
      empty.style.cssText = 'padding:10px 14px;font-size:12.5px';
      empty.textContent = '（没有可显示的目录）';
      box.appendChild(empty);
      return;
    }

    roots.forEach((r) => {
      const kids = buildTreeModel(r.items);
      if (!kids.length) {
        const empty = document.createElement('div');
        empty.className = 'muted';
        empty.style.cssText = 'padding:10px 14px;font-size:12.5px';
        empty.textContent = '（该目录下没有 .md 文件）';
        box.appendChild(empty);
        return;
      }
      box.appendChild(makeNode(kids, 0, filter));
    });
    markActiveTree();
  }

  function makeNode(nodes, depth, filter) {
    const frag = document.createDocumentFragment();
    for (const n of nodes) {
      if (n.type === 'dir') {
        const kids = makeNode(n.children, depth + 1, filter);
        if (!kids.childNodes.length) continue;
        const wrap = document.createElement('div');
        wrap.className = 'tnode tfolder';
        const label = document.createElement('div');
        label.className = 'tlabel';
        label.innerHTML = `<span class="ico">▾</span><span class="nm">${escapeHtml(n.name)}</span>`;
        const holder = document.createElement('div');
        holder.className = 'tkids';
        holder.appendChild(kids);
        label.addEventListener('click', () => {
          wrap.classList.toggle('closed');
          $('.ico', label).textContent = wrap.classList.contains('closed') ? '▸' : '▾';
        });
        wrap.appendChild(label);
        wrap.appendChild(holder);
        frag.appendChild(wrap);
      } else {
        if (filter && !n.name.toLowerCase().includes(filter) && !n.rel.toLowerCase().includes(filter)) continue;
        const wrap = document.createElement('div');
        wrap.className = 'tnode tfile';
        wrap.dataset.path = n.path;
        const label = document.createElement('div');
        label.className = 'tlabel';
        label.innerHTML = `<span class="ico">▪</span><span class="nm">${escapeHtml(n.name)}</span>`;
        label.title = n.rel;
        label.addEventListener('click', () => openFile(n.path));
        wrap.appendChild(label);
        frag.appendChild(wrap);
      }
    }
    return frag;
  }

  function markActiveTree() {
    $$('#tree .tfile').forEach((el) => el.classList.toggle('active', el.dataset.path === state.file));
  }

  // ── 搜索 ─────────────────────────────────────────────────
  let searchTimer;
  function runSearch() {
    const q = $('#q').value.trim();
    const panel = $('#searchPanel');
    if (!q) {
      panel.hidden = true;
      return;
    }
    clearTimeout(searchTimer);
    searchTimer = setTimeout(async () => {
      try {
        const r = await api('/api/search?q=' + encodeURIComponent(q));
        renderSearchResults(r);
        panel.hidden = false;
      } catch (e) {
        toast('搜索失败：' + e.message);
      }
    }, 220);
  }

  function renderSearchResults(r) {
    const body = $('#spBody');
    body.innerHTML = '';
    $('#spTitle').textContent = `搜索「${r.query}」 · ${r.results.length} 个文件命中`;
    if (!r.results.length) {
      body.innerHTML = '<div class="muted" style="padding:16px;font-size:13px">没有找到匹配内容</div>';
      return;
    }
    for (const f of r.results) {
      const box = document.createElement('div');
      box.className = 'sr-file';
      const name = document.createElement('div');
      name.className = 'sr-name';
      name.textContent = `${f.rel}  (${f.count})`;
      box.appendChild(name);
      for (const h of f.hits.slice(0, 6)) {
        const hit = document.createElement('div');
        hit.className = 'sr-hit';
        const txt = escapeHtml(h.text.trim());
        const i = txt.toLowerCase().indexOf(escapeHtml(r.query).toLowerCase());
        hit.innerHTML =
          '<span class="muted">' + h.line + ': </span>' +
          (i >= 0 ? txt.slice(0, i) + '<b>' + txt.slice(i, i + r.query.length) + '</b>' + txt.slice(i + r.query.length) : txt);
        box.appendChild(hit);
      }
      if (f.count > 6) {
        const more = document.createElement('div');
        more.className = 'sr-hit muted';
        more.textContent = `… 还有 ${f.count - 6} 处`;
        box.appendChild(more);
      }
      box.addEventListener('click', () => {
        $('#searchPanel').hidden = true;
        openFile(f.path, { highlight: r.query });
      });
      body.appendChild(box);
    }
  }

  // ── 滚动进度 ─────────────────────────────────────────────
  function updateProgress() {
    const h = document.documentElement;
    const max = h.scrollHeight - h.clientHeight;
    $('#progress').style.width = (max > 0 ? (h.scrollTop / max) * 100 : 0) + '%';
  }

  // ── 主题 ─────────────────────────────────────────────────
  function setTheme(t) {
    document.documentElement.setAttribute('data-theme', t);
    store.set('theme', t);
    $('#btnTheme').classList.toggle('on', t === 'dark');
  }

  // ── 载入 ─────────────────────────────────────────────────
  async function loadTree(preferRoot) {
    try {
      const r = await api('/api/tree');
      state.tree = r.roots;
      state.roots = r.roots.map((x) => x.path);
      // 优先用刚添加的目录，否则用上次看的，最后用第一个
      const saved = store.get('activeRoot', null);
      const want = preferRoot || saved || state.roots[0] || null;
      state.activeRoot = state.roots.includes(want) ? want : state.roots[0] || null;
      renderRootSelect();
      renderTree();
    } catch (e) {
      toast('读取目录失败：' + e.message);
    }
  }

  /** 大纲面板开合：顶栏按钮和边缘把手共用同一套状态 */
  function setOutlineOpen(open) {
    const l = document.querySelector('.layout');
    l.classList.toggle('no-outline', !open);
    $('#btnOutline').classList.toggle('on', open);
    const t = $('#outlineToggle');
    t.title = open ? '收起大纲 (Ctrl+G)' : '展开大纲 (Ctrl+G)';
    t.setAttribute('aria-label', open ? '收起大纲' : '展开大纲');
    // 收起后正文要补回右侧空间，避免内容被挤偏
    updateProgress();
  }

  function toggleOutline() {
    const l = document.querySelector('.layout');
    setOutlineOpen(l.classList.contains('no-outline'));
  }

  function bindEvents() {
    $('#btnTheme').addEventListener('click', () => {
      const cur = document.documentElement.getAttribute('data-theme');
      setTheme(cur === 'dark' ? 'light' : 'dark');
    });

    $('#btnPrint').addEventListener('click', () => window.print());

    $('#btnTree').addEventListener('click', () => {
      document.querySelector('.layout').classList.toggle('no-side');
      $('#btnTree').classList.toggle('on', !document.querySelector('.layout').classList.contains('no-side'));
    });

    $('#btnOutline').addEventListener('click', toggleOutline);
    $('#outlineToggle').addEventListener('click', toggleOutline);

    // 阅读 / 编辑（分栏）切换
    $('#modeRead').addEventListener('click', () => setMode('read'));
    $('#modeEdit').addEventListener('click', () => {
      if (!state.file) return toast('先打开一个文件');
      setMode('edit');
    });

    // 书签
    $('#btnBookmark').addEventListener('click', () => {
      if ($('#bmPanel').hidden) openBmPanel();
      else $('#bmPanel').hidden = true;
    });
    $('#bmClose').addEventListener('click', () => ($('#bmPanel').hidden = true));
    $('#btnAddBm').addEventListener('click', () => addBookmark());
    $('#btnResume').addEventListener('click', () => resumeLastBookmark());

    // 新建文件
    $('#btnNewFile').addEventListener('click', () => newFile());

    // 保存 / 另存为
    $('#btnSave').addEventListener('click', () => saveFile());
    $('#btnSaveAs').addEventListener('click', () => saveAs());

    // 源码区输入 -> 右侧实时预览
    $('#src').addEventListener('input', () => {
      setDirty(true);
      clearTimeout(previewTimer);
      previewTimer = setTimeout(() => renderPreview($('#src').value), 180);
    });

    // 离开页面前提醒未保存
    window.addEventListener('beforeunload', (e) => {
      if (state.dirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    });

    $('#btnOpenRoot').addEventListener('click', async () => {
      const btn = $('#btnOpenRoot');
      btn.disabled = true;
      btn.textContent = '选择目录中…';
      try {
        const r = await api('/api/open-root', { method: 'POST' });
        if (r.cancelled) return;
        if (!r.ok) return toast(r.error || '打开目录失败');
        await loadTree(r.path);          // ← 关键：切到刚选的目录
        toast('已切换到 ' + r.path);
      } catch (e) {
        toast('打开目录失败：' + e.message);
      } finally {
        btn.disabled = false;
        btn.textContent = '📂 更换目录';
      }
    });

    $('#rootSelect').addEventListener('change', async (e) => {
      const v = e.target.value;
      if (v === '__remove__') {
        const target = state.activeRoot;
        try {
          const r = await api('/api/remove-root?path=' + encodeURIComponent(target), { method: 'POST' });
          if (r.ok) {
            toast('已移除 ' + target);
            store.set('activeRoot', null);
            state.activeRoot = null;
            await loadTree();
          } else {
            toast(r.error || '移除失败');
          }
        } catch (e) {
          toast('移除失败：' + e.message);
        }
        renderRootSelect();
        return;
      }
      switchRoot(v);
    });
    $('#fileFilter').addEventListener('input', renderTree);
    $('#fileFilter').addEventListener('change', renderTree);
    $('#q').addEventListener('input', runSearch);
    $('#q').addEventListener('change', runSearch);
    $('#btnClearSearch').addEventListener('click', () => {
      $('#q').value = '';
      $('#searchPanel').hidden = true;
      $('#q').focus();
    });
    $('#spClose').addEventListener('click', () => ($('#searchPanel').hidden = true));

    window.addEventListener('scroll', () => {
      // 同步先刷一次（保证无合成器环境下也更新），rAF 里再刷一次读最终位置
      updateProgress();
      if (!scrollTicking) {
        scrollTicking = true;
        requestAnimationFrame(() => {
          updateProgress();
          spy();
          scrollTicking = false;
        });
      }
    }, { passive: true });

    window.addEventListener('resize', updateProgress);

    // 快捷键
    document.addEventListener('keydown', (e) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      const k = e.key.toLowerCase();
      if (k === 'f') {
        e.preventDefault();
        $('#q').focus();
        $('#q').select();
      } else if (k === 'b') {
        e.preventDefault();
        $('#btnTree').click();
      } else if (k === 'g') {
        e.preventDefault();
        $('#btnOutline').click();
      } else if (k === 'd') {
        e.preventDefault();
        $('#btnTheme').click();
      } else if (k === 'e') {
        e.preventDefault();
        $('#modeEdit').click();
      } else if (k === 's') {
        e.preventDefault();
        saveFile();
      } else if (k === 'n') {
        e.preventDefault();
        newFile();
      } else if (k === 'b' && e.shiftKey) {
        e.preventDefault();
        $('#btnBookmark').click();
      }
    });

    // 拖拽打开
    let dragDepth = 0;
    window.addEventListener('dragenter', (e) => {
      e.preventDefault();
      dragDepth++;
      $('#dropHint').hidden = false;
    });
    window.addEventListener('dragover', (e) => e.preventDefault());
    window.addEventListener('dragleave', (e) => {
      e.preventDefault();
      if (--dragDepth <= 0) {
        dragDepth = 0;
        $('#dropHint').hidden = true;
      }
    });
    window.addEventListener('drop', async (e) => {
      e.preventDefault();
      dragDepth = 0;
      $('#dropHint').hidden = true;
      const file = e.dataTransfer.files && e.dataTransfer.files[0];
      if (!file) return;
      if (!/\.(md|markdown|mdx|mdown|mkd)$/i.test(file.name)) return toast('只支持 Markdown 文件');
      const text = await file.text();
      state.file = null;
      $('#empty').hidden = true;
      $('#workspace').hidden = false;
      $('#src').value = text;
      setDirty(false);
      renderPreview(text);
      $('#crumb').innerHTML = `<span>${escapeHtml(file.name)}</span> <span class="muted">（本地拖入）</span>`;
      buildOutline();
      jumpTo(0);
    });
  }

  let scrollTicking = false;

  // ── 启动 ─────────────────────────────────────────────────
  async function init() {
    const theme = store.get('theme', null);
    if (theme) setTheme(theme);
    else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) setTheme('dark');
    else $('#btnTheme').classList.remove('on');

    bindEvents();
    await loadTree();

    const deepLink = new URLSearchParams(location.search).get('file');
    const last = deepLink || store.get('lastFile', null);
    if (last) {
      try {
        await openFile(last, { quiet: true });
      } catch {
        // 上次打开的文件可能已被删除/移动，静默忽略即可，不必打扰用户
        if (deepLink) toast('无法打开指定的文件');
      }
    }
    updateProgress();
  }

  init();
})();
