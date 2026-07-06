const { marked } = require('marked');
const path = require('path');
const fs = require('fs');
const { pathToFileURL, fileURLToPath } = require('url');
const hljs = require('highlight.js/lib/common');

function escapeHtml(text) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function safeUse(md, modulePath, options) {
  try {
    const plugin = require(modulePath);
    if (options !== undefined) {
      md.use(plugin, options);
    } else {
      md.use(plugin);
    }
    return true;
  } catch {
    return false;
  }
}

function resolveImageSrc(src, baseDir) {
  if (!src || /^(https?:|data:|file:|blob:|\/\/)/i.test(src)) {
    return src;
  }

  let decoded = src;
  try {
    decoded = decodeURIComponent(src);
  } catch {
    decoded = src;
  }

  if (/^[a-zA-Z]:[/\\]/.test(decoded)) {
    return pathToFileURL(path.normalize(decoded)).href;
  }

  if (decoded.startsWith('/')) {
    return pathToFileURL(path.normalize(decoded)).href;
  }

  if (!baseDir) {
    return src;
  }

  return pathToFileURL(path.resolve(baseDir, decoded)).href;
}

const IMAGE_MIME_TYPES = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  avif: 'image/avif',
};

function toEmbeddedImageSrc(src) {
  if (!src || !src.startsWith('file://')) {
    return src;
  }

  try {
    const filePath = fileURLToPath(src);
    if (!fs.existsSync(filePath)) {
      return src;
    }

    const ext = path.extname(filePath).slice(1).toLowerCase();
    const mime = IMAGE_MIME_TYPES[ext] || 'application/octet-stream';
    const data = fs.readFileSync(filePath);
    return `data:${mime};base64,${data.toString('base64')}`;
  } catch {
    return src;
  }
}

