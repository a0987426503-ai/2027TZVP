export interface TelemetrySiteConfig {
  site_id: string;
  site_name: string;
  site_tagline: string;
  domain: string;
  base_url: string;
  language: string;
  default_year: number;
  data_updated_at: string;
  shuffle_seed: number;
  telemetry_meta: {
    status_badge: string;
    nav_home_label: string;
    benchmark_title: string;
    benchmark_subtitle: string;
    disclosure_heading: string;
  };
  disclosure: {
    neutrality_statement: string;
    affiliate_disclosure: string;
    methodology_note: string;
    no_fabrication_policy: string;
    footer_disclaimer: string;
  };
}

export interface NodeProviderRecord {
  id: string;
  slug: string;
  rank: number;
  name: string;
  featured: boolean;
  featured_order: number | null;
  affiliate_url: string;
  promo_code: string | null;
  launched_year: number | null;
  min_monthly_price: number | null;
  plans_summary: string;
  line_type_raw: string;
  line_category: 'dedicated' | 'dedicated_bgp' | 'live_dedicated';
  protocols_raw: string;
  protocols: string[];
  device_limit_type: string;
  client_support: string;
  refund_policy: string;
  data_updated_at: string;
  highlight_summary: string;
}

export interface TariffPlanRecord {
  id: string;
  brand_id: string;
  name: string;
  period: 'month' | 'quarter' | 'half_year' | 'year' | 'one_time';
  price: number;
  currency: string;
  data_gb: number | null;
  data_period: 'monthly_reset' | 'lifetime_quota' | 'annual_total';
  is_primary_monthly: boolean;
  note: string;
}

export interface ScoredProvider {
  provider: NodeProviderRecord;
  effectiveRank: number;
  plans: TariffPlanRecord[];
  primaryMonthlyPlan?: TariffPlanRecord;
  annualPlan?: TariffPlanRecord;
  oncePlan?: TariffPlanRecord;
  effectiveMonthlyPrice: number | null;
  effectiveUnitCostPerGb: number | null;
  scoreTotal: number;
  scoreBreakdown: {
    lineScore: number;
    protocolScore: number;
    longevityScore: number;
    transparencyScore: number;
  };
  tierKey: 'steady' | 'watch' | 'verify';
  tierLabel: string;
  lineLabel: string;
  deviceLabel: string;
  refundLabel: string;
}

export interface ScenarioBrief {
  id: string;
  slug: string;
  title: string;
  keyword_level: number;
  target_keywords: string[];
  summary: string;
  updated_at: string;
}

export interface ContentTableBlock {
  caption?: string;
  headers: string[];
  rows: string[][];
}

export interface ContentSectionBlock {
  heading: string;
  paragraphs: string[];
  bullets?: string[];
  table?: ContentTableBlock;
}

export interface ClientGuideRecord {
  id: string;
  slug: string;
  name: string;
  title: string;
  aliases: string[];
  platforms: string[];
  supported_protocols: string[];
  target_keywords: string[];
  summary: string;
  core_takeaway: string;
  sections: ContentSectionBlock[];
  faq?: { q: string; a: string }[];
  related_brand_slugs?: string[];
  updated_at: string;
}

export interface TroubleshootingRecord {
  id: string;
  slug: string;
  title: string;
  category: string;
  target_keywords: string[];
  summary: string;
  core_takeaway: string;
  sections: ContentSectionBlock[];
  faq?: { q: string; a: string }[];
  related_clients?: string[];
  updated_at: string;
}

export interface EditorialEssayRecord {
  id: string;
  slug: string;
  title: string;
  keyword_level: number;
  category: string;
  target_keywords: string[];
  status: string;
  summary: string;
  core_takeaway: string;
  sections: ContentSectionBlock[];
  faq?: { q: string; a: string }[];
  related_brand_slugs?: string[];
  updated_at: string;
}

export interface TutorialWalkthroughRecord {
  id: string;
  slug: string;
  title: string;
  client_slug: string;
  keyword_level: number;
  target_keywords: string[];
  difficulty: string;
  status: string;
  summary: string;
  core_takeaway: string;
  sections: ContentSectionBlock[];
  faq?: { q: string; a: string }[];
  related_brand_slugs?: string[];
  updated_at: string;
}

export interface LeaderboardTab {
  key: string;
  label: string;
  caption: string;
  items: ScoredProvider[];
}
