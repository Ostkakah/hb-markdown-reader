#!/usr/bin/env node
'use strict';
/**
 * md-reader —— 本地 Markdown 阅读器 · 服务端（零第三方依赖）
 *
 * 只监听 127.0.0.1，并要求请求带上启动时随机生成的 token，
 * 避免本机其它网页 / 恶意站点借浏览器读取你的本地文件。
 */

const http = require('http');
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { spawn } = require('child_process');

const APP_DIR = __dirname;
const PUBLIC_DIR = path.join(APP_DIR, 'public');
const STATE_FILE = path.join(APP_DIR, '.state.json');

// ── 配置 ──────────────────────────────────────────────────────────────────
const MD_RE = /\.(md|markdown|mdx|mdown|mkd)$/i;
const SKIP_DIR = new Set([
  'node_modules', '.git', '.svn', '.hg', '.idea', '.vscode', 'dist', 'build',
  'out', '.next', '.nuxt', '.cache', '__pycache__', 'venv', '.venv', 'target',
]);
const MAX_FILE_BYTES = 8 * 1024 * 1024;      // 单文件上限 8MB
const MAX_HITS_PER_FILE = 60;                 // 单文件最多返回 60 条命中
const MAX_FILES_WITH_HITS = 300;              // 最多返回 300 个命中文件
const MAX_DEPTH = 12;

const TOKEN = crypto.randomBytes(16).toString('hex');

/** 允许访问的根目录集合（用户显式打开过的目录） */
const roots = new Set();
/** 最近打开的文件 */
let recent = [];
/** 书签：{id, path, headingId, headingText, offset, scrollY, quote, createdAt} */
let bookmarks = [];

// ── 工具函数 ──────────────────────────────────────────────────────────────
const isWin = process.platform === 'win32';
/** Windows 下路径大小写不敏感，比较时统一小写 */
const norm = (p) => (isWin ? p.toLowerCase() : p);

function toReal(p) {
  try {
    return fs.realpathSync.native(p);
  } catch {
    return path.resolve(p);
  }
}

function isMarkdown(name) {
  return MD_RE.test(name);
}

/** 判断 p 是否落在某个允许的根目录内（防目录穿越） */
function withinRoots(p) {
  const target = norm(path.resolve(p));
  for (const root of roots) {
    const r = norm(root);
    if (target === r || target.startsWith(r + path.sep)) return true;
  }
  return false;
}

/** 递归收集目录下的 markdown 文件 */
function collect(dir, base, out, depth = 0) {
  if (depth > MAX_DEPTH) return;
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  entries.sort((a, b) => {
    if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1;
    return a.name.localeCompare(b.name, 'zh-Hans-CN');
  });
  for (const e of entries) {
    if (e.name.startsWith('.') || SKIP_DIR.has(e.name)) continue;
    const full = path.join(dir, e.name);
    // rel 统一用 / 分隔，方便前端按段拆目录层级
    const rel = path.relative(base, full).split(path.sep).join('/');
    if (e.isDirectory()) {
      out.push({ type: 'dir', name: e.name, rel, path: full });
      collect(full, base, out, depth + 1);
    } else if (isMarkdown(e.name)) {
      let st;
      try {
        st = fs.statSync(full);
      } catch {
        continue;
      }
      out.push({
        type: 'file',
        name: e.name,
        rel,
        path: full,
        size: st.size,
        mtime: st.mtimeMs,
      });
    }
  }
}

/** 在单个文件里做字面量搜索，返回命中行 */
function searchInFile(file, needleLower) {
  let content;
  try {
    const st = fs.statSync(file);
    if (st.size > MAX_FILE_BYTES) return [];
    content = fs.readFileSync(file, 'utf8');
  } catch {
    return [];
  }
  const lines = content.split(/\r?\n/);
  const hits = [];
  for (let i = 0; i < lines.length; i++) {
    const low = lines[i].toLowerCase();
    let from = 0;
    let count = 0;
    for (;;) {
      const col = low.indexOf(needleLower, from);
      if (col < 0) break;
      hits.push({ line: i + 1, col: col + 1, text: lines[i].slice(0, 400) });
      count++;
      if (count >= MAX_HITS_PER_FILE || hits.length >= MAX_HITS_PER_FILE) break;
      from = col + Math.max(1, needleLower.length);
    }
    if (hits.length >= MAX_HITS_PER_FILE) break;
  }
  return hits;
}

