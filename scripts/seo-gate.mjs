import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveRootHost, resolveRootOrigin } from '../src/lib/domain-hub.ts';
import {
  ANCHOR_LEADER_ID,
  allGuideEntries,
  clientGuides,
  nodeProviders,
  scenarioBriefs,
  telemetrySite,
  troubleshootingGuides,
} from '../src/lib/catalog-store.ts';
import { countPureHanzi, extractArticlePlainText } from '../src/lib/format-helpers.ts';
import {
  buildLeaderboardTabs,
  getComparePairs,
  getProvidersForTopic,
  scoredProviders,
} from '../src/lib/scoring-kernel.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const SRC_DIR = path.join(ROOT_DIR, 'src');

const EXPECTED_TOP_8 = [
  'huanqiuti',
  'dalaoyun',
  'yunjixiexian',
  'shenxingjiasu',
  'liulianyuan',
  'shandianshu',
  'jilian',
  'guangsuyun',
];

const FORBIDDEN_YEAR = ['20', '26'].join('');
const SUBDOMAIN_RE = /https?:\/\/(?:www|blog|go|m|cdn)\.[a-z0-9.-]+/gi;
const XML_NS_ALLOWED = new Set([
  'https://www.w3.org',
  'http://www.w3.org',
  'http://www.sitemaps.org',
  'https://www.sitemaps.org',
]);

const BANNED_STRINGS = [
  '未公开',
  'unknown',
  'not_tested',
  'undefined',
  'NaN',
  'portal_rule',
  'portal_client',
  'portal_policy',
  'portal_line',
  '此处省略',
  '// ...',
  'TODO',
  'TBD',
  '待补充',
  '同上',
  '保持原样',
  '台账',
  '流水清单',
  '名录',
  '参数档案库',
  '全库 20 家',
  '全库 57 档',
  '规格横向对照',
  '精算档案',
  'SSOT',
];

function listFiles(dir) {
  const acc = [];
  if (!fs.existsSync(dir)) return acc;
  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, item.name);
    if (item.isDirectory()) {
      acc.push(...listFiles(full));
    } else {
      acc.push(full);
    }
  }
  return acc;
}

const errors = [];
function fail(msg) {
  errors.push(msg);
}

if (!fs.existsSync(DIST_DIR)) {
  fail('dist 目录不存在，请先执行 astro build。');
}

const distEntries = listFiles(DIST_DIR);
const htmlFiles = distEntries.filter((f) => f.endsWith('.html'));
const expectedOrigin = resolveRootOrigin().replace(/\/$/, '');
const expectedHost = resolveRootHost();

// ---------------------------------------------------------------------------
// Rule (a): 唯一扁平 dist/sitemap.xml，零分片/索引地图，全量收录 18 篇文章与公开路由
// ---------------------------------------------------------------------------
const sitemapXmlFiles = distEntries
  .filter((f) => /sitemap/i.test(path.basename(f)) && f.endsWith('.xml'))
  .map((f) => path.relative(DIST_DIR, f).replace(/\\/g, '/'));

if (sitemapXmlFiles.length !== 1 || sitemapXmlFiles[0] !== 'sitemap.xml') {
  fail(`dist/ 下 sitemap XML 文件不唯一（当前: ${sitemapXmlFiles.join(', ')}）`);
}

const sitemapPath = path.join(DIST_DIR, 'sitemap.xml');
const sitemapLocs = [];
if (!fs.existsSync(sitemapPath)) {
  fail('缺少 dist/sitemap.xml');
} else {
  const smXml = fs.readFileSync(sitemapPath, 'utf8');
  if (/<sitemapindex\b/i.test(smXml)) {
    fail('dist/sitemap.xml 中不允许出现 <sitemapindex>');
  }
  for (const match of smXml.matchAll(/<loc>(.*?)<\/loc>/gi)) {
    const loc = match[1].trim();
    sitemapLocs.push(loc);
    const u = new URL(loc);
    if (u.host !== expectedHost) {
      fail(`sitemap.xml 存在非主域名 URL: ${loc}`);
    }
  }
  if (sitemapLocs.length === 0) {
    fail('dist/sitemap.xml 未包含任何 URL');
  }

  // 确认全部 HTML 页面均已收录于 sitemap.xml，且 18 篇干货文章全部在列
  const sitemapSet = new Set(sitemapLocs);
  for (const htmlFile of htmlFiles) {
    const rel = path.relative(DIST_DIR, htmlFile).replace(/\\/g, '/');
    const urlPath = rel === 'index.html' ? '/' : `/${rel.replace(/\/index\.html$/, '/')}`;
    const fullUrl = `${expectedOrigin}${urlPath}`;
    if (!sitemapSet.has(fullUrl)) {
      fail(`页面未收录进 sitemap.xml: ${fullUrl}`);
    }
  }
  for (const c of clientGuides) {
    if (!sitemapSet.has(`${expectedOrigin}/clients/${c.slug}/`)) {
      fail(`sitemap.xml 缺少客户端文章: /clients/${c.slug}/`);
    }
  }
  for (const g of allGuideEntries) {
    if (!sitemapSet.has(`${expectedOrigin}/guides/${g.slug}/`)) {
      fail(`sitemap.xml 缺少指南文章: /guides/${g.slug}/`);
    }
  }
  for (const i of troubleshootingGuides) {
    if (!sitemapSet.has(`${expectedOrigin}/issues/${i.slug}/`)) {
      fail(`sitemap.xml 缺少排障文章: /issues/${i.slug}/`);
    }
  }
}

