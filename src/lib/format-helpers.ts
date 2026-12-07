import type {
  ClientGuideRecord,
  EditorialEssayRecord,
  TroubleshootingRecord,
  TutorialWalkthroughRecord,
} from '../types/telemetry.ts';

export function formatCny(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value) || value <= 0) {
    return '以官网最新标价为准';
  }
  const fixed = Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/\.00$/, '');
  return `${fixed} 元`;
}

export function formatPerGb(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value) || value <= 0) {
    return '官网实时核对';
  }
  return `${value.toFixed(2)} 元/GB`;
}

export function extractArticlePlainText(
  doc:
    | EditorialEssayRecord
    | TutorialWalkthroughRecord
    | ClientGuideRecord
    | TroubleshootingRecord,
): string {
  const parts: string[] = [doc.title, doc.summary, doc.core_takeaway];
  for (const sec of doc.sections) {
    parts.push(sec.heading, ...sec.paragraphs, ...(sec.bullets ?? []));
    if (sec.table) {
      if (sec.table.caption) parts.push(sec.table.caption);
      parts.push(...sec.table.headers, ...sec.table.rows.flat());
    }
  }
  for (const item of doc.faq ?? []) {
    parts.push(item.q, item.a);
  }
  return parts.join('\n');
}

export function countPureHanzi(
  doc:
    | EditorialEssayRecord
    | TutorialWalkthroughRecord
    | ClientGuideRecord
    | TroubleshootingRecord,
): number {
  const text = extractArticlePlainText(doc);
  return (text.match(/[\u4e00-\u9fff]/g) ?? []).length;
}

export function countArticleCharacters(
  doc:
    | EditorialEssayRecord
    | TutorialWalkthroughRecord
    | ClientGuideRecord
    | TroubleshootingRecord,
): number {
  return countPureHanzi(doc);
}

export function estimateReadingMins(chars: number): number {
  return Math.max(3, Math.ceil(chars / 420));
}

export function translatePeriod(
  period: 'month' | 'quarter' | 'half_year' | 'year' | 'one_time',
): string {
  const dict: Record<string, string> = {
    month: '月付',
    quarter: '季付',
    half_year: '半年付',
    year: '年付',
    one_time: '不限时流量包',
  };
  return dict[period] ?? '标准周期';
}

export function translateDataReset(
  dataPeriod: 'monthly_reset' | 'lifetime_quota' | 'annual_total',
): string {
  if (dataPeriod === 'monthly_reset') return '按月重置配额';
  if (dataPeriod === 'annual_total') return '整年共享配额';
  return '一次性不限时总额';
}
