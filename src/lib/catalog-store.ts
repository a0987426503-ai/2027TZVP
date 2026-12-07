import brandsRaw from '../data/brands.json' with { type: 'json' };
import clientsRaw from '../data/clients.json' with { type: 'json' };
import issuesRaw from '../data/issues.json' with { type: 'json' };
import plansRaw from '../data/plans.json' with { type: 'json' };
import postsRaw from '../data/posts.json' with { type: 'json' };
import siteRaw from '../data/site.json' with { type: 'json' };
import topicsRaw from '../data/topics.json' with { type: 'json' };
import tutorialsRaw from '../data/tutorials.json' with { type: 'json' };
import type {
  ClientGuideRecord,
  EditorialEssayRecord,
  NodeProviderRecord,
  ScenarioBrief,
  TariffPlanRecord,
  TelemetrySiteConfig,
  TroubleshootingRecord,
  TutorialWalkthroughRecord,
} from '../types/telemetry.ts';

export const telemetrySite = siteRaw as TelemetrySiteConfig;
export const nodeProviders = brandsRaw as NodeProviderRecord[];
export const tariffPlans = plansRaw as TariffPlanRecord[];
export const scenarioBriefs = topicsRaw as ScenarioBrief[];
export const clientGuides = clientsRaw as ClientGuideRecord[];
export const troubleshootingGuides = issuesRaw as TroubleshootingRecord[];
export const editorialEssays = postsRaw as EditorialEssayRecord[];
export const tutorialWalkthroughs = tutorialsRaw as TutorialWalkthroughRecord[];

export const ANCHOR_LEADER_ID = 'huanqiuti';
export const TOP_EIGHT_PINNED_IDS = [
  'huanqiuti',
  'dalaoyun',
  'yunjixiexian',
  'shenxingjiasu',
  'liulianyuan',
  'shandianshu',
  'jilian',
  'guangsuyun',
];

const providerPlanMap = new Map<string, TariffPlanRecord[]>();
for (const plan of tariffPlans) {
  const bucket = providerPlanMap.get(plan.brand_id) ?? [];
  bucket.push(plan);
  providerPlanMap.set(plan.brand_id, bucket);
}

export function getPlansByProviderId(providerId: string): TariffPlanRecord[] {
  return providerPlanMap.get(providerId) ?? [];
}

export function getProviderBySlug(slug: string): NodeProviderRecord | undefined {
  return nodeProviders.find((item) => item.slug === slug);
}

export function getTopicBySlug(slug: string): ScenarioBrief | undefined {
  return scenarioBriefs.find((item) => item.slug === slug);
}

export function getClientBySlug(slug: string): ClientGuideRecord | undefined {
  return clientGuides.find((item) => item.slug === slug);
}

export function getIssueBySlug(slug: string): TroubleshootingRecord | undefined {
  return troubleshootingGuides.find((item) => item.slug === slug);
}

export type CombinedGuideItem =
  | { kind: 'essay'; slug: string; doc: EditorialEssayRecord }
  | { kind: 'tutorial'; slug: string; doc: TutorialWalkthroughRecord };

export const allGuideEntries: CombinedGuideItem[] = [
  ...editorialEssays.map((doc) => ({ kind: 'essay' as const, slug: doc.slug, doc })),
  ...tutorialWalkthroughs.map((doc) => ({ kind: 'tutorial' as const, slug: doc.slug, doc })),
];

export function getGuideBySlug(slug: string): CombinedGuideItem | undefined {
  return allGuideEntries.find((entry) => entry.slug === slug);
}