function resolveImagePaths(html, filePath) {
  if (!html || !filePath) return html;

  const baseDir = path.dirname(filePath);

  return html.replace(/<img\b([^>]*?)>/gi, (match, attrs) => {
    const srcMatch = attrs.match(/\ssrc=(["'])(.*?)\1/i);
    if (!srcMatch) return match;

    const quote = srcMatch[1];
    const resolved = toEmbeddedImageSrc(resolveImageSrc(srcMatch[2], baseDir));
    if (resolved === srcMatch[2]) return match;

    const newAttrs = attrs.replace(srcMatch[0], ` src=${quote}${resolved}${quote}`);
    return `<img${newAttrs}>`;
  });
}

function renderCodeBlock(text, lang, syntaxEnabled) {
  if (lang === 'mermaid') {
    return `<div class="mermaid-container"><pre class="mermaid">${escapeHtml(text)}</pre></div>`;
  }

  if (syntaxEnabled) {
    const language = lang && hljs.getLanguage(lang) ? lang : undefined;
    const highlighted = language
      ? hljs.highlight(text, { language }).value
      : hljs.highlightAuto(text).value;
    const langClass = language ? ` class="language-${language}"` : '';
    return `<pre><code${langClass}>${highlighted}</code></pre>`;
  }

  return `<pre><code${lang ? ` class="language-${lang}"` : ''}>${escapeHtml(text)}</code></pre>`;
}

function createMarkedParser(compilerOptions, syntaxEnabled) {
  marked.setOptions({
    gfm: true,
    breaks: compilerOptions.breaks,
    pedantic: false,
  });

  marked.use({
    renderer: {
      code({ text, lang }) {
        return renderCodeBlock(text, lang, syntaxEnabled);
      },
    },
  });

  return (content) => marked.parse(content);
}

function createMarkdownItParser(compilerOptions, syntaxEnabled, contentOptions) {
  let MarkdownIt;
  try {
    MarkdownIt = require('markdown-it');
  } catch {
    return createMarkedParser(compilerOptions, syntaxEnabled);
  }

  const md = new MarkdownIt({
    html: compilerOptions.html,
    linkify: compilerOptions.linkify,
    typographer: compilerOptions.typographer,
    breaks: compilerOptions.breaks,
    xhtmlOut: compilerOptions.xhtmlOut,
  });

  if (compilerOptions.attrs) safeUse(md, 'markdown-it-attrs');
  if (compilerOptions.footnote) safeUse(md, 'markdown-it-footnote');
  if (compilerOptions.deflist) safeUse(md, 'markdown-it-deflist');
  if (compilerOptions.ins) safeUse(md, 'markdown-it-ins');
  if (compilerOptions.mark) safeUse(md, 'markdown-it-mark');
  if (compilerOptions.sub) safeUse(md, 'markdown-it-sub');
  if (compilerOptions.sup) safeUse(md, 'markdown-it-sup');
  if (compilerOptions.tasklists) {
    safeUse(md, 'markdown-it-task-lists', { enabled: true, label: true });
  }
  if (compilerOptions.cjk) {
    safeUse(md, 'markdown-it-cjk-breaks');
  }
  if (contentOptions.emoji) {
    safeUse(md, 'markdown-it-emoji');
  }

  const defaultFence = md.renderer.rules.fence
    || ((tokens, idx, options, env, self) => self.renderToken(tokens, idx, options));

  md.renderer.rules.fence = (tokens, idx, options, env, self) => {
    const token = tokens[idx];
    const lang = token.info.trim().split(/\s+/)[0];
    const code = token.content;

    if (lang === 'mermaid') {
      return renderCodeBlock(code, lang, syntaxEnabled);
    }

    if (lang === 'math') {
      return defaultFence(tokens, idx, options, env, self);
    }

    return renderCodeBlock(code, lang, syntaxEnabled);
  };

  return (content) => md.render(content);
}

async function createRemarkParser(compilerOptions, syntaxEnabled) {
  try {
    const { remark } = await import('remark');
    const remarkGfm = (await import('remark-gfm')).default;
    const remarkHtml = (await import('remark-html')).default;

    const processor = remark()
      .use(remarkGfm, { singleTilde: false })
      .use(remarkHtml, { sanitize: !compilerOptions.html });

    return async (content) => {
      const result = await processor.process(content);
      let html = String(result);

      if (syntaxEnabled) {
        html = html.replace(
          /<pre><code class="language-(\w+)">([\s\S]*?)<\/code><\/pre>/g,
          (_match, lang, code) => {
            const decoded = code
              .replace(/&lt;/g, '<')
              .replace(/&gt;/g, '>')
              .replace(/&amp;/g, '&');
            return renderCodeBlock(decoded, lang, true);
          },
        );
      }

      html = html.replace(
        /<pre><code class="language-mermaid">([\s\S]*?)<\/code><\/pre>/g,
        (_match, code) => {
          const decoded = code
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&amp;/g, '&');
          return renderCodeBlock(decoded, 'mermaid', false);
        },
      );

      return html;
    };
  } catch {
    return createMarkedParser(compilerOptions, syntaxEnabled);
  }
}

let cachedParser = null;
let cachedKey = '';

function getParserKey(compiler, compilerOptions, contentOptions) {
  return JSON.stringify({ compiler, compilerOptions, content: contentOptions });
}

async function buildParser(compiler, compilerOptions, contentOptions) {
  const key = getParserKey(compiler, compilerOptions, contentOptions);
  if (cachedParser && cachedKey === key) {
    return cachedParser;
  }

  let parser;
  switch (compiler) {
    case 'marked':
      parser = createMarkedParser(compilerOptions, contentOptions.syntax);
      break;
    case 'remark':
      parser = await createRemarkParser(compilerOptions, contentOptions.syntax);
      break;
    case 'markdown-it':
    default:
      parser = createMarkdownItParser(compilerOptions, contentOptions.syntax, contentOptions);
      break;
  }

  cachedParser = parser;
  cachedKey = key;
  return parser;
}

function invalidateParserCache() {
  cachedParser = null;
  cachedKey = '';
}

async function parseMarkdown(content, settings, filePath) {
  const { compiler, compilerOptions, content: contentOptions } = settings;
  let source = content;

  if (contentOptions.emoji && compiler !== 'markdown-it') {
    try {
      const defs = require('markdown-it-emoji/lib/data/full.json');
      source = source.replace(/:([a-z0-9_+-]+):/gi, (match, name) => {
        const found = defs[name] || defs[name.toLowerCase()];
        return found || match;
      });
    } catch {
      // keep source as-is
    }
  }

  try {
    const parser = await buildParser(compiler, compilerOptions, contentOptions);
    const html = await parser(source);
    return resolveImagePaths(html, filePath);
  } catch (err) {
    console.error('Markdown parse error, falling back to marked:', err);
    invalidateParserCache();
    const fallback = createMarkedParser(compilerOptions, contentOptions.syntax);
    return resolveImagePaths(fallback(source), filePath);
  }
}

module.exports = { parseMarkdown, escapeHtml, invalidateParserCache, resolveImagePaths };
