import { SITE_URL, LOCALES } from '../config/siteConfig';
import { getLocalizedPath } from '../i18n/index';
import snapshot from '../config/macroSnapshots/latest.json';
import brief from '../config/macroSnapshots/latestBrief.json';

// Routes derive from the committed snapshots so the sitemap never advertises
// archive URLs (FOMC month / brief date) that the build no longer generates.
const FOMC_YM = snapshot.asOfDate.slice(0, 7);
const BRIEF_DATE = brief.updatedAt.slice(0, 10);

const ROUTES: Array<{ path: string; lastmod: string }> = [
  { path: '/', lastmod: snapshot.asOfDate },
  { path: `/fomc/${FOMC_YM}`, lastmod: snapshot.asOfDate },
  { path: '/bond/tlt', lastmod: snapshot.asOfDate },
  { path: '/bond/ief', lastmod: snapshot.asOfDate },
  { path: '/bond/agg', lastmod: snapshot.asOfDate },
  { path: `/brief/${BRIEF_DATE}`, lastmod: BRIEF_DATE },
];

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export async function GET() {
  const urls: string[] = [];
  for (const route of ROUTES) {
    for (const locale of LOCALES) {
      const path = getLocalizedPath(route.path, locale);
      const loc = escapeXml(new URL(path, SITE_URL).toString());
      const alternates = LOCALES.map((alt) => {
        const href = escapeXml(new URL(getLocalizedPath(route.path, alt), SITE_URL).toString());
        return `<xhtml:link rel="alternate" hreflang="${alt}" href="${href}"/>`;
      }).join('');
      const xDefault = escapeXml(new URL(getLocalizedPath(route.path, 'en'), SITE_URL).toString());
      urls.push(
        `<url><loc>${loc}</loc><lastmod>${route.lastmod}</lastmod>${alternates}<xhtml:link rel="alternate" hreflang="x-default" href="${xDefault}"/></url>`,
      );
    }
  }
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join('\n')}\n</urlset>\n`;
  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600, s-maxage=86400',
    },
  });
}