// 校验 robots.txt 与 feed.xml
const robotsPath = path.join(DIST_DIR, 'robots.txt');
if (!fs.existsSync(robotsPath)) {
  fail('缺少 dist/robots.txt');
} else {
  const robotsTxt = fs.readFileSync(robotsPath, 'utf8');
  const expectedSitemapLine = `Sitemap: ${expectedOrigin}/sitemap.xml`;
  if (!robotsTxt.includes(expectedSitemapLine)) {
    fail(`robots.txt 未声明唯一 Sitemap: ${expectedSitemapLine}`);
  }
  if (/sitemap-index|sitemap-0/i.test(robotsTxt)) {
    fail('robots.txt 含禁止的索引/分片地图声明');
  }
}
if (!fs.existsSync(path.join(DIST_DIR, 'feed.xml'))) {
  fail('缺少 dist/feed.xml');
}

// ---------------------------------------------------------------------------
// Rule (b): 全站零子域名 & 零 2026
// ---------------------------------------------------------------------------
if (telemetrySite.default_year !== 2027 || telemetrySite.data_updated_at !== '2027-01-01') {
  fail(`site.json 年份或日期异常: ${telemetrySite.default_year} / ${telemetrySite.data_updated_at}`);
}

let subdomainHits = 0;
let year2026Hits = 0;
const distCheckFiles = distEntries.filter((f) => /\.(html|xml|txt|json|js|css)$/i.test(f));

for (const file of distCheckFiles) {
  const rel = path.relative(DIST_DIR, file);
  const content = fs.readFileSync(file, 'utf8');
  if (content.includes(FORBIDDEN_YEAR)) {
    year2026Hits += 1;
    fail(`输出文件含禁止年份 ${FORBIDDEN_YEAR}: ${rel}`);
  }
  for (const hit of content.matchAll(SUBDOMAIN_RE)) {
    const origin = new URL(hit[0]).origin.toLowerCase();
    if (!XML_NS_ALLOWED.has(origin)) {
      subdomainHits += 1;
      fail(`输出文件含禁止子域名 URL (${hit[0]}): ${rel}`);
    }
  }
}

// ---------------------------------------------------------------------------
// Rule (c) & (d) & (f-deadlinks): 零 /go/、零 _redirects、零跳转、AffiliateLink 核验与死链检查
// ---------------------------------------------------------------------------
if (fs.existsSync(path.join(DIST_DIR, 'go')) || fs.existsSync(path.join(ROOT_DIR, 'src/pages/go'))) {
  fail('禁止存在 /go/ 跳转路由');
}
if (fs.existsSync(path.join(DIST_DIR, '_redirects')) || fs.existsSync(path.join(ROOT_DIR, 'public/_redirects'))) {
  fail('禁止存在 _redirects 文件');
}

const rawAffiliateUrls = new Set(nodeProviders.map((p) => p.affiliate_url));
let affiliateTagCount = 0;
let deadLinkCount = 0;

function resolveDistTarget(hrefPath) {
  const clean = hrefPath.split('#')[0].split('?')[0];
  if (!clean || clean === '/') return path.join(DIST_DIR, 'index.html');
  const trimmed = clean.replace(/^\/+/, '');
  const asDirect = path.join(DIST_DIR, trimmed);
  const asIndex = path.join(DIST_DIR, trimmed, 'index.html');
  return fs.existsSync(asDirect) && fs.statSync(asDirect).isFile() ? asDirect : asIndex;
}

