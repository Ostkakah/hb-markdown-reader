# md-reader · 本地 Markdown 阅读器

一个**零第三方依赖**的本地 Markdown 阅读器：左侧目录树、中间正文、右侧大纲，支持**跨文件全文搜索**。
所有解析库已本地化，**完全离线可用**，不会把文件内容发到任何地方。

---

## 直接用 exe（推荐）

桌面上有两种形态，功能完全一样，任选其一：

**① 单文件版 `Markdown阅读器.exe`**（约 110 MB，便携）

- **双击即用**，不需要装 Node.js，不需要装任何东西
- 独立窗口，**不是浏览器标签页**，有自己的标题栏和菜单（文件 / 视图 / 帮助）
- 内部 HTTP 服务走**随机空闲端口**，不会和别的程序抢 4173
- 首次运行会把自身解压到 `%TEMP%`（约 2~3 秒），之后启动很快
- 存档写在 `%APPDATA%\md-reader\state.json`（根目录 + 最近打开）
- 关闭窗口即完全退出，不留后台进程

**② 目录版 `Markdown阅读器\`**（约 360 MB，含 `MarkdownReader.exe`）

- 整个文件夹一起拷走即可，不用安装
- 启动更快（单文件版每次要先解压到 `%TEMP%`）

> 想换位置或重命名，单文件版直接复制即可，它是自包含的。

---

## 源码运行（开发者）

### Windows
双击 **`start.bat`** —— 会自动打开浏览器访问 `http://127.0.0.1:4173/`。
（关闭窗口即停止服务）

### macOS / Linux
```bash
./start.sh
```

### 指定目录启动
```bash
node server.js "D:\我的文档"
```
不传参数时默认以「桌面」为根目录。

> 需要 **Node.js 18+**（只用到内置模块，没有任何 npm 依赖）。

### 离线打包（网络受限时）

`electron-builder` 默认要从 GitHub 拉 NSIS / 7zip / winCodeSign 等工具链。连不上时：

```bash
# 1) 用国内镜像
export ELECTRON_BUILDER_BINARIES_MIRROR=https://registry.npmmirror.com/-/binary/electron-builder-binaries/
export ELECTRON_MIRROR=https://registry.npmmirror.com/-/binary/electron/

# 2) electron 本体直接用本地已装好的
#    （package.json 里已配 "electronDist": "node_modules/electron/dist"）
```

图标不需要额外下载：`build/after-pack.js` 会用 `node_modules/electron-winstaller` 自带的
`rcedit.exe` 在打包完成后给 exe 打图标。

### Electron 桌面模式（开发）
```bash
npm install          # 装 electron + electron-builder
npm run dev          # 以桌面窗口跑
npm run dist         # 重新打包出 dist/md-reader-1.0.0-portable.exe
```



---

## 功能

| | |
|---|---|
| **目录树** | 递归扫描根目录下的 `.md / .markdown / .mdx / .mdown / .mkd`，支持多目录、文件夹折叠、按文件名过滤 |
| **全文搜索** | 跨目录搜索所有文档正文，列出「文件 + 行号 + 命中片段」，点击直达并高亮 |
| **大纲** | 右侧自动提取 h2/h3/h4，随滚动高亮当前章节并自动滚动定位。面板左边缘有个**小把手**，点一下收起草纲（把手会停在窗口右边缘，再点展开）；顶栏 📑 或 `Ctrl+G` 同效 |
| **新建文件** | 侧栏「＋ 新建」或 `Ctrl+N`，在当前目录下创建新的 .md |
| **分栏编辑** | 顶栏「编辑」或 `Ctrl+E`：**左边写源码，右边实时预览**，边写边看效果 |
| **保存** | `Ctrl+S` 或编辑区「保存」按钮；有改动时显示「● 未保存」 |
| **另存为** | 只读文件（Windows 只读属性）无法直接保存时，用「另存为」写到新文件 |
| **书签** | 顶栏 🔖 或 `Ctrl+Shift+B`：把当前阅读位置记成书签，**列表里显示打标记的时间**（刚刚 / N 分钟前 / 具体日期），点一下跳回原位并高亮；「▶ 继续上次阅读」一键回到最近一次标记的位置 |
| **代码高亮** | Java / SQL / JSON / XML / Shell / YAML 等，语法着色 + 一键复制 + 语言标签 |
| **表格** | 斑马纹 + 悬停高亮 + 横向滚动，长标识符在自然边界换行 |
| **深浅色** | 跟随系统，可手动切换，选择会被记住 |
| **源码视图** | 一键切到原始 Markdown，看渲染结果和原文的对照 |
| **打印 / 导出 PDF** | `Ctrl+P` 或工具栏按钮，专用打印样式（自动隐藏界面元素、表格跨页重复表头） |
| **拖拽打开** | 把 `.md` 文件直接拖进窗口即可阅读，无需先加进目录 |
| **快捷键** | `Ctrl+N` 新建 · `Ctrl+E` 分栏编辑 · `Ctrl+S` 保存 · `Ctrl+F` 搜索 · `Ctrl+B` 文件树 · `Ctrl+G` 大纲 · `Ctrl+D` 深浅色 |

