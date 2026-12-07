import { renderRssFeedXml } from '../lib/xml-feed-builder.ts';

export function GET() {
  return renderRssFeedXml();
}
