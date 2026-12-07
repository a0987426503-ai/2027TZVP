import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const OUTPUT_FILE = path.join(ROOT_DIR, 'local-preview.html');

function walkFiles(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(full));
    } else {
      out.push(full);
    }
  }
  return out;
}

function decodeHtmlEntities(raw) {
  return raw
    .replaceAll('&amp;', '&')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .trim();
}

function safeJsonEmbed(obj) {
  return JSON.stringify(obj)
    .replaceAll('<', '\\u003c')
    .replaceAll('>', '\\u003e')
    .replaceAll('\u2028', '\\u2028')
    .replaceAll('\u2029', '\\u2029');
}

function toRoutePath(filePath) {
  const rel = path.relative(DIST_DIR, filePath).replaceAll('\\', '/');
  if (rel === 'index.html') return '/';
  if (rel.endsWith('/index.html')) {
    return '/' + rel.slice(0, -'index.html'.length);
  }
  return '/' + rel;
}

function main() {
  if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
    console.error('[build-local-preview] 未找到 dist/index.html，请先运行 npm run build');
    process.exit(1);
  }

  const distFiles = walkFiles(DIST_DIR);

  // 1. 内联全部编译 CSS
  const cssList = [];
  for (const file of distFiles) {
    if (file.endsWith('.css')) {
      cssList.push(fs.readFileSync(file, 'utf8').replace(/<\/style/gi, '<\\/style'));
    }
  }
  const combinedCss = cssList.join('\n');

  // 2. 收集全部静态 HTML 页面（含正文与页面内联脚本）
  const pageMap = {};
  for (const file of distFiles) {
    if (!file.endsWith('.html')) continue;
    const html = fs.readFileSync(file, 'utf8');
    const route = toRoutePath(file);
    const titleMatch = /<title>([\s\S]*?)<\/title>/i.exec(html);
    const bodyMatch = /<body\b[^>]*>([\s\S]*)<\/body>/i.exec(html);

    const title = titleMatch ? decodeHtmlEntities(titleMatch[1]) : '2027梯子VPN 本地预览';
    const rawBody = bodyMatch ? bodyMatch[1] : html;
    pageMap[route] = { title, html: rawBody };
  }

  // 3. 收集离线检索索引与 XML/TXT 数据（供离线切换查看）
  const searchJsonPath = path.join(DIST_DIR, 'search-index.json');
  const searchIndexRaw = fs.existsSync(searchJsonPath)
    ? fs.readFileSync(searchJsonPath, 'utf8')
    : '[]';

  const xmlEndpoints = {};
  for (const name of ['sitemap.xml', 'feed.xml', 'robots.txt']) {
    const p = path.join(DIST_DIR, name);
    if (fs.existsSync(p)) {
      xmlEndpoints[`/${name}`] = fs.readFileSync(p, 'utf8');
    }
  }

  const routeList = Object.keys(pageMap).sort((a, b) => (a === '/' ? -1 : b === '/' ? 1 : a.localeCompare(b)));

  const outHtml = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${pageMap['/']?.title ?? '2027梯子VPN 本地离线预览'}</title>
  <style>${combinedCss}</style>
  <style>
    #tv-preview-bar {
      position: fixed;
      bottom: 14px;
      right: 14px;
      z-index: 9999;
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 12px;
      background: rgba(18, 21, 27, 0.94);
      border: 1px solid #7dc855;
      border-radius: 4px;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
      font-size: 12px;
      color: #e8edf5;
      backdrop-filter: blur(8px);
    }
    #tv-preview-bar select, #tv-preview-bar button {
      background: #222834;
      color: #e8edf5;
      border: 1px solid #434f66;
      border-radius: 3px;
      padding: 3px 8px;
      font-size: 12px;
      cursor: pointer;
    }
    #tv-preview-bar button:hover {
      border-color: #7dc855;
      color: #7dc855;
    }
    #tv-xml-modal {
      position: fixed;
      inset: 0;
      z-index: 10000;
      background: rgba(0, 0, 0, 0.72);
      display: none;
      align-items: center;
      justify-content: center;
      padding: 20px;
    }
    #tv-xml-modal.open {
      display: flex;
    }
    #tv-xml-box {
      width: min(920px, 100%);
      max-height: 82vh;
      display: flex;
      flex-direction: column;
      background: #1a1e27;
      border: 1px solid #434f66;
      border-radius: 4px;
      overflow: hidden;
    }
  </style>
