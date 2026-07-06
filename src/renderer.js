/* global window, mermaid, MathJax */

const editor = document.getElementById('editor');
const preview = document.getElementById('preview');
const fileNameEl = document.getElementById('file-name');
const tocPanel = document.getElementById('toc-panel');
const tocNav = document.getElementById('toc');
const editorPane = document.getElementById('editor-pane');
const resizer = document.getElementById('resizer');
const dropOverlay = document.getElementById('drop-overlay');
const hljsTheme = document.getElementById('hljs-theme');
const workspace = document.querySelector('.workspace');
const settingsPanel = document.getElementById('settings-panel');
const settingsOverlay = document.getElementById('settings-overlay');
const settingCompiler = document.getElementById('setting-compiler');
const bookmarksPanel = document.getElementById('bookmarks-panel');
const bookmarksList = document.getElementById('bookmarks-list');
const bookmarksEmpty = document.getElementById('bookmarks-empty');
const searchBar = document.getElementById('search-bar');
const searchInput = document.getElementById('search-input');
const searchCount = document.getElementById('search-count');

const SEARCH_HIGHLIGHT_CLASS = 'search-highlight';
const SEARCH_ACTIVE_CLASS = 'search-highlight-active';

const SETTINGS_KEY = 'markdowner-settings';
const ZOOM_KEY = 'markdowner-zoom';
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 2;
const ZOOM_STEP = 0.1;
const DEFAULT_ZOOM = 1;

let currentFilePath = null;
let editorVisible = false;
let renderTimeout = null;
let settings = loadSettings();
let contentZoom = loadZoom();
let bookmarksVisible = false;
let currentBookmarks = [];
let searchVisible = false;
let searchQuery = '';
let searchMatches = [];
let searchIndex = -1;

const WELCOME_HTML = preview.innerHTML;

function loadSettings() {
  const defaults = window.electronAPI.getDefaultSettings();
  try {
    const saved = localStorage.getItem(SETTINGS_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      return {
        ...defaults,
        ...parsed,
        compilerOptions: { ...defaults.compilerOptions, ...parsed.compilerOptions },
        content: { ...defaults.content, ...parsed.content },
      };
    }
  } catch {
    // use defaults
  }
  return defaults;
}

function saveSettings() {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

function clampZoom(value) {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(value * 10) / 10));
}

function loadZoom() {
  try {
    const saved = parseFloat(localStorage.getItem(ZOOM_KEY));
    if (Number.isFinite(saved)) {
      return clampZoom(saved);
    }
  } catch {
    // use default
  }
  return DEFAULT_ZOOM;
}

function applyZoom() {
  contentZoom = clampZoom(contentZoom);
  document.documentElement.style.setProperty('--content-zoom', String(contentZoom));
  const zoomLevelEl = document.getElementById('zoom-level');
  if (zoomLevelEl) {
    zoomLevelEl.textContent = `${Math.round(contentZoom * 100)}%`;
  }
  localStorage.setItem(ZOOM_KEY, String(contentZoom));
  fitMermaidDiagrams();
}

function zoomIn() {
  contentZoom = clampZoom(contentZoom + ZOOM_STEP);
  applyZoom();
}

function zoomOut() {
  contentZoom = clampZoom(contentZoom - ZOOM_STEP);
  applyZoom();
}

function zoomReset() {
  contentZoom = DEFAULT_ZOOM;
  applyZoom();
}

function handleZoomWheel(e) {
  if (!e.ctrlKey) return;
  e.preventDefault();
  if (e.deltaY < 0) {
    zoomIn();
  } else if (e.deltaY > 0) {
    zoomOut();
  }
}

function getBookmarkStorageKey() {
  if (currentFilePath) return currentFilePath;
  const fileName = fileNameEl.textContent;
  if (!fileName || fileName === 'Dosya seçilmedi') return null;
  return `__unsaved__:${fileName}`;
}

function getScrollRatio() {
  const maxScroll = Math.max(1, preview.scrollHeight - preview.clientHeight);
  return preview.scrollTop / maxScroll;
}

function estimateLineFromScrollRatio(scrollRatio) {
  const lines = editor.value.split('\n');
  if (lines.length <= 1) return 0;
  return Math.min(lines.length - 1, Math.max(0, Math.floor(scrollRatio * lines.length)));
}