/** 读取状态文件（最近打开等） */
let stateFile = STATE_FILE;

function loadState() {
  try {
    const s = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    if (Array.isArray(s.recent)) recent = s.recent.slice(0, 30);
    if (Array.isArray(s.bookmarks)) bookmarks = s.bookmarks;
    if (Array.isArray(s.roots)) s.roots.forEach((r) => roots.add(toReal(r)));
  } catch {
    /* 首次运行没有状态文件，忽略 */
  }
}
function saveState() {
  try {
    fs.mkdirSync(path.dirname(stateFile), { recursive: true });
    fs.writeFileSync(
      stateFile,
      JSON.stringify({ recent, roots: [...roots], bookmarks }, null, 2),
      'utf8'
    );
  } catch {
    /* 状态写失败不影响使用 */
  }
}

function pushRecent(filePath) {
  recent = [filePath, ...recent.filter((p) => p !== filePath)].slice(0, 30);
  saveState();
}

/**
 * 目录选择器。默认用 PowerShell 弹 WinForms 对话框；
 * Electron 会注入自己的原生对话框（作为子进程的对话框容易跑到窗口后面）。
 * 注意：必须是模块级变量 —— handleApi 在模块作用域，取不到 startServer 里的局部变量。
 */
let folderPicker = null;

/**
 * 弹出 Windows 原生文件夹选择框。
 * 用 PowerShell + WinForms 实现，避免引入 Electron 之类的重量级依赖。
 */
function pickFolder() {
  return new Promise((resolve) => {
    if (!isWin) return resolve(null);
    const ps = [
      'Add-Type -AssemblyName System.Windows.Forms;',
      '$f = New-Object System.Windows.Forms.FolderBrowserDialog;',
      "$f.Description = '选择要阅读的 Markdown 目录';",
      '$f.ShowNewFolderButton = $true;',
      'if ($f.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output $f.SelectedPath }',
    ].join(' ');
    let out = '';
    let done = false;
    const child = spawn('powershell.exe', ['-NoProfile', '-Sta', '-Command', ps], {
      windowsHide: true,
    });
    child.stdout.on('data', (d) => (out += d.toString()));
    child.on('error', () => (done = true) || resolve(null));
    child.on('close', () => {
      if (done) return;
      done = true;
      const picked = out.trim();
      resolve(picked ? toReal(picked) : null);
    });
  });
}

// ── HTTP 辅助 ─────────────────────────────────────────────────────────────
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function send(res, status, body, headers = {}) {
  const h = {
    'Cache-Control': 'no-store',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  };
  res.writeHead(status, h);
  res.end(body);
}

function sendJson(res, obj, status = 200) {
  send(res, status, JSON.stringify(obj), { 'Content-Type': MIME['.json'] });
}

/** 跨站防护：只接受同源请求，拒绝其它网页对本服务的读取 */
function guard(req) {
  const origin = req.headers.origin;
  if (origin) {
    try {
      const u = new URL(origin);
      if (!['127.0.0.1', 'localhost'].includes(u.hostname)) return false;
    } catch {
      return false;
    }
  }
  const site = req.headers['sec-fetch-site'];
  if (site && !['same-origin', 'none'].includes(site)) return false;
  return true;
}

function authorized(req, url) {
  const t = req.headers['x-md-token'] || url.searchParams.get('t');
  if (!t) return false;
  const a = Buffer.from(String(t));
  const b = Buffer.from(TOKEN);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function readBody(req, limit = 1 * 1024 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw new Error('body too large');
    chunks.push(c);
  }
  return Buffer.concat(chunks).toString('utf8');
}