---

## 编辑与新建

- **新建**：侧栏「＋ 新建」→ 输入文件名（自动补 `.md`）→ 自动创建并切到编辑模式
- **分栏编辑**：顶栏「编辑」→ 左边是源码输入框，右边是实时预览（输入 180ms 后刷新）
- **保存**：`Ctrl+S`；切文件前会自动保存未存内容，关窗口前会提示
- **只读文件**：Windows 带只读属性的文件（如某些归档文档）会显示「只读」徽标并禁用保存，
  此时用「另存为」写一份新的

## 书签

- **打标记**：顶栏 🔖 打开面板 → 「＋ 标记当前位置」，或在面板外点 🔖 再点标记
- **看时间**：每条书签显示相对时间（刚刚 / 12 分钟前 / 3 小时前），超过一天显示具体日期时间，鼠标悬停有完整时间戳
- **跳回**：点书签条目 → 跳到原位并高亮闪一下；定位用「最近的标题 + 相对偏移」，所以**文档改了标题后依然能跳到大致位置**
- **继续上次阅读**：面板顶部「▶ 继续上次阅读」= 回到最近一次标记的地方
- 书签按文件保存，存放在 `%APPDATA%\md-reader\state.json`（命令行模式则是 `md-reader\.state.json`）

## 目录管理

- **启动时**用命令行参数指定：`node server.js "D:\我的文档"`
- **运行中**点左上角 **📂 更换目录** → 弹出 Windows 原生文件夹选择框 → 该目录会被加入侧栏（可添加多个）
- 目录与最近打开记录保存在同目录的 `.state.json`（可删除以重置）

---

## 安全设计

这个工具会读取你本机的文件，所以做了几层隔离：

1. **只监听 `127.0.0.1`**，局域网内其它机器访问不到
2. **启动时生成一次性随机 token**，所有 `/api/*` 请求都必须带（缺失 → 401）
3. **跨站请求拦截**：校验 `Origin` 与 `Sec-Fetch-Site`，其它网页无法读取接口数据（403）
4. **目录白名单**：只能读「用户显式打开过的根目录」下的文件，路径穿越（如 `C:/Windows/win.ini`）一律拒绝（403）
5. 响应带 `Cross-Origin-Resource-Policy: same-origin`，防止被别的站点当作子资源加载

---

## 目录结构

```
md-reader/
├─ start.bat / start.sh    启动器
├─ server.js               零依赖 HTTP 服务（文件树 / 读文件 / 全文搜索 / 目录选择）
├─ package.json
└─ public/
   ├─ index.html
   ├─ app.js               前端逻辑
   ├─ style.css
   └─ vendor/              marked.js + highlight.js（已本地化，离线可用）
```

---

## 常见问题

**端口被占用**
```bat
set MD_READER_PORT=4174 && start.bat
```

**想同时打开多个目录**
点「📂 更换目录」多次即可，侧栏会并列显示。

**搜索不到内容**
搜索只覆盖**已加入根目录**的文件；`.git`、`node_modules` 等目录会被跳过。

**界面太窄**
`Ctrl+B` 收起文件树，`Ctrl+G` 收起大纲。

---

## 使用的开源库

- [marked](https://github.com/markedjs/marked) v15 — Markdown 解析（MIT）
- [highlight.js](https://github.com/highlightjs/highlight.js) v11 — 代码高亮（BSD-3-Clause）
