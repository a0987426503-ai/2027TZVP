import { renderSingleFlatSitemap } from '../lib/xml-feed-builder.ts';

export function GET() {
  return renderSingleFlatSitemap();
}
