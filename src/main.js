const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs');

app.setPath('userData', path.join(app.getPath('appData'), 'Markdowner'));

const RECENT_FILES_PATH = path.join(app.getPath('userData'), 'recent-files.json');
const BOOKMARKS_PATH = path.join(app.getPath('userData'), 'bookmarks.json');
const MAX_RECENT_FILES = 10;

let mainWindow = null;
let fileWatcher = null;

function loadRecentFiles() {
  try {
    if (fs.existsSync(RECENT_FILES_PATH)) {
      const data = JSON.parse(fs.readFileSync(RECENT_FILES_PATH, 'utf-8'));
      return Array.isArray(data) ? data : [];
    }
  } catch {
    // ignore corrupt file
  }
  return [];
}

function saveRecentFiles(files) {
  fs.mkdirSync(path.dirname(RECENT_FILES_PATH), { recursive: true });
  fs.writeFileSync(RECENT_FILES_PATH, JSON.stringify(files, null, 2), 'utf-8');
}

function addRecentFile(filePath) {
  if (!filePath) return;

  const fileName = path.basename(filePath);
  const files = loadRecentFiles().filter((item) => item.filePath !== filePath);
  files.unshift({
    filePath,
    fileName,
    openedAt: new Date().toISOString(),
  });
  saveRecentFiles(files.slice(0, MAX_RECENT_FILES));
}

function getRecentFiles() {
  return loadRecentFiles()
    .filter((item) => fs.existsSync(item.filePath))
    .slice(0, MAX_RECENT_FILES);
}

function removeRecentFile(filePath) {
  if (!filePath) return getRecentFiles();

  const files = loadRecentFiles().filter((item) => item.filePath !== filePath);
  saveRecentFiles(files);
  return getRecentFiles();
}

function loadAllBookmarks() {
  try {
    if (fs.existsSync(BOOKMARKS_PATH)) {
      const data = JSON.parse(fs.readFileSync(BOOKMARKS_PATH, 'utf-8'));
      return data && typeof data === 'object' ? data : {};
    }
  } catch {
    // ignore corrupt file
  }
  return {};
}

function saveAllBookmarks(data) {
  fs.mkdirSync(path.dirname(BOOKMARKS_PATH), { recursive: true });
  fs.writeFileSync(BOOKMARKS_PATH, JSON.stringify(data, null, 2), 'utf-8');
}

function getBookmarksForFile(filePath) {
  if (!filePath) return [];
  const all = loadAllBookmarks();
  const bookmarks = all[filePath];
  return Array.isArray(bookmarks) ? bookmarks : [];
}

function addBookmarkForFile(filePath, bookmark) {
  if (!filePath || !bookmark) return [];

  const all = loadAllBookmarks();
  const bookmarks = getBookmarksForFile(filePath);
  bookmarks.push(bookmark);
  bookmarks.sort((a, b) => a.line - b.line);
  all[filePath] = bookmarks;
  saveAllBookmarks(all);
  return bookmarks;
}

function removeBookmarkForFile(filePath, bookmarkId) {
  if (!filePath || !bookmarkId) return getBookmarksForFile(filePath);

  const all = loadAllBookmarks();
  const bookmarks = getBookmarksForFile(filePath).filter((item) => item.id !== bookmarkId);
  all[filePath] = bookmarks;
  saveAllBookmarks(all);
  return bookmarks;
}

