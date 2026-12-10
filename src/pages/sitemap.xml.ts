import { SITE_URL, LOCALES } from '../config/siteConfig';
import { getLocalizedPath } from '../i18n/index';

const ROUTES = [
  '/',
  '/fomc/2026-12',
  '/bond/tlt',
  '/bond/ief',
  '/bond/agg',
  '/brief/2026-12-10',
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
      const path = getLocalizedPath(route, locale);
      const loc = escapeXml(new URL(path, SITE_URL).toString());
      const alternates = LOCALES.map((alt) => {
        const href = escapeXml(new URL(getLocalizedPath(route, alt), SITE_URL).toString());
        return `<xhtml:link rel="alternate" hreflang="${alt}" href="${href}"/>`;
      }).join('');
      const xDefault = escapeXml(new URL(getLocalizedPath(route, 'en'), SITE_URL).toString());
      urls.push(
        `<url><loc>${loc}</loc>${alternates}<xhtml:link rel="alternate" hreflang="x-default" href="${xDefault}"/></url>`,
      );
    }
  }
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join('\n')}\n</urlset>\n`;
  return new Response(xml, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
}
