import { describe, expect, it } from 'vitest';
import en from '../src/i18n/locales/en.json';
import ko from '../src/i18n/locales/ko.json';
import { buildFaqJsonLd, getDictionary, getLocalizedPath } from '../src/i18n/index';
import { SITE_URL } from '../src/config/siteConfig';

function collectKeys(obj: unknown, prefix = '', out = new Set<string>()): Set<string> {
  if (Array.isArray(obj)) {
    obj.forEach((v, i) => collectKeys(v, `${prefix}[${i}]`, out));
  } else if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) collectKeys(v, prefix ? `${prefix}.${k}` : k, out);
  } else {
    out.add(prefix);
  }
  return out;
}

describe('TC-13 i18n key parity and localized paths', () => {
  it('en and ko have identical key sets', () => {
    expect(collectKeys(ko)).toEqual(collectKeys(en));
  });

  it('root en maps to /ko/ and back', () => {
    expect(getLocalizedPath('/', 'ko')).toBe('/ko/');
    expect(getLocalizedPath('/ko/', 'en')).toBe('/');
    expect(getLocalizedPath('/fomc/2026-12', 'ko')).toBe('/ko/fomc/2026-12');
    expect(getLocalizedPath('/ko/bond/tlt', 'en')).toBe('/bond/tlt');
  });

  it('canonical base is dotway.yunyun.page', () => {
    expect(SITE_URL).toBe('https://dotway.yunyun.page');
    expect(new URL('/', SITE_URL).toString()).toBe('https://dotway.yunyun.page/');
    expect(new URL('/ko/', SITE_URL).toString()).toBe('https://dotway.yunyun.page/ko/');
  });

  it('FAQ JSON-LD is built per locale with 4 questions', () => {
    const enLd = buildFaqJsonLd('en', getDictionary('en')) as { mainEntity: unknown[] };
    const koLd = buildFaqJsonLd('ko', getDictionary('ko')) as { mainEntity: unknown[] };
    expect(enLd.mainEntity).toHaveLength(4);
    expect(koLd.mainEntity).toHaveLength(4);
    expect(JSON.stringify(enLd)).not.toBe(JSON.stringify(koLd));
  });
});