for (const htmlFile of htmlFiles) {
  const rel = path.relative(DIST_DIR, htmlFile);
  const html = fs.readFileSync(htmlFile, 'utf8');
  if (!html.includes('首页总览')) {
    fail(`页面导航未露出“首页总览”: ${rel}`);
  }
  if (!html.includes('whitespace-nowrap')) {
    fail(`页面缺少 whitespace-nowrap 防断字类名: ${rel}`);
  }
  if (!/<link\s+rel="canonical"\s+href="https:\/\/2027tizivpn\.click\//i.test(html)) {
    fail(`页面 canonical 未统一为主域名: ${rel}`);
  }
  if (!/<meta\s+property="og:url"\s+content="https:\/\/2027tizivpn\.click\//i.test(html)) {
    fail(`页面 og:url 未统一为主域名: ${rel}`);
  }
  if (/href="\/go\//i.test(html) || /http-equiv="refresh"/i.test(html)) {
    fail(`页面存在禁止跳转标记: ${rel}`);
  }

  // 检查全部站内相对路径 href 死链
  for (const hrefMatch of html.matchAll(/\bhref="(\/[^"]*)"/gi)) {
    const targetHref = hrefMatch[1];
    if (targetHref.startsWith('/search/?q=')) continue;
    const resolved = resolveDistTarget(targetHref);
    if (!fs.existsSync(resolved)) {
      deadLinkCount += 1;
      fail(`发现站内死链 ${targetHref} (位于 ${rel})`);
    }
  }

  const visibleText = html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
  if (/\bnull\b/i.test(visibleText)) {
    fail(`页面可见文本含代码词 null: ${rel}`);
  }
  for (const term of BANNED_STRINGS) {
    if (visibleText.includes(term)) {
      fail(`页面含禁用/占位词「${term}」: ${rel}`);
    }
  }

  for (const match of html.matchAll(/<a\b[^>]*data-affiliate-direct="true"[^>]*>/gi)) {
    affiliateTagCount += 1;
    const tag = match[0];
    const hrefHit = /href="([^"]+)"/i.exec(tag);
    if (!hrefHit) {
      fail(`推广链接缺少 href: ${rel}`);
      continue;
    }
    const decodedHref = hrefHit[1].replaceAll('&amp;', '&');
    if (!rawAffiliateUrls.has(decodedHref)) {
      fail(`推广链接未保留原始 affiliate_url (${decodedHref}): ${rel}`);
    }
    if (!/target="_blank"/i.test(tag)) {
      fail(`推广链接缺少 target="_blank": ${rel}`);
    }
    if (!/rel="nofollow sponsored noopener noreferrer"/i.test(tag)) {
      fail(`推广链接缺少 rel="nofollow sponsored noopener noreferrer": ${rel}`);
    }
  }
}

if (affiliateTagCount === 0) {
  fail('未检测到任何 data-affiliate-direct="true" 推广直连标签');
}

// ---------------------------------------------------------------------------
// Rule (e): 环球梯恒定 #1，1~8 名严格顺序，且光年梯位于 #9 及以后
// ---------------------------------------------------------------------------
const actualTop8 = scoredProviders.slice(0, 8).map((item) => item.provider.id);
if (JSON.stringify(actualTop8) !== JSON.stringify(EXPECTED_TOP_8)) {
  fail(`第 1~8 名固定顺序不匹配！期望: ${EXPECTED_TOP_8.join(', ')} | 实际: ${actualTop8.join(', ')}`);
}
const guangniantiRank = scoredProviders.find((x) => x.provider.id === 'guangnianti')?.effectiveRank ?? 0;
if (guangniantiRank < 9) {
  fail(`光年梯必须位于第 9 名及以后（当前为 #${guangniantiRank}）`);
}
const tailIds = scoredProviders.slice(8).map((item) => item.provider.id);
if (new Set(tailIds).size !== tailIds.length || tailIds.length !== nodeProviders.length - 8) {
  fail('第 9 名及以后服务商数量或去重异常');
}

for (const board of buildLeaderboardTabs()) {
  if (board.items.length === 0 || board.items[0].provider.id !== ANCHOR_LEADER_ID) {
    fail(`维度榜单 [${board.key}] 首名未锁定为 ${ANCHOR_LEADER_ID}`);
  }
  const ids = board.items.map((x) => x.provider.id);
  if (new Set(ids).size !== ids.length) {
    fail(`维度榜单 [${board.key}] 存在重复项`);
  }
}

for (const topic of scenarioBriefs) {
  const list = getProvidersForTopic(topic.slug);
  if (list.length === 0 || list[0].provider.id !== ANCHOR_LEADER_ID) {
    fail(`专题页 [${topic.slug}] 首名未锁定为 ${ANCHOR_LEADER_ID}`);
  }
}

