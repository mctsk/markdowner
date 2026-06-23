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

const SETTINGS_KEY = 'markdowner-settings';

let currentFilePath = null;
let editorVisible = false;
let renderTimeout = null;
let settings = loadSettings();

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

function getMermaidTheme() {
  return document.body.getAttribute('data-theme') === 'dark' ? 'dark' : 'default';
}

function initMermaid() {
  if (!settings.content.mermaid) return;
  mermaid.initialize({
    startOnLoad: false,
    theme: getMermaidTheme(),
    securityLevel: 'loose',
    fontFamily: "'Segoe UI', system-ui, sans-serif",
    flowchart: { useMaxWidth: true, htmlLabels: true },
    sequence: { useMaxWidth: true },
    er: { useMaxWidth: true },
    gantt: { useMaxWidth: true },
    journey: { useMaxWidth: true },
    themeVariables: { fontSize: '18px' },
  });
}

function fitMermaidDiagrams() {
  preview.querySelectorAll('.mermaid-container').forEach((container) => {
    const svg = container.querySelector('svg');
    if (!svg) return;
    const availableWidth = container.clientWidth;
    const viewBox = svg.viewBox?.baseVal;
    svg.removeAttribute('width');
    svg.removeAttribute('height');
    svg.style.display = 'block';
    svg.style.width = '100%';
    svg.style.maxWidth = '100%';
    svg.style.height = 'auto';
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    if (viewBox && viewBox.width > 0 && availableWidth > viewBox.width) {
      const scale = availableWidth / viewBox.width;
      svg.style.minHeight = `${viewBox.height * scale}px`;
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
    const html = await window.electronAPI.parseMarkdown(content, settings);
    preview.innerHTML = `<div class="markdown-body">${html}</div>`;
    initMermaid();
    await renderMermaidDiagrams();
    await renderMathJax();
    buildTableOfContents();
  } catch (err) {
    console.error('Preview render error:', err);
    preview.innerHTML = `<div class="markdown-body"><p style="color:#f38ba8">Önizleme oluşturulamadı: ${err.message}</p></div>`;
  }
}

function showWelcomeScreen() {
  currentFilePath = null;
  fileNameEl.textContent = 'Dosya seçilmedi';
  editor.value = '';
  preview.innerHTML = WELCOME_HTML;
  tocPanel.classList.add('hidden');
  renderRecentFiles();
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
    li.appendChild(button);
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
  void renderMarkdown(data.content);
  void setupFileWatch();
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
document.getElementById('btn-toggle-editor').addEventListener('click', () => toggleEditor());
document.getElementById('btn-theme').addEventListener('click', toggleTheme);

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

// Keyboard shortcuts
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey && e.key === 'o') {
    e.preventDefault();
    window.electronAPI.openFileDialog();
  }
  if (e.ctrlKey && e.key === 'e') {
    e.preventDefault();
    toggleEditor();
  }
  if (e.ctrlKey && e.key === ',') {
    e.preventDefault();
    toggleSettings();
  }
  if (e.key === 'Escape' && !settingsPanel.classList.contains('hidden')) {
    toggleSettings(false);
  }
});

showWelcomeScreen();