function getBookmarkLabel(lineIndex) {
  const lines = editor.value.split('\n');
  for (let i = lineIndex; i >= 0; i -= 1) {
    const match = lines[i]?.match(/^#{1,6}\s+(.+)/);
    if (match) return match[1].trim();
  }
  const line = lines[lineIndex]?.trim();
  if (line) {
    return line.length > 48 ? `${line.slice(0, 48)}…` : line;
  }
  return `Satır ${lineIndex + 1}`;
}

function createBookmarkId() {
  return `bm-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function getCurrentBookmarkData() {
  const scrollRatio = getScrollRatio();
  const line = estimateLineFromScrollRatio(scrollRatio);
  return {
    id: createBookmarkId(),
    line,
    scrollRatio,
    label: getBookmarkLabel(line),
    createdAt: new Date().toISOString(),
  };
}

function scrollEditorToLine(lineIndex) {
  const lines = editor.value.split('\n');
  const lineHeight = parseFloat(getComputedStyle(editor).lineHeight) || 22;
  editor.scrollTop = Math.max(0, lineIndex * lineHeight - editor.clientHeight / 3);
}

function scrollToBookmark(bookmark) {
  const maxScroll = Math.max(0, preview.scrollHeight - preview.clientHeight);
  const targetTop = bookmark.scrollRatio * maxScroll;
  preview.scrollTo({ top: targetTop, behavior: 'smooth' });
  if (editorVisible) {
    scrollEditorToLine(bookmark.line);
  }
}

async function loadBookmarksForCurrentFile() {
  const storageKey = getBookmarkStorageKey();
  if (!storageKey) {
    currentBookmarks = [];
    renderBookmarksList();
    return;
  }
  currentBookmarks = await window.electronAPI.getBookmarks(storageKey);
  renderBookmarksList();
}

function renderBookmarksList() {
  bookmarksList.innerHTML = '';
  const hasFile = Boolean(getBookmarkStorageKey());
  const hasBookmarks = currentBookmarks.length > 0;

  bookmarksEmpty.classList.toggle('hidden', !hasFile || hasBookmarks);
  bookmarksList.classList.toggle('hidden', !hasBookmarks);

  if (!hasBookmarks) {
    if (!hasFile) {
      bookmarksEmpty.textContent = 'Ayraç eklemek için önce bir dosya açın.';
    } else {
      bookmarksEmpty.innerHTML = 'Henüz ayraç yok.<br>Okuduğunuz yere ayraç koymak için Ctrl+B kullanın.';
    }
    return;
  }

  currentBookmarks.forEach((bookmark) => {
    const li = document.createElement('li');
    li.className = 'bookmark-item';

    const link = document.createElement('button');
    link.type = 'button';
    link.className = 'bookmark-link';
    link.innerHTML = `
      <span class="bookmark-label"></span>
      <span class="bookmark-meta"></span>
    `;
    link.querySelector('.bookmark-label').textContent = bookmark.label;
    link.querySelector('.bookmark-meta').textContent = `Satır ${bookmark.line + 1}`;
    link.title = bookmark.label;
    link.addEventListener('click', () => scrollToBookmark(bookmark));

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'bookmark-remove';
    removeBtn.textContent = '×';
    removeBtn.title = 'Ayıracı sil';
    removeBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      await removeBookmark(bookmark.id);
    });

    li.appendChild(link);
    li.appendChild(removeBtn);
    bookmarksList.appendChild(li);
  });
}

async function addBookmark() {
  const storageKey = getBookmarkStorageKey();
  if (!storageKey) return;

  const bookmark = getCurrentBookmarkData();
  const duplicate = currentBookmarks.some(
    (item) => Math.abs(item.scrollRatio - bookmark.scrollRatio) < 0.01,
  );
  if (duplicate) return;

  const result = await window.electronAPI.addBookmark(storageKey, bookmark);
  if (result.success) {
    currentBookmarks = result.bookmarks;
    renderBookmarksList();
    if (!bookmarksVisible) {
      toggleBookmarks(true);
    }
  }
}

async function removeBookmark(bookmarkId) {
  const storageKey = getBookmarkStorageKey();
  if (!storageKey) return;

  const result = await window.electronAPI.removeBookmark(storageKey, bookmarkId);
  if (result.success) {
    currentBookmarks = result.bookmarks;
    renderBookmarksList();
  }
}

function toggleBookmarks(forceState) {
  if (!getBookmarkStorageKey() && forceState !== true) {
    bookmarksVisible = false;
  } else {
    bookmarksVisible = typeof forceState === 'boolean' ? forceState : !bookmarksVisible;
  }
  bookmarksPanel.classList.toggle('hidden', !bookmarksVisible);
  document.getElementById('btn-toggle-bookmarks')?.classList.toggle('active', bookmarksVisible);
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function clearSearchHighlights() {
  preview.querySelectorAll(`mark.${SEARCH_HIGHLIGHT_CLASS}`).forEach((mark) => {
    const parent = mark.parentNode;
    if (!parent) return;
    parent.replaceChild(document.createTextNode(mark.textContent), mark);
    parent.normalize();
  });
  searchMatches = [];
  searchIndex = -1;
}

function updateSearchUI() {
  if (!searchCount) return;
  if (searchMatches.length === 0) {
    searchCount.textContent = searchQuery.trim() ? '0 / 0' : '0 / 0';
    return;
  }
  searchCount.textContent = `${searchIndex + 1} / ${searchMatches.length}`;
}

function goToSearchMatch(index) {
  if (searchMatches.length === 0) return;

  searchMatches.forEach((el) => el.classList.remove(SEARCH_ACTIVE_CLASS));

  if (index < 0) {
    searchIndex = searchMatches.length - 1;
  } else if (index >= searchMatches.length) {
    searchIndex = 0;
  } else {
    searchIndex = index;
  }

  const active = searchMatches[searchIndex];
  active.classList.add(SEARCH_ACTIVE_CLASS);
  active.scrollIntoView({ behavior: 'smooth', block: 'center' });
  updateSearchUI();
}

function performSearch(query) {
  searchQuery = query;
  clearSearchHighlights();

  const root = preview.querySelector('.markdown-body');
  if (!query.trim() || !root || root.querySelector('.welcome')) {
    updateSearchUI();
    return;
  }

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent || parent.closest('script, style, svg, .search-highlight')) {
        return NodeFilter.FILTER_REJECT;
      }
      if (!node.textContent) {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  const textNodes = [];
  while (walker.nextNode()) {
    textNodes.push(walker.currentNode);
  }

  const pattern = new RegExp(escapeRegExp(query), 'gi');

  textNodes.forEach((node) => {
    const text = node.textContent;
    if (!pattern.test(text)) return;
    pattern.lastIndex = 0;

    const fragment = document.createDocumentFragment();
    const localPattern = new RegExp(escapeRegExp(query), 'gi');
    let lastIndex = 0;
    let match = localPattern.exec(text);

    while (match) {
      if (match.index > lastIndex) {
        fragment.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
      }
      const mark = document.createElement('mark');
      mark.className = SEARCH_HIGHLIGHT_CLASS;
      mark.textContent = match[0];
      fragment.appendChild(mark);
      searchMatches.push(mark);
      lastIndex = match.index + match[0].length;
      match = localPattern.exec(text);
    }

    if (lastIndex < text.length) {
      fragment.appendChild(document.createTextNode(text.slice(lastIndex)));
    }

    node.parentNode.replaceChild(fragment, node);
  });

  if (searchMatches.length > 0) {
    goToSearchMatch(0);
  } else {
    updateSearchUI();
  }
}

function searchNext() {
  if (searchMatches.length === 0 && searchQuery.trim()) {
    performSearch(searchQuery);
    return;
  }
  goToSearchMatch(searchIndex + 1);
}

function searchPrev() {
  if (searchMatches.length === 0 && searchQuery.trim()) {
    performSearch(searchQuery);
    return;
  }
  goToSearchMatch(searchIndex - 1);
}

function openSearch() {
  searchVisible = true;
  searchBar.classList.remove('hidden');
  document.body.classList.add('search-open');
  document.getElementById('btn-search')?.classList.add('active');
  if (searchInput) {
    searchInput.value = searchQuery;
    searchInput.focus();
    searchInput.select();
  }
  if (searchQuery.trim() && isFileOpen()) {
    performSearch(searchQuery);
  } else {
    updateSearchUI();
  }
}

function closeSearch(clearQuery = true) {
  searchVisible = false;
  searchBar.classList.add('hidden');
  document.body.classList.remove('search-open');
  document.getElementById('btn-search')?.classList.remove('active');
  clearSearchHighlights();
  if (clearQuery) {
    searchQuery = '';
    if (searchInput) searchInput.value = '';
  }
  updateSearchUI();
}

function toggleSearch(forceOpen) {
  if (typeof forceOpen === 'boolean') {
    if (forceOpen) openSearch();
    else closeSearch(false);
    return;
  }
  if (searchVisible) {
    closeSearch(false);
  } else {
    openSearch();
  }
}

function applySettingsToUI() {
  settingCompiler.value = settings.compiler;
  document.querySelectorAll('#compiler-options input').forEach((input) => {
    const key = input.dataset.key;
    input.checked = settings.compilerOptions[key];
    input.disabled = settings.compiler !== 'markdown-it'
      && !['breaks', 'html', 'tasklists'].includes(key);
  });
  document.querySelectorAll('#content-options input').forEach((input) => {
    input.checked = settings.content[input.dataset.key];
  });
}

function readSettingsFromUI() {
  settings.compiler = settingCompiler.value;
  document.querySelectorAll('#compiler-options input').forEach((input) => {
    settings.compilerOptions[input.dataset.key] = input.checked;
  });
  document.querySelectorAll('#content-options input').forEach((input) => {
    settings.content[input.dataset.key] = input.checked;
  });
  saveSettings();
}

function toggleSettings(forceOpen) {
  let shouldOpen;
  if (typeof forceOpen === 'boolean') {
    shouldOpen = forceOpen;
  } else {
    shouldOpen = settingsPanel.classList.contains('hidden');
  }
  settingsPanel.classList.toggle('hidden', !shouldOpen);
  settingsOverlay.classList.toggle('hidden', !shouldOpen);
}

function onSettingsChange() {
  readSettingsFromUI();
  applySettingsToUI();
  setupFileWatch();
  window.electronAPI.invalidateParserCache();
  if (editor.value) {
    renderMarkdown(editor.value);
  }
}

function applyDefaultCompiler() {
  settings.compiler = 'markdown-it';
  saveSettings();
  applySettingsToUI();
  window.electronAPI.invalidateParserCache();
}

function getErThemeCSS(isDark) {
  const lineColor = isDark ? '#89b4fa' : '#1e66f5';
  const markerColor = isDark ? '#bac2de' : '#6c6f85';

  return `
    .erDiagram .entityBox {
      filter: drop-shadow(0 2px 8px rgba(0, 0, 0, ${isDark ? '0.28' : '0.1'}));
    }
    .erDiagram .relationshipLine {
      stroke: ${lineColor} !important;
      stroke-width: 2.5px !important;
      opacity: 0.95;
    }
    .erDiagram .marker {
      fill: none !important;
      stroke: ${markerColor} !important;
      stroke-width: 2px !important;
    }
    .erDiagram .edgeLabel,
    .erDiagram .relationshipLabelBox {
      font-size: 14px !important;
    }
    .erDiagram .edgeLabel .label rect,
    .erDiagram .relationshipLabelBox rect {
      rx: 4px;
      ry: 4px;
    }
    .erDiagram .label {
      font-weight: 500;
    }
  `;
}

function getMermaidThemeConfig() {
  const isDark = document.body.getAttribute('data-theme') === 'dark';

  const shared = {
    fontSize: '17px',
    fontFamily: "'Segoe UI', system-ui, sans-serif",
  };

  if (isDark) {
    return {
      theme: 'base',
      themeCSS: getErThemeCSS(true),
      themeVariables: {
        ...shared,
        darkMode: true,
        background: '#11111b',
        mainBkg: '#313244',
        secondBkg: '#45475a',
        tertiaryBkg: '#585b70',
        primaryColor: '#f5a97f',
        primaryTextColor: '#1e1e2e',
        primaryBorderColor: '#89b4fa',
        secondaryColor: '#45475a',
        tertiaryColor: '#585b70',
        textColor: '#cdd6f4',
        lineColor: '#a6adc8',
        border1: '#585b70',
        border2: '#6c7086',
        nodeBorder: '#89b4fa',
        nodeTextColor: '#cdd6f4',
        rowEven: '#313244',
        rowOdd: '#3b3d52',
        clusterBkg: '#181825',
        clusterBorder: '#6c7086',
        titleColor: '#cdd6f4',
        edgeLabelBackground: '#45475a',
        erEdgeLabelBackground: '#45475a',
        actorBorder: '#89b4fa',
        actorBkg: '#313244',
        actorTextColor: '#cdd6f4',
        actorLineColor: '#6c7086',
        signalColor: '#bac2de',
        signalTextColor: '#cdd6f4',
        labelBoxBkgColor: '#45475a',
        labelBoxBorderColor: '#89b4fa',
        labelTextColor: '#cdd6f4',
        loopTextColor: '#cdd6f4',
        noteBorderColor: '#f9e2af',
        noteBkgColor: '#45475a',
        noteTextColor: '#cdd6f4',
        activationBorderColor: '#89b4fa',
        activationBkgColor: '#45475a',
        sequenceNumberColor: '#a6adc8',
      },
    };
  }

  return {
    theme: 'base',
    themeCSS: getErThemeCSS(false),
    themeVariables: {
      ...shared,
      darkMode: false,
      background: '#e6e9ef',
      mainBkg: '#ffffff',
      secondBkg: '#e6e9ef',
      tertiaryBkg: '#dce0e8',
      primaryColor: '#fab387',
      primaryTextColor: '#4c4f69',
      primaryBorderColor: '#1e66f5',
      secondaryColor: '#e6e9ef',
      tertiaryColor: '#ccd0da',
      textColor: '#4c4f69',
      lineColor: '#5c5f77',
      border1: '#acb0be',
      border2: '#9ca0b0',
      nodeBorder: '#1e66f5',
      nodeTextColor: '#4c4f69',
      rowEven: '#ffffff',
      rowOdd: '#eceff4',
      clusterBkg: '#eff1f5',
      clusterBorder: '#9ca0b0',
      titleColor: '#4c4f69',
      edgeLabelBackground: '#ffffff',
      erEdgeLabelBackground: '#e6e9ef',
      actorBorder: '#1e66f5',
      actorBkg: '#ffffff',
      actorTextColor: '#4c4f69',
      actorLineColor: '#9ca0b0',
      signalColor: '#5c5f77',
      signalTextColor: '#4c4f69',
      labelBoxBkgColor: '#e6e9ef',
      labelBoxBorderColor: '#1e66f5',
      labelTextColor: '#4c4f69',
      loopTextColor: '#4c4f69',
      noteBorderColor: '#df8e1d',
      noteBkgColor: '#fff4e0',
      noteTextColor: '#4c4f69',
      activationBorderColor: '#1e66f5',
      activationBkgColor: '#dce0e8',
      sequenceNumberColor: '#6c6f85',
    },
  };
}

function initMermaid() {
  if (!settings.content.mermaid) return;
  const themeConfig = getMermaidThemeConfig();
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'loose',
    layout: 'elk',
    elk: {
      mergeEdges: false,
      nodePlacementStrategy: 'NETWORK_SIMPLEX',
    },
    ...themeConfig,
    flowchart: {
      useMaxWidth: false,
      htmlLabels: true,
      curve: 'basis',
      padding: 20,
      nodeSpacing: 56,
      rankSpacing: 64,
      diagramPadding: 16,
    },
    sequence: {
      useMaxWidth: false,
      diagramMarginX: 28,
      diagramMarginY: 20,
      actorMargin: 90,
      boxMargin: 14,
      boxTextMargin: 10,
      noteMargin: 14,
      messageMargin: 52,
      mirrorActors: false,
      wrap: true,
      width: 180,
    },
    er: {
      useMaxWidth: false,
      layoutDirection: 'TB',
      diagramPadding: 36,
      minEntityWidth: 160,
      minEntityHeight: 64,
      entityPadding: 18,
      nodeSpacing: 200,
      rankSpacing: 140,
      fontSize: 15,
      titleTopMargin: 24,
    },
    gantt: { useMaxWidth: false, fontSize: 15, barHeight: 24, barGap: 6 },
    journey: { useMaxWidth: false },
    pie: { useMaxWidth: false },
    gitGraph: { useMaxWidth: false },
  });
}

function tagErDiagramContainers() {
  preview.querySelectorAll('.mermaid-container').forEach((container) => {
    const isEr = Boolean(
      container.querySelector('svg .entityBox, svg .relationshipLine, svg .erDiagram'),
    );
    container.classList.toggle('mermaid-er', isEr);
  });
}

function fitMermaidDiagrams() {
  preview.querySelectorAll('.mermaid-container').forEach((container) => {
    const svg = container.querySelector('svg');
    if (!svg) return;

    const availableWidth = container.clientWidth - 64;
    const viewBox = svg.viewBox?.baseVal;
    svg.removeAttribute('width');
    svg.removeAttribute('height');
    svg.style.display = 'block';
    svg.style.height = 'auto';
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');

    if (viewBox && viewBox.width > 0) {
      const naturalWidth = viewBox.width;
      const targetWidth = Math.max(naturalWidth, Math.min(availableWidth, naturalWidth * 1.25));

      if (naturalWidth > availableWidth) {
        svg.style.width = `${naturalWidth}px`;
        svg.style.maxWidth = 'none';
        svg.style.minWidth = `${naturalWidth}px`;
        container.style.overflowX = 'auto';
      } else {
        svg.style.width = `${targetWidth}px`;
        svg.style.maxWidth = '100%';
        svg.style.minWidth = '0';
        container.style.overflowX = 'visible';
      }

      const scale = (parseFloat(svg.style.width) || targetWidth) / viewBox.width;
      svg.style.minHeight = `${Math.ceil(viewBox.height * scale)}px`;
    } else {
      svg.style.width = '100%';
      svg.style.maxWidth = '100%';
      container.style.overflowX = 'visible';
    }
  });
}

async function renderMermaidDiagrams() {
  if (!settings.content.mermaid) {
    preview.querySelectorAll('.mermaid-container').forEach((el) => el.remove());
    return;
  }
  const nodes = preview.querySelectorAll('.mermaid');
  if (nodes.length === 0) return;
  try {
    await mermaid.run({ nodes, suppressErrors: true });
    tagErDiagramContainers();
    fitMermaidDiagrams();
  } catch (err) {
    console.error('Mermaid render error:', err);
  }
}

async function renderMathJax() {
  if (!settings.content.mathjax || !window.MathJax?.typesetPromise) return;
  try {
    await MathJax.typesetPromise([preview]);
  } catch (err) {
    console.error('MathJax render error:', err);
  }
}

async function renderMarkdown(content) {
  try {
    const html = await window.electronAPI.parseMarkdown(content, settings, currentFilePath);
    preview.innerHTML = `<div class="markdown-body">${html}</div>`;
    initMermaid();
    await renderMermaidDiagrams();
    await renderMathJax();
    buildTableOfContents();
    if (searchQuery.trim() && searchVisible) {
      performSearch(searchQuery);
    }
  } catch (err) {
    console.error('Preview render error:', err);
    preview.innerHTML = `<div class="markdown-body"><p style="color:#f38ba8">Önizleme oluşturulamadı: ${err.message}</p></div>`;
  }
}

function isFileOpen() {
  return !preview.querySelector('.welcome');
}

function updateFileToolbarState() {
  const closeBtn = document.getElementById('btn-close-file');
  if (closeBtn) {
    closeBtn.classList.toggle('hidden', !isFileOpen());
  }
}

async function closeFile() {
  if (!isFileOpen()) return;

  closeSearch();
  await window.electronAPI.unwatchFile();
  if (editorVisible) {
    toggleEditor(false);
  }
  showWelcomeScreen();
}

function showWelcomeScreen() {
  currentFilePath = null;
  fileNameEl.textContent = 'Dosya seçilmedi';
  editor.value = '';
  preview.innerHTML = WELCOME_HTML;
  tocPanel.classList.add('hidden');
  currentBookmarks = [];
  toggleBookmarks(false);
  renderBookmarksList();
  renderRecentFiles();
  updateFileToolbarState();
  document.getElementById('btn-welcome-open')?.addEventListener('click', () => {
    window.electronAPI.openFileDialog();
  });
}

async function renderRecentFiles() {
  const recentContainer = document.getElementById('recent-files');
  const recentList = document.getElementById('recent-files-list');
  if (!recentContainer || !recentList) return;

  const recentFiles = await window.electronAPI.getRecentFiles();
  recentList.innerHTML = '';

  if (recentFiles.length === 0) {
    recentContainer.classList.add('hidden');
    return;
  }

  recentContainer.classList.remove('hidden');

  recentFiles.forEach((item) => {
    const li = document.createElement('li');
    li.className = 'recent-file-row';

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'recent-file-item';
    button.innerHTML = `
      <span class="recent-file-icon">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
          <polyline points="14 2 14 8 20 8"/>
        </svg>
      </span>
      <span class="recent-file-info">
        <span class="recent-file-name"></span>
        <span class="recent-file-path"></span>
      </span>
    `;
    button.querySelector('.recent-file-name').textContent = item.fileName;
    button.querySelector('.recent-file-path').textContent = item.filePath;
    button.title = item.filePath;
    button.addEventListener('click', async () => {
      await window.electronAPI.openRecentFile(item.filePath);
    });

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'recent-file-remove';
    removeBtn.textContent = '×';
    removeBtn.title = 'Geçmişten kaldır';
    removeBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      await window.electronAPI.removeRecentFile(item.filePath);
      await renderRecentFiles();
    });

    li.appendChild(button);
    li.appendChild(removeBtn);
    recentList.appendChild(li);
  });
}

function buildTableOfContents() {
  if (!settings.content.toc) {
    tocPanel.classList.add('hidden');
    return;
  }

  const headings = preview.querySelectorAll(
    '.markdown-body h1, .markdown-body h2, .markdown-body h3, .markdown-body h4, .markdown-body h5, .markdown-body h6',
  );

  if (headings.length < 2) {
    tocPanel.classList.add('hidden');
    return;
  }

  tocPanel.classList.remove('hidden');
  tocNav.innerHTML = '';

  headings.forEach((heading, index) => {
    const id = `heading-${index}`;
    heading.id = id;
    const level = parseInt(heading.tagName.charAt(1), 10);
    const link = document.createElement('a');
    link.href = `#${id}`;
    link.textContent = heading.textContent;
    link.className = `toc-h${level}`;
    link.addEventListener('click', (e) => {
      e.preventDefault();
      heading.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    tocNav.appendChild(link);
  });
}

function scheduleRender() {
  clearTimeout(renderTimeout);
  renderTimeout = setTimeout(() => {
    renderMarkdown(editor.value);
  }, 150);
}

async function setupFileWatch() {
  await window.electronAPI.unwatchFile();
  if (settings.content.autoreload && currentFilePath) {
    await window.electronAPI.watchFile(currentFilePath);
  }
}

function loadFile(data, fromDisk = false) {
  if (!fromDisk) {
    applyDefaultCompiler();
  }
  currentFilePath = data.filePath;
  fileNameEl.textContent = data.fileName;
  editor.value = data.content;
  void (async () => {
    await renderMarkdown(data.content);
    await setupFileWatch();
    await loadBookmarksForCurrentFile();
    toggleBookmarks(bookmarksVisible);
    updateFileToolbarState();
  })();
}

function toggleEditor(forceState) {
  editorVisible = typeof forceState === 'boolean' ? forceState : !editorVisible;
  if (editorVisible) {
    document.body.classList.add('editor-visible');
    editorPane.classList.remove('hidden');
    resizer.classList.remove('hidden');
  } else {
    document.body.classList.remove('editor-visible');
    editorPane.classList.add('hidden');
    resizer.classList.add('hidden');
  }
}

function setTheme(theme) {
  document.body.setAttribute('data-theme', theme);
  hljsTheme.href = theme === 'dark'
    ? 'vendor/github-dark.min.css'
    : 'vendor/github.min.css';
  if (editor.value) {
    renderMarkdown(editor.value);
  }
}

function toggleTheme() {
  const current = document.body.getAttribute('data-theme');
  setTheme(current === 'dark' ? 'light' : 'dark');
}

async function handleDroppedFile(file) {
  const ext = file.name.split('.').pop().toLowerCase();
  const validExts = ['md', 'markdown', 'mdown', 'mkd', 'txt'];
  if (!validExts.includes(ext)) return;

  if (file.path) {
    const result = await window.electronAPI.readFile(file.path);
    if (result.success) loadFile(result);
  } else {
    const reader = new FileReader();
    reader.onload = (e) => {
      loadFile({ content: e.target.result, filePath: null, fileName: file.name });
    };
    reader.readAsText(file);
  }
}

// Resizer
let isResizing = false;

resizer.addEventListener('mousedown', (e) => {
  isResizing = true;
  resizer.classList.add('active');
  document.body.style.cursor = 'col-resize';
  document.body.style.userSelect = 'none';
  e.preventDefault();
});

document.addEventListener('mousemove', (e) => {
  if (!isResizing) return;
  const workspaceRect = workspace.getBoundingClientRect();
  const tocWidth = tocPanel.classList.contains('hidden') ? 0 : tocPanel.offsetWidth;
  const newWidth = e.clientX - workspaceRect.left - tocWidth;
  const percent = (newWidth / workspaceRect.width) * 100;
  if (percent > 20 && percent < 70) {
    editorPane.style.width = `${percent}%`;
  }
});

document.addEventListener('mouseup', () => {
  if (isResizing) {
    isResizing = false;
    resizer.classList.remove('active');
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
  }
});

// Drag and drop
let dragCounter = 0;

document.addEventListener('dragenter', (e) => {
  e.preventDefault();
  dragCounter++;
  dropOverlay.classList.remove('hidden');
});

document.addEventListener('dragleave', (e) => {
  e.preventDefault();
  dragCounter--;
  if (dragCounter === 0) dropOverlay.classList.add('hidden');
});

document.addEventListener('dragover', (e) => e.preventDefault());

document.addEventListener('drop', async (e) => {
  e.preventDefault();
  dragCounter = 0;
  dropOverlay.classList.add('hidden');
  const files = e.dataTransfer?.files;
  if (files && files.length > 0) await handleDroppedFile(files[0]);
});

// Settings UI
applySettingsToUI();
settingCompiler.addEventListener('change', onSettingsChange);
document.querySelectorAll('.settings-toggle input').forEach((input) => {
  input.addEventListener('change', onSettingsChange);
});
document.getElementById('btn-settings').addEventListener('click', () => toggleSettings());
document.getElementById('btn-close-settings').addEventListener('click', () => toggleSettings(false));
settingsOverlay.addEventListener('click', () => toggleSettings(false));

// Editor input
editor.addEventListener('input', scheduleRender);

// Buttons
document.getElementById('btn-open').addEventListener('click', () => window.electronAPI.openFileDialog());
document.getElementById('btn-close-file').addEventListener('click', () => closeFile());
document.getElementById('btn-toggle-editor').addEventListener('click', () => toggleEditor());
document.getElementById('btn-theme').addEventListener('click', toggleTheme);
document.getElementById('btn-zoom-in').addEventListener('click', zoomIn);
document.getElementById('btn-zoom-out').addEventListener('click', zoomOut);
document.getElementById('zoom-level').addEventListener('dblclick', zoomReset);
document.getElementById('btn-toggle-bookmarks').addEventListener('click', () => toggleBookmarks());
document.getElementById('btn-add-bookmark').addEventListener('click', () => addBookmark());
document.getElementById('btn-search').addEventListener('click', () => toggleSearch(true));
document.getElementById('btn-search-prev').addEventListener('click', () => searchPrev());
document.getElementById('btn-search-next').addEventListener('click', () => searchNext());
document.getElementById('btn-search-close').addEventListener('click', () => closeSearch());
searchInput?.addEventListener('input', () => performSearch(searchInput.value));
searchInput?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    if (e.shiftKey) searchPrev();
    else searchNext();
  }
  if (e.key === 'Escape') {
    e.preventDefault();
    closeSearch();
  }
});
preview.addEventListener('wheel', handleZoomWheel, { passive: false });
editor.addEventListener('wheel', handleZoomWheel, { passive: false });