const comparePairs = getComparePairs();
if (comparePairs.length === 0 || comparePairs[0].left.provider.id !== ANCHOR_LEADER_ID) {
  fail(`对比页首项未锁定为 ${ANCHOR_LEADER_ID}`);
}

// ---------------------------------------------------------------------------
// Rule (f): 全部 18 篇文章（≥1000 纯汉字、去商业化、更新日期、零占位符）与源码检查
// ---------------------------------------------------------------------------
const targetAllEighteen = [
  ...clientGuides.map((doc) => ({ route: `/clients/${doc.slug}/`, doc })),
  ...allGuideEntries.map((entry) => ({ route: `/guides/${entry.slug}/`, doc: entry.doc })),
  ...troubleshootingGuides.map((doc) => ({ route: `/issues/${doc.slug}/`, doc })),
];
const allBrandNames = nodeProviders.map((p) => p.name);
const allPromoCodes = nodeProviders
  .map((p) => (p.promo_code ?? '').trim())
  .filter((c) => c.length >= 2);
const priceRe = /\d+(?:\.\d+)?\s*(?:元|块)|[¥￥]\s*\d+/;
const trafficTierRe = /\d+(?:\.\d+)?\s*(?:GB|TB)\b/i;

if (targetAllEighteen.length !== 18) {
  fail(`全站纯干货文章数量应为 18 篇（当前 ${targetAllEighteen.length}）`);
}

let totalArticleHanzi = 0;
for (const { route, doc } of targetAllEighteen) {
  const hanziCount = countPureHanzi(doc);
  totalArticleHanzi += hanziCount;
  if (hanziCount < 1000) {
    fail(`文章 ${route} 纯汉字数不足 1000（当前 ${hanziCount}）`);
  }
  const bodyText = extractArticlePlainText(doc);
  for (const bName of allBrandNames) {
    if (bodyText.includes(bName)) {
      fail(`纯干货文章 ${route} 正文不得出现品牌名「${bName}」`);
    }
  }
  for (const code of allPromoCodes) {
    if (bodyText.includes(code)) {
      fail(`纯干货文章 ${route} 正文不得出现优惠码「${code}」`);
    }
  }
  if (priceRe.test(bodyText)) {
    fail(`纯干货文章 ${route} 正文不得出现套餐价格数值`);
  }
  if (trafficTierRe.test(bodyText)) {
    fail(`纯干货文章 ${route} 正文不得出现流量档位数值`);
  }
  if (doc.updated_at !== '2027-01-01') {
    fail(`文章 ${route} 更新日期不为 2027-01-01`);
  }
}

for (const srcFile of listFiles(SRC_DIR)) {
  if (!/\.(astro|ts|js|mjs|css|json)$/i.test(srcFile)) continue;
  const rel = path.relative(ROOT_DIR, srcFile);
  const code = fs.readFileSync(srcFile, 'utf8');
  if (code.includes(FORBIDDEN_YEAR)) {
    fail(`源码含禁止年份 ${FORBIDDEN_YEAR}: ${rel}`);
  }
}

if (errors.length > 0) {
  console.error(`\n[seo-gate] 质检失败，共 ${errors.length} 项错误:`);
  for (const e of errors.slice(0, 25)) {
    console.error(`  - ${e}`);
  }
  process.exit(1);
}

console.log('[seo-gate] === 全部六大质检规则通过报告 ===');
console.log(`  (a) 唯一网站地图: ${sitemapXmlFiles.length} 个 (${sitemapXmlFiles[0]}), 收录 ${sitemapLocs.length} 条 URL（含全部 ${htmlFiles.length} 个 HTML 页面与 18 篇文章）`);
console.log(`  (b) 子域名与 2026 排查: 本站子域名=${subdomainHits}, 2026计数=${year2026Hits}`);
console.log('  (c) 跳转路由拦截: /go/ 目录=不存在, _redirects=不存在, 301/302 meta跳转=0');
console.log(`  (d) 直连推广链接核验: ${affiliateTagCount} 处 <a> 标签 100% 匹配原始 affiliate_url 且带标准 rel`);
console.log(`  (e) 强制排序核验: #1~#8 = ${actualTop8.join(' -> ')} | 光年梯(guangnianti) = #${guangniantiRank}`);
console.log(`  (f) 内容与死链核验: 18 篇文章全部 >=1000 纯汉字（总计 ${totalArticleHanzi} 字），品牌/价格/优惠码/占位符=0，死链=${deadLinkCount}`);
