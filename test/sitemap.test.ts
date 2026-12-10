import { describe, expect, it } from 'vitest';
import { GET } from '../src/pages/sitemap.xml';
import latest from '../src/config/macroSnapshots/latest.json';
import latestBrief from '../src/config/macroSnapshots/latestBrief.json';

describe('sitemap.xml endpoint', () => {
  it('returns XML with cache header and one entry per route × locale', async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/xml');
    expect(res.headers.get('cache-control')).toContain('max-age=3600');

    const xml = await res.text();
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    // 6 routes × 2 locales
    expect(xml.match(/<url>/g)).toHaveLength(12);
    expect(xml).toContain('hreflang="x-default"');
    expect(xml).toContain('https://dotway.yunyun.page/ko/bond/tlt');
    expect(xml).toContain('<lastmod>');
  });

  it('archive URLs derive from committed snapshots, not hard-coded dates', async () => {
    const xml = await (await GET()).text();
    const ym = latest.asOfDate.slice(0, 7);
    const briefDate = latestBrief.updatedAt.slice(0, 10);
    expect(xml).toContain(`https://dotway.yunyun.page/fomc/${ym}`);
    expect(xml).toContain(`https://dotway.yunyun.page/ko/fomc/${ym}`);
    expect(xml).toContain(`https://dotway.yunyun.page/brief/${briefDate}`);
    expect(xml).toContain(`<lastmod>${briefDate}</lastmod>`);
  });
});
