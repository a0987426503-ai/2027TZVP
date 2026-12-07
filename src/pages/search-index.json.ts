import {
  allGuideEntries,
  clientGuides,
  scenarioBriefs,
  troubleshootingGuides,
} from '../lib/catalog-store.ts';
import { formatCny } from '../lib/format-helpers.ts';
import { scoredProviders } from '../lib/scoring-kernel.ts';

export function GET() {
  const records = [
    ...scoredProviders.map((item) => ({
      type: '服务商评测',
      title: `${item.provider.name}（#${item.effectiveRank}）`,
      url: `/reviews/${item.provider.slug}/`,
      meta: `${item.lineLabel} · 月付 ${formatCny(item.effectiveMonthlyPrice)} · ${item.provider.protocols.join('/')}`,
      text: `${item.provider.name} ${item.provider.plans_summary} ${item.provider.highlight_summary}`,
    })),
    ...scenarioBriefs.map((t) => ({
      type: '场景专题',
      title: t.title,
      url: `/recommend/${t.slug}/`,
      meta: t.target_keywords.join(' · '),
      text: `${t.title} ${t.summary} ${t.target_keywords.join(' ')}`,
    })),
    ...clientGuides.map((c) => ({
      type: '客户端指南',
      title: c.title,
      url: `/clients/${c.slug}/`,
      meta: c.platforms.join(' / '),
      text: `${c.name} ${c.title} ${c.summary}`,
    })),
    ...allGuideEntries.map((g) => ({
      type: '技术指南',
      title: g.doc.title,
      url: `/guides/${g.slug}/`,
      meta: g.doc.target_keywords.slice(0, 3).join(' · '),
      text: `${g.doc.title} ${g.doc.summary}`,
    })),
    ...troubleshootingGuides.map((i) => ({
      type: '排障手册',
      title: i.title,
      url: `/issues/${i.slug}/`,
      meta: i.category,
      text: `${i.title} ${i.summary}`,
    })),
  ];

  return new Response(JSON.stringify(records, null, 2), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}