// IPC listeners
window.electronAPI.onFileOpened((data) => loadFile(data));
window.electronAPI.onFileChanged((data) => {
  if (settings.content.autoreload && data.filePath === currentFilePath) {
    loadFile(data, true);
  }
});
window.electronAPI.onRefreshPreview(() => renderMarkdown(editor.value));
window.electronAPI.onToggleEditor(() => toggleEditor());
window.electronAPI.onToggleSettings(() => toggleSettings());
window.electronAPI.onSetTheme(setTheme);
window.electronAPI.onZoomIn(zoomIn);
window.electronAPI.onZoomOut(zoomOut);
window.electronAPI.onZoomReset(zoomReset);
window.electronAPI.onAddBookmark(() => addBookmark());
window.electronAPI.onToggleBookmarks(() => toggleBookmarks());
window.electronAPI.onCloseFile(() => closeFile());
window.electronAPI.onToggleSearch(() => toggleSearch(true));

// Keyboard shortcuts
document.addEventListener('keydown', (e) => {
  const isSearchInput = document.activeElement === searchInput;

  if (e.ctrlKey && (e.key === 'f' || e.key === 'F')) {
    e.preventDefault();
    toggleSearch(true);
    return;
  }

  if (e.key === 'F3') {
    e.preventDefault();
    if (e.shiftKey) searchPrev();
    else searchNext();
    return;
  }

  if (e.key === 'Escape') {
    if (searchVisible) {
      e.preventDefault();
      closeSearch();
      return;
    }
    if (!settingsPanel.classList.contains('hidden')) {
      toggleSettings(false);
      return;
    }
  }

  if (isSearchInput) return;

  if (e.ctrlKey && e.key === 'o') {
    e.preventDefault();
    window.electronAPI.openFileDialog();
  }
  if (e.ctrlKey && (e.key === 'w' || e.key === 'W')) {
    e.preventDefault();
    closeFile();
  }
  if (e.ctrlKey && e.key === 'e') {
    e.preventDefault();
    toggleEditor();
  }
  if (e.ctrlKey && e.key === ',') {
    e.preventDefault();
    toggleSettings();
  }
  if (e.ctrlKey && (e.key === '=' || e.key === '+')) {
    e.preventDefault();
    zoomIn();
  }
  if (e.ctrlKey && e.key === '-') {
    e.preventDefault();
    zoomOut();
  }
  if (e.ctrlKey && e.key === '0') {
    e.preventDefault();
    zoomReset();
  }
  if (e.ctrlKey && e.shiftKey && (e.key === 'B' || e.key === 'b')) {
    e.preventDefault();
    toggleBookmarks();
  }
  if (e.ctrlKey && !e.shiftKey && (e.key === 'B' || e.key === 'b')) {
    e.preventDefault();
    addBookmark();
  }
});

showWelcomeScreen();
applyZoom();