// ── 路由 ──────────────────────────────────────────────────────────────────
async function handleApi(req, res, url) {
  const p = url.pathname;

  // 目录树
  if (p === '/api/tree') {
    const list = [...roots].map((root) => {
      const items = [];
      collect(root, root, items);
      return { path: root, name: path.basename(root) || root, items };
    });
    return sendJson(res, { roots: list });
  }

  // 读文件
  if (p === '/api/file' && req.method === 'GET') {
    const fp = url.searchParams.get('path');
    if (!fp) return sendJson(res, { error: '缺少 path' }, 400);
    const real = toReal(fp);
    if (!withinRoots(real)) return sendJson(res, { error: '路径不在允许的目录内' }, 403);
    let st;
    try {
      st = fs.statSync(real);
    } catch {
      return sendJson(res, { error: '文件不存在' }, 404);
    }
    if (!st.isFile()) return sendJson(res, { error: '不是文件' }, 400);
    if (st.size > MAX_FILE_BYTES) return sendJson(res, { error: '文件过大（上限 8MB）' }, 413);
    const content = await fsp.readFile(real, 'utf8');
    pushRecent(real);
    // 是否可写（Windows 的只读属性会让 fs.access 抛错）
    let writable = true;
    try {
      fs.accessSync(real, fs.constants.W_OK);
    } catch {
      writable = false;
    }
    return sendJson(res, {
      path: real,
      name: path.basename(real),
      content,
      size: st.size,
      mtime: st.mtimeMs,
      writable,
    });
  }

  // 全文搜索
  if (p === '/api/search') {
    const q = (url.searchParams.get('q') || '').trim();
    if (!q) return sendJson(res, { query: '', results: [] });
    const needle = q.toLowerCase();
    const results = [];
    let scanned = 0;
    for (const root of roots) {
      const items = [];
      collect(root, root, items);
      for (const it of items) {
        if (it.type !== 'file') continue;
        if (scanned >= MAX_FILES_WITH_HITS * 4) break;
        scanned++;
        const hits = searchInFile(it.path, needle);
        if (!hits.length) continue;
        results.push({
          path: it.path,
          name: it.name,
          rel: it.rel,
          count: hits.length,
          hits: hits.slice(0, MAX_HITS_PER_FILE),
        });
        if (results.length >= MAX_FILES_WITH_HITS) break;
      }
    }
    results.sort((a, b) => b.count - a.count);
    return sendJson(res, { query: q, results, scanned });
  }

  // 打开新目录：原生对话框，或由调用方直接指定路径
  if (p === '/api/open-root' && req.method === 'POST') {
    let picked = null;
    let body = {};
    try {
      const raw = await readBody(req);
      if (raw) body = JSON.parse(raw);
    } catch {
      /* 没有 body 就走对话框 */
    }
    if (body && body.path) {
      picked = body.path;
    } else {
      picked = await (folderPicker || pickFolder)();
    }
    if (!picked) return sendJson(res, { ok: false, cancelled: true, roots: [...roots] });
    if (!fs.existsSync(picked)) return sendJson(res, { ok: false, error: '目录不存在', roots: [...roots] });
    const real = toReal(picked);
    roots.add(real);
    saveState();
    return sendJson(res, { ok: true, path: real, roots: [...roots] });
  }

  // 保存文件（编辑模式写回）
  if (p === '/api/file' && req.method === 'PUT') {
    const body = JSON.parse((await readBody(req, 32 * 1024 * 1024)) || '{}');
    const target = toReal(body.path || '');
    if (!target || !withinRoots(target)) {
      return sendJson(res, { error: '路径不在允许的目录内' }, 403);
    }
    if (!MD_RE.test(target)) {
      return sendJson(res, { error: '只允许编辑 Markdown 文件' }, 400);
    }
    try {
      fs.writeFileSync(target, String(body.content == null ? '' : body.content), 'utf8');
    } catch (e) {
      const code = e && e.code;
      if (code === 'EPERM' || code === 'EACCES') {
        return sendJson(res, {
          error: '该文件是只读的，无法保存。可用「另存为」写到新文件。',
          readOnly: true,
        }, 403);
      }
      return sendJson(res, { error: '写入失败：' + (e && e.message) }, 500);
    }
    const st = fs.statSync(target);
    return sendJson(res, { ok: true, path: target, size: st.size, mtime: st.mtimeMs });
  }

  // 新建 Markdown 文件
  if (p === '/api/new-file' && req.method === 'POST') {
    const body = JSON.parse((await readBody(req)) || '{}');
    let dir = body.dir ? toReal(body.dir) : [...roots][0];
    if (!dir || !withinRoots(dir)) {
      return sendJson(res, { error: '目标目录不在允许的范围内' }, 403);
    }
    let name = String(body.name || '').trim();
    if (!name) return sendJson(res, { error: '请填写文件名' }, 400);
    if (/[\/:*?"<>|]/.test(name)) {
      return sendJson(res, { error: '文件名不能包含 \ / : * ? " < > | 等字符' }, 400);
    }
    if (!/\.(md|markdown|mdx|mdown|mkd)$/i.test(name)) name += '.md';
    const target = path.join(dir, name);
    if (!withinRoots(target)) {
      return sendJson(res, { error: '目标文件不在允许的目录内' }, 403);
    }
    if (fs.existsSync(target)) {
      return sendJson(res, { error: '同名文件已存在：' + name }, 409);
    }
    const title = name.replace(/\.(md|markdown|mdx|mdown|mkd)$/i, '');
    const content = body.content != null ? String(body.content) : `# ${title}

`;
    try {
      fs.writeFileSync(target, content, 'utf8');
    } catch (e) {
      return sendJson(res, { error: '创建失败：' + (e && e.message) }, 500);
    }
    const st = fs.statSync(target);
    return sendJson(res, { ok: true, path: target, name: path.basename(target), size: st.size, mtime: st.mtimeMs });
  }

  // 删除文件
  if (p === '/api/file' && req.method === 'DELETE') {
    const body = JSON.parse((await readBody(req)) || '{}');
    const target = toReal(body.path || '');
    if (!target || !withinRoots(target)) {
      return sendJson(res, { error: '路径不在允许的目录内' }, 403);
    }
    if (!MD_RE.test(target)) {
      return sendJson(res, { error: '只能删除 Markdown 文件' }, 400);
    }
    try {
      fs.unlinkSync(target);
    } catch (e) {
      return sendJson(res, { error: '删除失败：' + (e && e.message) }, 500);
    }
    return sendJson(res, { ok: true, path: target });
  }

  // 移除根目录
  if (p === '/api/remove-root' && req.method === 'POST') {
    const target = url.searchParams.get('path');
    if (!target) return sendJson(res, { error: '缺少 path' }, 400);
    const real = toReal(target);
    if (!roots.has(real)) return sendJson(res, { ok: false, error: '该目录不在列表中', roots: [...roots] });
    roots.delete(real);
    saveState();
    return sendJson(res, { ok: true, roots: [...roots] });
  }

  // 书签：查询
  if (p === '/api/bookmarks' && req.method === 'GET') {
    const target = url.searchParams.get('path');
    const list = target
      ? bookmarks.filter((b) => b.path === toReal(target))
      : bookmarks.slice();
    list.sort((a, b) => b.createdAt - a.createdAt);
    return sendJson(res, { bookmarks: list });
  }

  // 书签：新增
  if (p === '/api/bookmarks' && req.method === 'POST') {
    const body = JSON.parse((await readBody(req)) || '{}');
    const target = toReal(body.path || '');
    if (!target || !withinRoots(target)) {
      return sendJson(res, { error: '路径不在允许的目录内' }, 403);
    }
    const bm = {
      id: crypto.randomUUID(),
      path: target,
      headingId: body.headingId || null,
      headingText: body.headingText ? String(body.headingText).slice(0, 120) : null,
      offset: Number(body.offset) || 0,
      scrollY: Number(body.scrollY) || 0,
      quote: body.quote ? String(body.quote).slice(0, 160) : '',
      createdAt: Date.now(),
    };
    bookmarks.push(bm);
    if (bookmarks.length > 500) bookmarks = bookmarks.slice(-500);
    saveState();
    return sendJson(res, { ok: true, bookmark: bm });
  }

  // 书签：删除
  if (p === '/api/bookmarks' && req.method === 'DELETE') {
    const id = url.searchParams.get('id');
    const before = bookmarks.length;
    bookmarks = bookmarks.filter((b) => b.id !== id);
    saveState();
    return sendJson(res, { ok: true, removed: before - bookmarks.length });
  }

  // 最近打开
  if (p === '/api/recent') {
    return sendJson(res, { recent: recent.filter((f) => fs.existsSync(f)) });
  }

  return sendJson(res, { error: '未知接口' }, 404);
}

function serveStatic(req, res, url) {
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/' || rel === '') rel = '/index.html';
  const file = path.join(PUBLIC_DIR, path.normalize(rel).replace(/^([/\\])+/, ''));
  if (!file.startsWith(PUBLIC_DIR)) return send(res, 403, 'forbidden');
  fs.readFile(file, (err, buf) => {
    if (err) return send(res, 404, 'not found', { 'Content-Type': 'text/plain; charset=utf-8' });
    const ext = path.extname(file).toLowerCase();
    const headers = { 'Content-Type': MIME[ext] || 'application/octet-stream' };
    // index.html 里要注入 token
    if (ext === '.html') {
      const html = buf.toString('utf8').replace(/__MD_TOKEN__/g, TOKEN);
      return send(res, 200, html, headers);
    }
    send(res, 200, buf, headers);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || '127.0.0.1'}`);
  try {
    if (!guard(req)) return send(res, 403, 'forbidden');
    if (url.pathname.startsWith('/api/')) {
      if (!authorized(req, url)) return sendJson(res, { error: '未授权' }, 401);
      return await handleApi(req, res, url);
    }
    serveStatic(req, res, url);
  } catch (e) {
    sendJson(res, { error: String((e && e.message) || e) }, 500);
  }
});

// ── 启动 ──────────────────────────────────────────────────────────────────
function firstExistingDir(candidates) {
  for (const c of candidates) {
    try {
      if (c && fs.existsSync(c) && fs.statSync(c).isDirectory()) return c;
    } catch {
      /* 忽略 */
    }
  }
  return null;
}

/**
 * 启动 HTTP 服务。返回 { server, port, url, token }。
 * Electron 主进程会复用这个函数（不开浏览器），命令行则自行开浏览器。
 */
function startServer(opts = {}) {
  const {
    port = Number(process.env.MD_READER_PORT || 4173),
    host = '127.0.0.1',
    openBrowser = false,
    argRoot = null,
    statePath = null,
    picker = null,
  } = opts;

  // Electron 可以注入自己的原生对话框
  if (picker) folderPicker = picker;

  // 打包成 exe 后，程序目录在 asar 里是只读的 —— 存档要写到用户数据目录
  if (statePath) stateFile = statePath;
  loadState();
  if (argRoot && fs.existsSync(argRoot)) roots.add(toReal(argRoot));

  // 默认根目录：上次打开过的 → 桌面 → 用户目录
  if (roots.size === 0) {
    const fallback = firstExistingDir([
      path.join(os.homedir(), 'Desktop'),
      path.join(os.homedir(), 'Documents'),
      os.homedir(),
    ]);
    if (fallback) roots.add(toReal(fallback));
  }

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      const addr = server.address();
      const url = `http://${host}:${addr.port}/`;
      if (openBrowser) {
        const opener = isWin ? 'cmd' : 'xdg-open';
        const args = isWin ? ['/c', 'start', '', url] : [url];
        spawn(opener, args, { detached: true, stdio: 'ignore' }).unref();
      }
      resolve({ server, port: addr.port, url, token: TOKEN, roots: [...roots] });
    });
  });
}

module.exports = { startServer, TOKEN };

// ── 命令行入口 ────────────────────────────────────────────────────────────
if (require.main === module) {
  startServer({
    port: Number(process.env.MD_READER_PORT || 4173),
    openBrowser: true,
    argRoot: process.argv[2] || null,
  })
    .then((info) => {
      console.log('');
      console.log('  md-reader 已启动');
      console.log('  ────────────────────────────────');
      console.log(`  打开地址   ${info.url}`);
      console.log(`  根目录     ${info.roots.join('  |  ') || '(未设置)'}`);
      console.log('  在页面左上角点「📂 更换目录」可添加更多目录');
      console.log('  关闭此窗口即停止服务');
      console.log('');
    })
    .catch((e) => {
      if (e && e.code === 'EADDRINUSE') {
        console.error(`端口已被占用，请用 MD_READER_PORT=其它端口 启动`);
      } else {
        console.error(e);
      }
      process.exit(1);
    });
}
