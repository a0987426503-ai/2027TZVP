import siteMeta from '../data/site.json' with { type: 'json' };

/**
 * 全站单处主域名配置中枢（严格零子域名）
 * 1. 优先读取环境变量 SITE_URL / SITE_DOMAIN；
 * 2. 回退读取 src/data/site.json 的 base_url / domain；
 * 3. 无正式域名时安全落回默认主域名，保证本地构建与 Cloudflare Worker 编译零报错。
 */
export const FALLBACK_ROOT_ORIGIN = 'https://2027tizivpn.click';

const FORBIDDEN_SUBDOMAIN_RE = /^(?:www|blog|go|m|cdn)\./i;

export function sanitizeRootOrigin(candidate: string | undefined | null): string | null {
  if (typeof candidate !== 'string') return null;
  const cleaned = candidate.trim();
  if (!cleaned) return null;
  const full = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
  try {
    const parsed = new URL(full);
    if (FORBIDDEN_SUBDOMAIN_RE.test(parsed.hostname)) {
      throw new Error(`禁止使用子域名（仅允许主域名）: ${parsed.hostname}`);
    }
    return parsed.origin;
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('禁止使用子域名')) {
      throw err;
    }
    return null;
  }
}

export function resolveRootOrigin(): string {
  const fromEnv =
    sanitizeRootOrigin(process.env.SITE_URL) ??
    sanitizeRootOrigin(process.env.SITE_DOMAIN);
  if (fromEnv) return fromEnv;

  const cfg = siteMeta as { base_url?: string; domain?: string };
  return (
    sanitizeRootOrigin(cfg.base_url) ??
    sanitizeRootOrigin(cfg.domain) ??
    FALLBACK_ROOT_ORIGIN
  );
}

export function resolveRootHost(): string {
  return new URL(resolveRootOrigin()).host;
}
