const path = require('path');
const {
  app,
  BrowserWindow,
  WebContentsView,
  ipcMain,
  Notification,
  Tray,
  Menu,
  shell,
  nativeImage
} = require('electron');
const { loadConfig, saveConfig } = require('./config');
const { translateText } = require('./translator');

const TOOLBAR_HEIGHT = 48;

let mainWindow = null;
let chatView = null;
let settingsWindow = null;
let tray = null;
let isQuitting = false;
let currentConfig = null;

if (process.platform === 'win32') {
  app.setAppUserModelId('com.chatwoot.translator.desktop');
}

function getIconPath() {
  const ico = path.join(__dirname, '../../assets/icon.ico');
  const png = path.join(__dirname, '../../assets/icon.png');
  return process.platform === 'win32' ? ico : png;
}

function updateChatViewBounds() {
  if (!mainWindow || !chatView) return;
  const { width, height } = mainWindow.getContentBounds();
  chatView.setBounds({
    x: 0,
    y: TOOLBAR_HEIGHT,
    width: Math.max(100, width),
    height: Math.max(100, height - TOOLBAR_HEIGHT)
  });
}

function createTray() {
  if (tray) return;
  const icon = nativeImage.createFromPath(getIconPath());
  tray = new Tray(icon.isEmpty() ? nativeImage.createEmpty() : icon);
  tray.setToolTip('Chatwoot Translator');

  const contextMenu = Menu.buildFromTemplate([
    {
      label: '显示主窗口',
      click: () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.focus();
        }
      }
    },
    {
      label: '打开设置',
      click: () => openSettingsWindow()
    },
    { type: 'separator' },
    {
      label: '退出',
      click: () => {
        isQuitting = true;
        app.quit();
      }
    }
  ]);

  tray.setContextMenu(contextMenu);
  tray.on('click', () => {
    if (!mainWindow) return;
    if (mainWindow.isVisible()) {
      mainWindow.focus();
    } else {
      mainWindow.show();
    }
  });
}

function createMainWindow() {
  currentConfig = loadConfig();

  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    title: 'Chatwoot Translator',
    icon: getIconPath(),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '../preload/shell-preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.loadFile(path.join(__dirname, '../renderer/shell.html'));

  chatView = new WebContentsView({
    webPreferences: {
      preload: path.join(__dirname, '../preload/chatwoot-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      partition: 'persist:chatwoot'
    }
  });

  mainWindow.contentView.addChildView(chatView);
  updateChatViewBounds();

  chatView.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const targetOrigin = new URL(url).origin;
      const cwOrigin = new URL(currentConfig.chatwootUrl).origin;
      if (targetOrigin === cwOrigin) {
        chatView.webContents.loadURL(url);
      } else {
        shell.openExternal(url);
      }
    } catch {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  chatView.webContents.on('page-title-updated', (_e, title) => {
    if (mainWindow) {
      mainWindow.setTitle(`${title} - Translator`);
    }
    if (tray) {
      tray.setToolTip(`${title} - Chatwoot Translator`);
    }
  });

  chatView.webContents.on('did-fail-load', (_e, errorCode, errorDesc, validatedURL) => {
    if (errorCode === -3) return;
    console.warn(`Failed to load ${validatedURL}: ${errorDesc} (${errorCode})`);
  });

  loadChatwootUrl(currentConfig.chatwootUrl);

  mainWindow.on('resize', updateChatViewBounds);
  mainWindow.on('maximize', updateChatViewBounds);
  mainWindow.on('unmaximize', updateChatViewBounds);

  mainWindow.on('close', (e) => {
    if (!isQuitting && currentConfig.minimizeToTray) {
      e.preventDefault();
      mainWindow.hide();
    }
  });

  createTray();
}

function loadChatwootUrl(url) {
  if (!chatView || !url) return;
  let normalized = url.trim();
  if (!/^https?:\/\//i.test(normalized)) {
    normalized = 'https://' + normalized;
  }
  chatView.webContents.loadURL(normalized).catch((err) => {
    console.error('Error loading URL:', err);
  });
}

function openSettingsWindow() {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.focus();
    return;
  }
  settingsWindow = new BrowserWindow({
    width: 560,
    height: 680,
    parent: mainWindow,
    modal: true,
    resizable: false,
    title: '设置 - Chatwoot Translator',
    icon: getIconPath(),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '../preload/shell-preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  settingsWindow.loadFile(path.join(__dirname, '../renderer/settings.html'));
  settingsWindow.on('closed', () => {
    settingsWindow = null;
  });
}

function broadcastConfig() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('config-updated', currentConfig);
  }
  if (chatView && !chatView.webContents.isDestroyed()) {
    chatView.webContents.send('config-updated', currentConfig);
  }
}

ipcMain.handle('get-config', () => {
  return currentConfig;
});

ipcMain.handle('save-config', (_e, partial) => {
  const prevUrl = currentConfig.chatwootUrl;
  currentConfig = saveConfig(partial);
  broadcastConfig();
  if (partial.chatwootUrl && partial.chatwootUrl !== prevUrl) {
    loadChatwootUrl(currentConfig.chatwootUrl);
  }
  return currentConfig;
});

ipcMain.handle('translate-text', async (_e, payload) => {
  try {
    return await translateText({
      text: payload.text,
      sourceLang: payload.sourceLang || 'auto',
      targetLang: payload.targetLang || currentConfig.agentLang,
      config: currentConfig
    });
  } catch (err) {
    console.error('Translation error:', err);
    return { error: err.message || 'Translation failed' };
  }
});

ipcMain.on('open-settings', () => {
  openSettingsWindow();
});

ipcMain.on('reload-chatwoot', () => {
  if (chatView) chatView.webContents.reload();
});

ipcMain.on('nav-back', () => {
  if (chatView && chatView.webContents.canGoBack()) {
    chatView.webContents.goBack();
  }
});

ipcMain.on('show-notification', async (_e, { title, body, shouldTranslate }) => {
  if (!currentConfig.enableNotifications) return;

  let finalBody = body || '';
  if (shouldTranslate && currentConfig.translateNotifications && finalBody) {
    try {
      const res = await translateText({
        text: finalBody,
        sourceLang: 'auto',
        targetLang: currentConfig.agentLang,
        config: currentConfig
      });
      if (res?.translatedText && res.translatedText !== finalBody) {
        finalBody = `${res.translatedText}\n(${finalBody})`;
      }
    } catch {
      // Fallback to raw body
    }
  }

  if (Notification.isSupported()) {
    const notif = new Notification({
      title: title || 'Chatwoot 新消息',
      body: finalBody,
      icon: getIconPath(),
      silent: !currentConfig.notificationSound
    });
    notif.on('click', () => {
      if (mainWindow) {
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.show();
        mainWindow.focus();
      }
    });
    notif.show();
  }

  if (mainWindow && !mainWindow.isFocused()) {
    mainWindow.flashFrame(true);
  }
});

app.whenReady().then(() => {
  createMainWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    } else if (mainWindow) {
      mainWindow.show();
    }
  });
});

app.on('before-quit', () => {
  isQuitting = true;
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
