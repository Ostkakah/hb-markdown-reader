<div align="center">

<img src="build/icon.png" width="96" height="96" alt="md-reader 图标">

# hb-markdown-reader

**本地 Markdown 阅读器 —— 目录树 · 跨文件全文搜索 · 分栏编辑 · 书签**

纯本地运行，**数据不出本机**；除 Electron 运行时外**零第三方依赖**。

![主界面](docs/screenshot.png)

</div>

---

## ⬇ 直接下载（Windows）

**下载后双击即用，无需安装 Node 或任何运行时。**

| 版本 | 下载 | 大小 | 说明 |
|---|---|---|---|
| **便携版**（推荐） | **[⬇ 下载 md-reader-1.0.0-portable.exe](https://github.com/Ostkakah/hb-markdown-reader/releases/download/v1.0.0/md-reader-1.0.0-portable.exe)** | 105 MB | **单个 exe 文件**，双击即用。首次运行把自己解压到 `%TEMP%`，用完自动清理；可随意拷贝、改名、放 U 盘 |
| **安装版** | **[⬇ 下载 md-reader-1.0.0-setup.exe](https://github.com/Ostkakah/hb-markdown-reader/releases/download/v1.0.0/md-reader-1.0.0-setup.exe)** | 116 MB | 带安装向导，可选安装目录，自动创建开始菜单和桌面快捷方式，附卸载程序 |

> **SmartScreen 提示？** 因为没有做数字签名，Windows 可能弹「Windows 已保护你的电脑」。
> 点 **「更多信息」→「仍要运行」** 即可，这是未签名程序的通用提示，不是文件有问题。
>
> **想改中文名？** GitHub 附件名不支持中文，下载后直接把文件重命名为 `Markdown阅读器.exe` 就行。

📦 [查看全部版本 Releases →](https://github.com/Ostkakah/hb-markdown-reader/releases)

---

## 特点

| | |
|---|---|
| **目录树** | 递归扫描目录下的 `.md / .markdown / .mdx`，多目录切换、文件夹折叠、按文件名过滤 |
| **全文搜索** | 跨目录搜索所有文档正文，给出「文件 + 行号 + 命中片段」，点击直达并高亮 |
| **分栏编辑** | **左边写源码，右边实时预览**，输入 180ms 后刷新，边写边看效果 |
| **新建文件** | 侧栏「＋ 新建」或 `Ctrl+N`，自动补 `.md` 并进入编辑模式 |
| **书签** | 标记当前阅读位置，**列表显示打标记的时间**，一键跳回原位并高亮；支持「继续上次阅读」 |
| **大纲** | 右侧自动提取 h2/h3/h4，随滚动高亮当前章节；左边缘小把手可收起草纲 |
| **代码高亮** | Java / SQL / JSON / XML / Shell 等语法着色，一键复制，带语言标签 |
| **表格** | 斑马纹 + 悬停高亮 + 横向滚动，长标识符在自然边界换行 |
| **深浅色** | 跟随系统，可手动切换，选择会被记住 |
| **打印 / 导出 PDF** | `Ctrl+P`，专用打印样式（自动隐藏界面元素、表格跨页重复表头） |
| **其它** | 拖入 `.md` 直接打开 · `?file=` 深链 · 单实例运行 |

---

## 下载与分发

Releases 里提供两种形态，**都不需要装 Node、不需要装任何运行时**：

| 产物 | 大小 | 说明 |
|---|---|---|
| **`md-reader-1.0.0-portable.exe`** | 105 MB | **单文件便携版**：双击即用。首次运行会把自己解压到 `%TEMP%`，用完自动清理；整个文件可随意拷贝/改名 |
| **`md-reader-1.0.0-setup.exe`** | 116 MB | **安装版**：可选择安装目录，自动创建开始菜单和桌面快捷方式，并带卸载程序 |

> 两个版本功能完全一致。便携版适合「存 U 盘里到处跑」，安装版适合日常固定使用。

### 快速开始（下载后）

### 方式一：双击安装版 / 便携版

装完（或直接双击便携版）就会打开独立窗口，**不是浏览器标签页**，有自己的标题栏和菜单。

### 方式二：从源码运行

需要 **Node.js 18+**。

```bash
git clone https://github.com/Ostkakah/hb-markdown-reader.git
cd hb-markdown-reader

# 浏览器模式
npm start
# → 自动打开 http://127.0.0.1:4173/

# 桌面模式（Electron 窗口）
npm install
npm run dev
```

首次运行会把根目录默认设为「桌面」，可在界面左上角「📂 目录」里增删其它目录。

---

## 快捷键

| 按键 | 作用 |
|---|---|
| `Ctrl + N` | 新建 Markdown 文件 |
| `Ctrl + E` | 分栏编辑（左源码 / 右预览） |
| `Ctrl + S` | 保存当前文件 |
| `Ctrl + Shift + B` | 书签面板 |
| `Ctrl + F` | 跨文件全文搜索 |
| `Ctrl + B` | 显示 / 隐藏文件树 |
| `Ctrl + G` | 显示 / 隐藏大纲 |
| `Ctrl + D` | 深浅色切换 |
| `Ctrl + P` | 打印 / 导出 PDF |

---

## 使用说明

### 目录管理

左上角「📂 目录」→ 弹出系统原生文件夹选择框 → 该目录会加入侧栏。
下拉框可在多个目录之间切换，末尾有「— 移除当前目录 —」。

### 搜索

顶栏搜索框输入关键词，浮层按文件分组列出命中行；点击任一条目即打开对应文件并高亮该处。
搜索覆盖所有已添加目录，跳过 `.git`、`node_modules` 等目录。

### 编辑与新建

「＋ 新建」输入文件名即可创建，默认标题已预填。
进入「编辑」模式后左侧是源码输入框、右侧是实时预览，改一个字立刻能看到效果。

- `Ctrl+S` 保存；有改动时显示「● 未保存」，切文件前会自动保存，关窗口会提示
- **只读文件**（Windows 只读属性）会显示「只读」徽标并禁用保存，此时用「另存为」写一份新的

### 书签

顶栏 🔖 打开书签面板：

- 每条书签显示**相对时间**（刚刚 / 12 分钟前 / 3 小时前），超过一天显示具体日期，鼠标悬停有完整时间戳
- 每条还带一段**位置上下文**（所在标题 + 该处内容摘录），一眼知道标在哪
- 点条目跳回原位并高亮闪一下；面板顶部「▶ 继续上次阅读」= 回到最近一次标记处

书签不是只存滚动条位置，而是存「**最近的标题 id + 相对该标题的偏移**」+ 上下文摘录——
这样即使你编辑了文档、前面插了内容，仍能跳到大致正确的段落。

---

## 界面说明

分栏编辑模式 —— 左边写，右边实时预览：

![分栏编辑](docs/split-editor.png)

---

## 架构

```
hb-markdown-reader/
├─ server.js              零依赖 HTTP 服务
│                          · /api/tree        目录树
│                          · /api/file        读 / 写 / 删 Markdown
│                          · /api/new-file    新建
│                          · /api/search      全文搜索
│                          · /api/bookmarks   书签增删查
│                          · /api/open-root   选择目录
├─ electron/main.js       Electron 主进程：在同一进程内跑 HTTP 服务并加载到窗口
├─ public/
│  ├─ index.html          页面结构
│  ├─ app.js              前端逻辑（渲染 / 目录树 / 搜索 / 编辑 / 书签）
│  ├─ style.css           样式
│  └─ vendor/             marked.js + highlight.js（已本地化，离线可用）
├─ build/
│  ├─ make_icon.py        生成应用图标
│  └─ after-pack.js       打包后用本地 rcedit 打图标（免下载 winCodeSign）
├─ start.bat / start.sh   启动器
└─ package.json
```

**技术选型**：前端零构建、零运行时依赖（marked + highlight 直接 vendor 在仓库里），
后端只用 Node 内置模块。整个应用的源码不到 500 KB。

---

## 安全设计

这个工具会读取你本机的文件，所以做了几层隔离：

1. **只监听 `127.0.0.1`** —— 局域网内其它机器访问不到
2. **启动时生成一次性随机 token** —— 所有 `/api/*` 请求都必须携带，缺失返回 401
3. **跨站请求拦截** —— 校验 `Origin` 与 `Sec-Fetch-Site`，其它网页无法读取接口数据（403）
4. **目录白名单** —— 只能读「用户显式打开过的根目录」下的文件，路径穿越（如 `C:/Windows/win.ini`）一律拒绝
5. 响应带 `Cross-Origin-Resource-Policy: same-origin`，防止被别的站点当作子资源加载
6. **所有数据留在本机**：阅读记录、书签都写在本地状态文件里，不上传任何地方

---

## 开发与打包

```bash
npm install                # 安装 electron / electron-builder（仅开发需要）

npm run dev                # 以桌面窗口跑
npm run icon               # 重新生成 build/icon.ico
npm run dist:dir           # 打包目录版 → dist/           （最快，能离线打包）
npm run dist               # 打包单文件 + 安装版 → dist/*.exe
```

### 离线打包（网络受限时）

`electron-builder` 默认要从 GitHub 拉 NSIS / 7zip / winCodeSign。连不上时：

```bash
export ELECTRON_BUILDER_BINARIES_MIRROR=https://registry.npmmirror.com/-/binary/electron-builder-binaries/
export ELECTRON_MIRROR=https://registry.npmmirror.com/-/binary/electron/
```

electron 本体直接用本地已装好的（`package.json` 里已配 `"electronDist": "node_modules/electron/dist"`）；
图标也不需要额外下载 —— `build/after-pack.js` 会用 `node_modules/electron-winstaller` 自带的
`rcedit.exe` 在打包完成后给 exe 打上图标。

---

## 常见问题

**端口被占用**

```bash
MD_READER_PORT=4174 npm start
```

**想同时打开多个目录**
点「📂 目录」多次即可，侧栏会并列显示，下拉框切换。

**搜索不到内容**
搜索只覆盖**已加入根目录**的文件；`.git`、`node_modules` 等目录会被跳过。

**界面太窄**
`Ctrl+B` 收起文件树，`Ctrl+G` 收起大纲。

**书签存在哪**
`%APPDATA%\md-reader\state.json`（源码运行时则是项目下的 `.state.json`），
和阅读记录、目录列表放在一起。删掉该文件即可重置。

---

## 致谢

- [marked](https://github.com/markedjs/marked) v15 —— Markdown 解析（MIT）
- [highlight.js](https://github.com/highlightjs/highlight.js) v11 —— 代码高亮（BSD-3-Clause）

## License

MIT
