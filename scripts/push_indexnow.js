import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveRootOrigin, sanitizeRootOrigin } from '../src/lib/domain-hub.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

function parseCliArgs(argv) {
  const out = {};
  for (const arg of argv) {
    if (!arg.startsWith('--')) continue;
    const eq = arg.indexOf('=');
    if (eq !== -1) {
      out[arg.slice(2, eq)] = arg.slice(eq + 1);
    } else {
      out[arg.slice(2)] = 'true';
    }
  }
  return out;
}

function loadVerificationKey() {
  if (!fs.existsSync(PUBLIC_DIR)) return '';
  const txt = fs.readdirSync(PUBLIC_DIR).find((f) => /^[0-9a-f]{32}\.txt$/i.test(f));
  return txt ? fs.readFileSync(path.join(PUBLIC_DIR, txt), 'utf8').trim() : '';
}

function readFlatSitemapUrls(targetOrigin) {
  const buildOrigin = resolveRootOrigin().replace(/\/$/, '');
  const cleanTarget = targetOrigin.replace(/\/$/, '');
  const sitemapFile = path.join(DIST_DIR, 'sitemap.xml');

  if (!fs.existsSync(sitemapFile)) {
    throw new Error(`未找到 ${sitemapFile}，请先运行 npm run build。`);
  }

  const xml = fs.readFileSync(sitemapFile, 'utf8');
  if (/<sitemapindex\b/i.test(xml)) {
    throw new Error('检测到禁止的 <sitemapindex>，全站仅允许唯一扁平 /sitemap.xml。');
  }

  const urlSet = new Set();
  for (const match of xml.matchAll(/<url\b[^>]*>([\s\S]*?)<\/url>/gi)) {
    const loc = /<loc>(.*?)<\/loc>/i.exec(match[1]);
    if (!loc) continue;
    const raw = loc[1].trim();
    if (!raw || raw.endsWith('.xml')) continue;
    urlSet.add(raw.startsWith(buildOrigin) ? `${cleanTarget}${raw.slice(buildOrigin.length)}` : raw);
  }

  if (urlSet.size === 0) {
    throw new Error('sitemap.xml 未解析出任何有效 URL。');
  }
  return [...urlSet];
}

async function run() {
  const flags = parseCliArgs(process.argv.slice(2));
  const dryRun = flags['dry-run'] === 'true';

  const key = flags.key ?? process.env.INDEXNOW_KEY ?? loadVerificationKey();
  const cliOrigin =
    sanitizeRootOrigin(flags['base-url']) ??
    sanitizeRootOrigin(flags.host) ??
    sanitizeRootOrigin(flags.domain);
  const envOrigin =
    sanitizeRootOrigin(process.env.SITE_URL) ??
    sanitizeRootOrigin(process.env.SITE_DOMAIN);
  const targetOrigin = cliOrigin ?? envOrigin ?? resolveRootOrigin();

  if (!key) {
    throw new Error('未找到 IndexNow 密钥文件或 INDEXNOW_KEY。');
  }

  const targetHost = new URL(targetOrigin).host;
  const keyLocation = `${targetOrigin.replace(/\/$/, '')}/${key}.txt`;
  const urlList = readFlatSitemapUrls(targetOrigin);

  const payload = {
    host: targetHost,
    key,
    keyLocation,
    urlList,
  };

  if (dryRun) {
    console.log('[push_indexnow] dry-run 模式：');
    console.log(JSON.stringify({ host: targetHost, keyLocation, count: urlList.length, sample: urlList.slice(0, 5) }, null, 2));
    return;
  }

  const res = await fetch('https://api.indexnow.org/indexnow', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`IndexNow 推送失败 (${res.status}): ${errText}`);
  }

  console.log(`[push_indexnow] 推送成功 (${res.status})，共提交 ${urlList.length} 条 URL 至 ${targetHost}`);
}

run().catch((err) => {
  console.error('[push_indexnow] ERROR:', err.message);
  process.exit(1);
});
