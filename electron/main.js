'use strict';
/**
 * md-reader · Electron 主进程
 *
 * 在同一个进程里跑 HTTP 服务，再用 BrowserWindow 加载它，
 * 这样就是一个独立的桌面软件窗口，不需要浏览器、不占固定端口。
 */
const { app, BrowserWindow, Menu, shell, dialog } = require('electron');
const path = require('path');
const { startServer } = require('../server');

let mainWindow = null;
let httpServer = null;
let appUrl = '';

// 同一时间只允许一个实例
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 900,
    minHeight: 600,
    show: false,
    backgroundColor: '#eef1f5',
    title: 'Markdown 阅读器',
    icon: path.join(__dirname, '..', 'build', 'icon.ico'),
    autoHideMenuBar: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    if (process.env.MD_READER_DEVTOOLS) mainWindow.webContents.openDevTools({ mode: 'detach' });
  });

  // 调试用：MD_READER_CAPTURE=out.png 时把窗口画面存成图片
  if (process.env.MD_READER_CAPTURE) {
    mainWindow.webContents.once('did-finish-load', async () => {
      setTimeout(async () => {
        try {
          const img = await mainWindow.webContents.capturePage();
          require('fs').writeFileSync(process.env.MD_READER_CAPTURE, img.toPNG());
          console.log('已截图: ' + process.env.MD_READER_CAPTURE);
        } catch (e) {
          console.error('截图失败: ' + e);
        }
      }, 2500);
    });
  }

  mainWindow.loadURL(appUrl);

  // 外部链接交给系统浏览器
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function buildMenu() {
  const template = [
    {
      label: '文件',
      submenu: [
        {
          label: '选择目录…',
          accelerator: 'CmdOrCtrl+O',
          click: () => mainWindow && mainWindow.webContents.executeJavaScript(
            "document.getElementById('btnOpenRoot').click()"
          ),
        },
        {
          label: '打印 / 导出 PDF',
          accelerator: 'CmdOrCtrl+P',
          click: () => mainWindow && mainWindow.webContents.executeJavaScript(
            "document.getElementById('btnPrint').click()"
          ),
        },
        { type: 'separator' },
        { label: '退出', accelerator: 'CmdOrCtrl+Q', click: () => app.quit() },
      ],
    },
    {
      label: '视图',
      submenu: [
        {
          label: '文件树',
          accelerator: 'CmdOrCtrl+B',
          click: () => mainWindow && mainWindow.webContents.executeJavaScript(
            "document.getElementById('btnTree').click()"
          ),
        },
        {
          label: '大纲',
          accelerator: 'CmdOrCtrl+G',
          click: () => mainWindow && mainWindow.webContents.executeJavaScript(
            "document.getElementById('btnOutline').click()"
          ),
        },
        {
          label: 'Markdown 源码',
          accelerator: 'CmdOrCtrl+E',
          click: () => mainWindow && mainWindow.webContents.executeJavaScript(
            "document.getElementById('btnSource').click()"
          ),
        },
        { type: 'separator' },
        {
          label: '深浅色',
          accelerator: 'CmdOrCtrl+D',
          click: () => mainWindow && mainWindow.webContents.executeJavaScript(
            "document.getElementById('btnTheme').click()"
          ),
        },
        {
          label: '搜索',
          accelerator: 'CmdOrCtrl+F',
          click: () => mainWindow && mainWindow.webContents.executeJavaScript(
            "document.getElementById('q').focus();document.getElementById('q').select();"
          ),
        },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
        { role: 'toggleDevTools' },
      ],
    },
    {
      label: '帮助',
      submenu: [
        {
          label: '关于 md-reader',
          click: () => {
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: '关于',
              message: 'Markdown 阅读器',
              detail:
                '本地 Markdown 阅读器 v1.0\n\n' +
                '· 左侧目录树 / 跨文件全文搜索 / 右侧大纲\n' +
                '· 全部数据留在本机，不上传任何内容\n' +
                '· 关闭窗口即退出',
            });
          },
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

app.whenReady().then(async () => {
  try {
    // 端口 0 = 由系统分配空闲端口，避免和其它程序冲突
    // 用 Electron 自己的原生目录选择框（作为子进程的 PowerShell 对话框会跑到窗口后面）
    let lastRoot = '';
    const picker = async () => {
      const r = await dialog.showOpenDialog(mainWindow, {
        title: '选择要阅读的 Markdown 目录',
        buttonLabel: '选择此目录',
        defaultPath: lastRoot || app.getPath('desktop'),
        properties: ['openDirectory', 'createDirectory'],
      });
      if (r.canceled || !r.filePaths.length) return null;
      lastRoot = r.filePaths[0];
      return lastRoot;
    };
    const info = await startServer({
      port: 0,
      openBrowser: false,
      picker,
      // asar 是只读的，存档放到 %APPDATA%\MarkdownReader 下
      statePath: path.join(app.getPath('userData'), 'state.json'),
    });
    httpServer = info.server;
    appUrl = info.url;
  } catch (e) {
    dialog.showErrorBox('启动失败', '无法启动本地服务：\n' + (e && e.message ? e.message : String(e)));
    app.quit();
    return;
  }
  buildMenu();
  createWindow();
  console.log('md-reader (Electron) 已启动: ' + appUrl);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (httpServer) {
    try {
      httpServer.close();
    } catch {
      /* ignore */
    }
  }
  app.quit();
});

// 打包成 exe 后双击时不做任何额外处理，正常走上面的流程
