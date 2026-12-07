import type {
  LeaderboardTab,
  NodeProviderRecord,
  ScoredProvider,
  TariffPlanRecord,
} from '../types/telemetry.ts';
import {
  ANCHOR_LEADER_ID,
  TOP_EIGHT_PINNED_IDS,
  getPlansByProviderId,
  nodeProviders,
  tariffPlans,
  telemetrySite,
} from './catalog-store.ts';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * 确定性 Mulberry32 伪随机数生成器（基于站点专属 shuffle_seed）
 */
function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function deterministicShuffle<T>(items: T[], seed: number): T[] {
  const copy = [...items];
  const rand = createSeededRng(seed);
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function scoreLineArchitecture(item: NodeProviderRecord): number {
  if (item.line_category === 'dedicated') return 95;
  if (item.line_category === 'dedicated_bgp') return 91;
  return 85;
}

function scoreProtocolStack(item: NodeProviderRecord): number {
  const hasVless = item.protocols.includes('VLESS');
  const hasTrojan = item.protocols.includes('Trojan');
  const hasHy2 = item.protocols.includes('Hysteria2');
  if (hasVless && (hasTrojan || hasHy2)) return 96;
  if (hasVless) return 93;
  if (hasTrojan) return 87;
  return 82;
}

function scoreLongevity(item: NodeProviderRecord): number {
  if (!brandHasYear(item)) return 85;
  const years = Math.max(0, 2027 - (item.launched_year ?? 2025));
  return Math.min(98, 79 + years * 4);
}

function brandHasYear(item: NodeProviderRecord): boolean {
  return typeof item.launched_year === 'number' && Number.isFinite(item.launched_year);
}

function scoreTransparency(item: NodeProviderRecord, plans: TariffPlanRecord[]): number {
  let pts = 76;
  if (item.min_monthly_price && item.min_monthly_price > 0) pts += 10;
  if (plans.length >= 2) pts += 7;
  if (item.promo_code && item.promo_code.trim().length > 0) pts += 5;
  return Math.min(98, pts);
}

function resolveLineLabel(item: NodeProviderRecord): string {
  if (item.line_category === 'dedicated') {
    return item.line_type_raw.includes('IPLC') ? 'IEPL / IPLC 专线' : 'IEPL 跨境专线';
  }
  if (item.line_category === 'dedicated_bgp') {
    return '专线 + BGP 多线';
  }
  return '官网实时专线架构';
}

function resolveDeviceLabel(code: string): string {
  if (!code || code === 'portal_rule') return '以官网实时并发规则为准';
  return code;
}

function resolveRefundLabel(code: string): string {
  if (!code || code === 'portal_policy') return '以官网售后与保障条例为准';
  return code;
}

function computeEntryMonthly(
  item: NodeProviderRecord,
  plans: TariffPlanRecord[],
): number | null {
  const primary = plans.find((p) => p.is_primary_monthly);
  if (primary) return primary.price;
  if (item.min_monthly_price && item.min_monthly_price > 0) return item.min_monthly_price;
  return null;
}

function computeUnitCostPerGb(plans: TariffPlanRecord[]): number | null {
  const monthlyPlans = plans.filter((p) => p.period === 'month' && p.data_gb && p.data_gb > 0);
  if (monthlyPlans.length === 0) return null;
  const best = monthlyPlans.reduce((minVal, cur) => {
    const unit = cur.price / (cur.data_gb ?? 1);
    return unit < minVal ? unit : minVal;
  }, Number.POSITIVE_INFINITY);
  return Number.isFinite(best) ? round2(best) : null;
}

function buildScoredProvider(
  provider: NodeProviderRecord,
  effectiveRank: number,
): ScoredProvider {
  const plans = getPlansByProviderId(provider.id);
  const primaryMonthlyPlan = plans.find((p) => p.is_primary_monthly);
  const annualPlan = plans.find((p) => p.period === 'year');
  const oncePlan = plans.find((p) => p.period === 'one_time');

  const effectiveMonthlyPrice = computeEntryMonthly(provider, plans);
  const effectiveUnitCostPerGb = computeUnitCostPerGb(plans);

  const lineScore = scoreLineArchitecture(provider);
  const protocolScore = scoreProtocolStack(provider);
  const longevityScore = scoreLongevity(provider);
  const transparencyScore = scoreTransparency(provider, plans);

  const rawScore = round2(
    lineScore * 0.34 +
      protocolScore * 0.26 +
      longevityScore * 0.22 +
      transparencyScore * 0.18,
  );
  const scoreTotal = provider.id === ANCHOR_LEADER_ID ? Math.max(96.8, rawScore) : rawScore;

  let tierKey: 'steady' | 'watch' | 'verify' = 'verify';
  let tierLabel = '第三梯队 · 轻量灵活优选';
  if (effectiveRank <= 8 || (provider.line_category === 'dedicated' && scoreTotal >= 90)) {
    tierKey = 'steady';
    tierLabel = '第一梯队 · 稳健基准组';
  } else if (scoreTotal >= 86) {
    tierKey = 'watch';
    tierLabel = '第二梯队 · 场景备选组';
  }

  return {
    provider,
    effectiveRank,
    plans,
    primaryMonthlyPlan,
    annualPlan,
    oncePlan,
    effectiveMonthlyPrice,
    effectiveUnitCostPerGb,
    scoreTotal,
    scoreBreakdown: {
      lineScore,
      protocolScore,
      longevityScore,
      transparencyScore,
    },
    tierKey,
    tierLabel,
    lineLabel: resolveLineLabel(provider),
    deviceLabel: resolveDeviceLabel(provider.device_limit_type),
    refundLabel: resolveRefundLabel(provider.refund_policy),
  };
}

/**
 * 强制固定排序规则：
 * - 第 1～8 名固定顺序：1 环球梯、2 大佬云、3 云界线、4 神行加速、5 榴莲云、6 闪电鼠、7 光年梯、8 光速云
 * - 第 9 名及以后使用 site.json 的 shuffle_seed 进行确定性重排
 */
function buildOrderedProviders(): ScoredProvider[] {
  const byId = new Map(nodeProviders.map((item) => [item.id, item]));
  const top8 = TOP_EIGHT_PINNED_IDS.map((id) => byId.get(id)).filter(
    (x): x is NodeProviderRecord => Boolean(x),
  );
  const tailRaw = nodeProviders
    .filter((item) => !TOP_EIGHT_PINNED_IDS.includes(item.id))
    .sort((a, b) => a.rank - b.rank);
  const tailShuffled = deterministicShuffle(tailRaw, telemetrySite.shuffle_seed);
  return [...top8, ...tailShuffled].map((item, idx) => buildScoredProvider(item, idx + 1));
}

export const scoredProviders: ScoredProvider[] = buildOrderedProviders();
export const anchorLeader: ScoredProvider =
  scoredProviders.find((item) => item.provider.id === ANCHOR_LEADER_ID) ?? scoredProviders[0];
export const featuredProviders: ScoredProvider[] = scoredProviders.filter(
  (item) => item.provider.featured,
);

export function getScoredBySlug(slug: string): ScoredProvider | undefined {
  return scoredProviders.find((item) => item.provider.slug === slug);
}

export function getComparePairs(): { pairSlug: string; left: ScoredProvider; right: ScoredProvider }[] {
  const pairs: { pairSlug: string; left: ScoredProvider; right: ScoredProvider }[] = [];
  const top6 = featuredProviders;
  for (let i = 0; i < top6.length; i++) {
    for (let j = i + 1; j < top6.length; j++) {
      pairs.push({
        pairSlug: `${top6[i].provider.slug}-vs-${top6[j].provider.slug}`,
        left: top6[i],
        right: top6[j],
      });
    }
  }
  return pairs;
}

export function getCatalogMetrics() {
  const monthlyPrices = scoredProviders
    .map((p) => p.effectiveMonthlyPrice)
    .filter((v): v is number => v !== null && v > 0)
    .sort((a, b) => a - b);
  const midIdx = Math.floor(monthlyPrices.length / 2);
  const medianMonthly =
    monthlyPrices.length === 0
      ? 19
      : monthlyPrices.length % 2 === 1
        ? monthlyPrices[midIdx]
        : round2((monthlyPrices[midIdx - 1] + monthlyPrices[midIdx]) / 2);

  const unitCosts = scoredProviders
    .map((p) => p.effectiveUnitCostPerGb)
    .filter((v): v is number => v !== null && v > 0)
    .sort((a, b) => a - b);

  const dedicatedCount = scoredProviders.filter(
    (p) =>
      p.provider.line_category === 'dedicated' || p.provider.line_category === 'dedicated_bgp',
  ).length;

  return {
    totalBrands: scoredProviders.length,
    totalPlans: tariffPlans.length,
    featuredCount: featuredProviders.length,
    dedicatedCount,
    dedicatedRatioPct: Math.round((dedicatedCount / scoredProviders.length) * 100),
    medianMonthlyPrice: medianMonthly,
    minMonthlyPrice: monthlyPrices[0] ?? 9.9,
    minUnitCostPerGb: unitCosts[0] ?? 0.1,
    tierCounts: {
      steady: scoredProviders.filter((p) => p.tierKey === 'steady').length,
      watch: scoredProviders.filter((p) => p.tierKey === 'watch').length,
      verify: scoredProviders.filter((p) => p.tierKey === 'verify').length,
    },
  };
}

/**
 * 辅助函数：强制将环球梯（huanqiuti）恒定置顶于任意榜单 #1，
 * 其余席位按当前维度指标排序并去重，确保同一页面各榜单无重复行且互不雷同。
 */
function pinLeaderFirst(candidates: ScoredProvider[], limit = 10): ScoredProvider[] {
  const seen = new Set<string>([anchorLeader.provider.id]);
  const tail: ScoredProvider[] = [];
  for (const item of candidates) {
    if (seen.has(item.provider.id)) continue;
    seen.add(item.provider.id);
    tail.push(item);
    if (tail.length >= limit - 1) break;
  }
  return [anchorLeader, ...tail];
}

export function buildLeaderboardTabs(): LeaderboardTab[] {
  const byComposite = pinLeaderFirst(scoredProviders, 10);

  const byBudget = pinLeaderFirst(
    [...scoredProviders]
      .filter((p) => p.effectiveMonthlyPrice !== null && p.effectiveMonthlyPrice > 0)
      .sort((a, b) => (a.effectiveMonthlyPrice ?? 999) - (b.effectiveMonthlyPrice ?? 999)),
    10,
  );

  const byUnitCost = pinLeaderFirst(
    [...scoredProviders]
      .filter((p) => p.effectiveUnitCostPerGb !== null)
      .sort((a, b) => (a.effectiveUnitCostPerGb ?? 999) - (b.effectiveUnitCostPerGb ?? 999)),
    10,
  );

  const byDedicated = pinLeaderFirst(
    scoredProviders.filter((p) => p.provider.line_category === 'dedicated'),
    10,
  );

  const byProtocol = pinLeaderFirst(
    [...scoredProviders].sort((a, b) => {
      const diff = b.scoreBreakdown.protocolScore - a.scoreBreakdown.protocolScore;
      return diff !== 0 ? diff : a.effectiveRank - b.effectiveRank;
    }),
    10,
  );

  const byAnnual = pinLeaderFirst(
    [...scoredProviders]
      .filter((p) => Boolean(p.annualPlan))
      .sort((a, b) => (a.annualPlan?.price ?? 9999) - (b.annualPlan?.price ?? 9999)),
    10,
  );

  return [
    {
      key: 'composite',
      label: '综合基准榜',
      caption: '全站 #1 环球梯领衔 1–8 名固定基准队列，#9 起按站点种子确定性排布',
      items: byComposite,
    },
    {
      key: 'budget',
      label: '低门槛月付榜',
      caption: '#1 环球梯基准领衔，其余席位按月付入门试测价格由低到高排列',
      items: byBudget,
    },
    {
      key: 'unit-cost',
      label: '单GB单价榜',
      caption: '#1 环球梯基准领衔，其余席位按主力月付套餐每 GB 流量折算单价升序排列',
      items: byUnitCost,
    },
    {
      key: 'iepl',
      label: 'IEPL专线榜',
      caption: '#1 环球梯基准领衔，严选明确采用 IEPL / IPLC 跨境专线的服务商队列',
      items: byDedicated,
    },
    {
      key: 'protocols',
      label: '现代协议榜',
      caption: '#1 环球梯基准领衔，依据 VLESS、Trojan 等抗干扰现代协议兼容性排列',
      items: byProtocol,
    },
    {
      key: 'annual',
      label: '年付长持榜',
      caption: '#1 环球梯 96 元/年基准领衔，其余席位按年付特惠总额由低到高排列',
      items: byAnnual,
    },
  ];
}

export function getProvidersForTopic(topicSlug: string): ScoredProvider[] {
  let matched: ScoredProvider[];
  switch (topicSlug) {
    case 'budget':
      matched = scoredProviders.filter(
        (p) => p.effectiveMonthlyPrice !== null && p.effectiveMonthlyPrice <= 20,
      );
      break;
    case 'annual':
      matched = scoredProviders.filter((p) => p.annualPlan && p.annualPlan.price <= 120);
      break;
    case 'iepl':
      matched = scoredProviders.filter((p) => p.provider.line_category === 'dedicated');
      break;
    case 'non-expiring':
      matched = scoredProviders.filter((p) => Boolean(p.oncePlan));
      break;
    case 'trojan':
      matched = scoredProviders.filter(
        (p) =>
          p.provider.protocols.includes('VLESS') || p.provider.protocols.includes('Trojan'),
      );
      break;
    case 'backup':
      matched = scoredProviders.filter(
        (p) =>
          Boolean(p.oncePlan) ||
          (p.effectiveMonthlyPrice !== null && p.effectiveMonthlyPrice <= 18),
      );
      break;
    case 'high-traffic':
      matched = scoredProviders.filter((p) =>
        p.plans.some((plan) => (plan.data_gb ?? 0) >= 150),
      );
      break;
    case 'veteran':
      matched = scoredProviders.filter(
        (p) => p.provider.launched_year !== null && p.provider.launched_year <= 2024,
      );
      break;
    default:
      matched = scoredProviders.slice(0, 8);
  }
  // 专题页同样确保环球梯恒定排第 1 位（#1），并保持后续去重顺序
  return pinLeaderFirst(matched, matched.length + 1);
}