function createWindow() {
  const iconPath = path.join(__dirname, 'assets', 'icon.ico');

  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 800,
    minHeight: 500,
    title: 'Markdowner',
    icon: iconPath,
    backgroundColor: '#1e1e2e',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
    show: false,
  });

  mainWindow.loadFile(path.join(__dirname, 'index.html'));

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function buildMenu() {
  const template = [
    {
      label: 'Dosya',
      submenu: [
        {
          label: 'Aç...',
          accelerator: 'CmdOrCtrl+O',
          click: () => openFileDialog(),
        },
        {
          label: 'Son Açılanlar',
          submenu: buildRecentMenuItems(),
        },
        {
          label: 'Kapat',
          accelerator: 'CmdOrCtrl+W',
          click: () => mainWindow?.webContents.send('close-file'),
        },
        { type: 'separator' },
        {
          label: 'Çıkış',
          accelerator: 'Alt+F4',
          click: () => app.quit(),
        },
      ],
    },
    {
      label: 'Görünüm',
      submenu: [
        {
          label: 'Yenile',
          accelerator: 'CmdOrCtrl+R',
          click: () => mainWindow?.webContents.send('refresh-preview'),
        },
        {
          label: 'Düzenleyiciyi Göster/Gizle',
          accelerator: 'CmdOrCtrl+E',
          click: () => mainWindow?.webContents.send('toggle-editor'),
        },
        {
          label: 'Ayraç Ekle',
          accelerator: 'CmdOrCtrl+B',
          click: () => mainWindow?.webContents.send('add-bookmark'),
        },
        {
          label: 'Ayraçları Göster/Gizle',
          accelerator: 'CmdOrCtrl+Shift+B',
          click: () => mainWindow?.webContents.send('toggle-bookmarks'),
        },
        {
          label: 'Ara',
          accelerator: 'CmdOrCtrl+F',
          click: () => mainWindow?.webContents.send('toggle-search'),
        },
        { type: 'separator' },
        {
          label: 'Koyu Tema',
          type: 'radio',
          checked: true,
          click: () => mainWindow?.webContents.send('set-theme', 'dark'),
        },
        {
          label: 'Açık Tema',
          type: 'radio',
          click: () => mainWindow?.webContents.send('set-theme', 'light'),
        },
        {
          label: 'Ayarlar',
          accelerator: 'CmdOrCtrl+,',
          click: () => mainWindow?.webContents.send('toggle-settings'),
        },
        { type: 'separator' },
        {
          label: 'Yakınlaştır',
          accelerator: 'CmdOrCtrl+=',
          click: () => mainWindow?.webContents.send('zoom-in'),
        },
        {
          label: 'Uzaklaştır',
          accelerator: 'CmdOrCtrl+-',
          click: () => mainWindow?.webContents.send('zoom-out'),
        },
        {
          label: 'Varsayılan Yakınlaştırma',
          accelerator: 'CmdOrCtrl+0',
          click: () => mainWindow?.webContents.send('zoom-reset'),
        },
      ],
    },
    {
      label: 'Yardım',
      submenu: [
        {
          label: 'Markdown Kılavuzu',
          click: () => shell.openExternal('https://www.markdownguide.org/basic-syntax/'),
        },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function buildRecentMenuItems() {
  const recentFiles = getRecentFiles();
  if (recentFiles.length === 0) {
    return [{ label: 'Geçmiş yok', enabled: false }];
  }

  return recentFiles.map((item) => ({
    label: item.fileName,
    sublabel: item.filePath,
    click: () => openFileAtPath(item.filePath),
  }));
}

function openFileAtPath(filePath) {
  if (!mainWindow || !filePath) return false;

  try {
    const content = fs.readFileSync(filePath, 'utf-8');
    addRecentFile(filePath);
    mainWindow.webContents.send('file-opened', {
      content,
      filePath,
      fileName: path.basename(filePath),
    });
    buildMenu();
    return true;
  } catch (err) {
    dialog.showErrorBox('Hata', `Dosya okunamadı: ${err.message}`);
    return false;
  }
}

async function openFileDialog() {
  if (!mainWindow) return;

  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Markdown Dosyası Aç',
    filters: [
      { name: 'Markdown', extensions: ['md', 'markdown', 'mdown', 'mkd'] },
      { name: 'Tüm Dosyalar', extensions: ['*'] },
    ],
    properties: ['openFile'],
  });

  if (result.canceled || result.filePaths.length === 0) return;

  openFileAtPath(result.filePaths[0]);
}

ipcMain.handle('open-file-dialog', openFileDialog);

ipcMain.handle('get-recent-files', async () => getRecentFiles());

ipcMain.handle('open-recent-file', async (_event, filePath) => {
  const success = openFileAtPath(filePath);
  return { success };
});

ipcMain.handle('remove-recent-file', async (_event, filePath) => {
  const recentFiles = removeRecentFile(filePath);
  buildMenu();
  return { success: true, recentFiles };
});

ipcMain.handle('read-file', async (_event, filePath) => {
  try {
    const content = fs.readFileSync(filePath, 'utf-8');
    addRecentFile(filePath);
    return {
      success: true,
      content,
      filePath,
      fileName: path.basename(filePath),
    };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('watch-file', async (_event, filePath) => {
  if (fileWatcher) {
    fileWatcher.close();
    fileWatcher = null;
  }

  if (!filePath) return { success: false };

  try {
    fileWatcher = fs.watch(filePath, (eventType) => {
      if (eventType !== 'change' || !mainWindow) return;
      try {
        const content = fs.readFileSync(filePath, 'utf-8');
        mainWindow.webContents.send('file-changed', {
          content,
          filePath,
          fileName: path.basename(filePath),
        });
      } catch {
        // ignore transient read errors during save
      }
    });
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('unwatch-file', async () => {
  if (fileWatcher) {
    fileWatcher.close();
    fileWatcher = null;
  }
  return { success: true };
});

ipcMain.handle('get-bookmarks', async (_event, filePath) => getBookmarksForFile(filePath));

ipcMain.handle('add-bookmark', async (_event, filePath, bookmark) => {
  if (!filePath || !bookmark?.id) {
    return { success: false, bookmarks: [] };
  }
  const bookmarks = addBookmarkForFile(filePath, bookmark);
  return { success: true, bookmarks };
});

ipcMain.handle('remove-bookmark', async (_event, filePath, bookmarkId) => {
  const bookmarks = removeBookmarkForFile(filePath, bookmarkId);
  return { success: true, bookmarks };
});

app.whenReady().then(() => {
  createWindow();
  buildMenu();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