</head>
<body class="bg-[#12151B] text-[#E8EDF5]">
  <div id="tv-app-mount"></div>

  <div id="tv-preview-bar" role="region" aria-label="本地离线预览控制条">
    <span style="color:#7dc855;font-weight:700;white-space:nowrap;">本地离线预览 (${routeList.length}页)</span>
    <button type="button" id="tv-prev-home" style="white-space:nowrap;">回到首页</button>
    <select id="tv-prev-select" aria-label="切换预览页面" style="max-width:260px;">
      ${routeList.map((r) => `<option value="${r}">${r} — ${pageMap[r].title.split('—')[0].trim().slice(0, 26)}</option>`).join('\n      ')}
    </select>
  </div>

  <div id="tv-xml-modal" role="dialog" aria-modal="true">
    <div id="tv-xml-box">
      <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 14px;border-bottom:1px solid #2e3646;background:#222834;">
        <span id="tv-xml-title" style="font-family:monospace;font-weight:700;color:#7dc855;"></span>
        <button type="button" id="tv-xml-close" style="background:#1a1e27;color:#e8edf5;border:1px solid #434f66;border-radius:3px;padding:3px 10px;cursor:pointer;">关闭</button>
      </div>
      <pre id="tv-xml-content" style="margin:0;padding:14px;overflow:auto;font-size:12px;line-height:1.5;color:#b6c0d1;white-space:pre-wrap;"></pre>
    </div>
  </div>

  <script>
    (function () {
      const PAGES = ${safeJsonEmbed(pageMap)};
      const XML_MAP = ${safeJsonEmbed(xmlEndpoints)};
      const SEARCH_DATA = ${searchIndexRaw};

      // 拦截 /search-index.json 的本地 fetch 请求
      const origFetch = window.fetch ? window.fetch.bind(window) : null;
      window.fetch = function (input, init) {
        const url = typeof input === 'string' ? input : (input && input.url) || '';
        if (url === '/search-index.json' || url.endsWith('/search-index.json')) {
          return Promise.resolve(new Response(JSON.stringify(SEARCH_DATA), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }));
        }
        return origFetch ? origFetch(input, init) : Promise.reject(new Error('Offline preview'));
      };

      const mount = document.getElementById('tv-app-mount');
      const selectEl = document.getElementById('tv-prev-select');
      const homeBtn = document.getElementById('tv-prev-home');
      const xmlModal = document.getElementById('tv-xml-modal');
      const xmlTitle = document.getElementById('tv-xml-title');
      const xmlContent = document.getElementById('tv-xml-content');
      const xmlClose = document.getElementById('tv-xml-close');

      let currentRoute = '/';

      function normalizeRoute(href) {
        if (!href) return '/';
        const clean = href.split('#')[0].split('?')[0];
        if (PAGES[clean]) return clean;
        if (!clean.endsWith('/') && PAGES[clean + '/']) return clean + '/';
        return null;
      }

      function executeInlineScripts(container) {
        const scripts = container.querySelectorAll('script');
        scripts.forEach((oldScript) => {
          const newScript = document.createElement('script');
          if (oldScript.type) newScript.type = oldScript.type;
          if (!oldScript.src && oldScript.type !== 'application/ld+json') {
            newScript.textContent = '(function(){' + oldScript.textContent + '})();';
            oldScript.parentNode.replaceChild(newScript, oldScript);
          }
        });
      }

      function renderRoute(route, hash) {
        const page = PAGES[route];
        if (!page) return;
        currentRoute = route;
        document.title = page.title;
        mount.innerHTML = page.html;
        if (selectEl) selectEl.value = route;
        executeInlineScripts(mount);
        if (hash) {
          const target = document.getElementById(hash.replace(/^#/, ''));
          if (target) {
            target.scrollIntoView({ behavior: 'smooth' });
            return;
          }
        }
        window.scrollTo({ top: 0, behavior: 'instant' });
      }

      document.addEventListener('click', (e) => {
        const a = e.target.closest('a');
        if (!a) return;
        const href = a.getAttribute('href');
        if (!href) return;

        // 外链正常在新标签打开
        if (/^https?:\\/\\//i.test(href) || a.getAttribute('target') === '_blank') {
          return;
        }

        // 页内锚点
        if (href.startsWith('#')) {
          e.preventDefault();
          const el = document.getElementById(href.slice(1));
          if (el) el.scrollIntoView({ behavior: 'smooth' });
          return;
        }

        // XML / TXT 端点弹窗预览
        const cleanPath = href.split('#')[0].split('?')[0];
        if (XML_MAP[cleanPath]) {
          e.preventDefault();
          xmlTitle.textContent = cleanPath;
          xmlContent.textContent = XML_MAP[cleanPath];
          xmlModal.classList.add('open');
          return;
        }

        const matched = normalizeRoute(href);
        if (matched) {
          e.preventDefault();
          const hashPart = href.includes('#') ? '#' + href.split('#')[1] : '';
          renderRoute(matched, hashPart);
        }
      });

      if (selectEl) {
        selectEl.addEventListener('change', (e) => {
          renderRoute(e.target.value, '');
        });
      }
      if (homeBtn) {
        homeBtn.addEventListener('click', () => {
          renderRoute('/', '');
        });
      }
      if (xmlClose) {
        xmlClose.addEventListener('click', () => {
          xmlModal.classList.remove('open');
        });
      }
      if (xmlModal) {
        xmlModal.addEventListener('click', (e) => {
          if (e.target === xmlModal) xmlModal.classList.remove('open');
        });
      }

      renderRoute('/', '');
    })();
  </script>
</body>
</html>
`;

  fs.writeFileSync(OUTPUT_FILE, outHtml, 'utf8');
  const sizeKb = Math.round(fs.statSync(OUTPUT_FILE).size / 1024);
  console.log(`[build-local-preview] 已生成全站单文件离线预览: ${OUTPUT_FILE} (${routeList.length} 页, ${sizeKb} KB)`);
}

main();
