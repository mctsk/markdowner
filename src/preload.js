const { contextBridge, ipcRenderer } = require('electron');
const { parseMarkdown, invalidateParserCache } = require('./markdown-parser');

const DEFAULT_SETTINGS = {
  compiler: 'markdown-it',
  compilerOptions: {
    attrs: true,
    breaks: true,
    cjk: true,
    deflist: true,
    footnote: true,
    html: true,
    ins: true,
    linkify: true,
    mark: true,
    sub: true,
    sup: true,
    tasklists: true,
    typographer: true,
    xhtmlOut: true,
  },
  content: {
    autoreload: true,
    emoji: true,
    mathjax: true,
    mermaid: true,
    syntax: true,
    toc: true,
  },
};

contextBridge.exposeInMainWorld('electronAPI', {
  parseMarkdown: (content, settings, filePath) => parseMarkdown(content, settings || DEFAULT_SETTINGS, filePath),
  invalidateParserCache: () => invalidateParserCache(),
  getDefaultSettings: () => JSON.parse(JSON.stringify(DEFAULT_SETTINGS)),
  openFileDialog: () => ipcRenderer.invoke('open-file-dialog'),
  getRecentFiles: () => ipcRenderer.invoke('get-recent-files'),
  openRecentFile: (filePath) => ipcRenderer.invoke('open-recent-file', filePath),
  removeRecentFile: (filePath) => ipcRenderer.invoke('remove-recent-file', filePath),
  readFile: (filePath) => ipcRenderer.invoke('read-file', filePath),
  watchFile: (filePath) => ipcRenderer.invoke('watch-file', filePath),
  unwatchFile: () => ipcRenderer.invoke('unwatch-file'),
  getBookmarks: (filePath) => ipcRenderer.invoke('get-bookmarks', filePath),
  addBookmark: (filePath, bookmark) => ipcRenderer.invoke('add-bookmark', filePath, bookmark),
  removeBookmark: (filePath, bookmarkId) => ipcRenderer.invoke('remove-bookmark', filePath, bookmarkId),
  onFileOpened: (callback) => {
    const handler = (_event, data) => callback(data);
    ipcRenderer.on('file-opened', handler);
    return () => ipcRenderer.removeListener('file-opened', handler);
  },
  onFileChanged: (callback) => {
    const handler = (_event, data) => callback(data);
    ipcRenderer.on('file-changed', handler);
    return () => ipcRenderer.removeListener('file-changed', handler);
  },
  onRefreshPreview: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('refresh-preview', handler);
    return () => ipcRenderer.removeListener('refresh-preview', handler);
  },
  onToggleEditor: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('toggle-editor', handler);
    return () => ipcRenderer.removeListener('toggle-editor', handler);
  },
  onToggleSettings: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('toggle-settings', handler);
    return () => ipcRenderer.removeListener('toggle-settings', handler);
  },
  onSetTheme: (callback) => {
    const handler = (_event, theme) => callback(theme);
    ipcRenderer.on('set-theme', handler);
    return () => ipcRenderer.removeListener('set-theme', handler);
  },
  onZoomIn: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('zoom-in', handler);
    return () => ipcRenderer.removeListener('zoom-in', handler);
  },
  onZoomOut: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('zoom-out', handler);
    return () => ipcRenderer.removeListener('zoom-out', handler);
  },
  onZoomReset: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('zoom-reset', handler);
    return () => ipcRenderer.removeListener('zoom-reset', handler);
  },
  onAddBookmark: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('add-bookmark', handler);
    return () => ipcRenderer.removeListener('add-bookmark', handler);
  },
  onToggleBookmarks: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('toggle-bookmarks', handler);
    return () => ipcRenderer.removeListener('toggle-bookmarks', handler);
  },
  onCloseFile: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('close-file', handler);
    return () => ipcRenderer.removeListener('close-file', handler);
  },
  onToggleSearch: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('toggle-search', handler);
    return () => ipcRenderer.removeListener('toggle-search', handler);
  },
});
