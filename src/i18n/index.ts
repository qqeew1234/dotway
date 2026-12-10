import type { Locale } from '../config/siteConfig';
import en from './locales/en.json';
import ko from './locales/ko.json';
import type { TranslationDictionary } from './types';

export type { Locale };
export type { TranslationDictionary } from './types';

const dictionaries: Record<Locale, TranslationDictionary> = {
  en: en as TranslationDictionary,
  ko: ko as TranslationDictionary,
};

export function getDictionary(locale: Locale): TranslationDictionary {
  return dictionaries[locale];
}

export function t(
  locale: Locale,
  template: string,
  params: Record<string, string | number> = {},
): string {
  let out = template;
  for (const [key, value] of Object.entries(params)) {
    out = out.split(`{${key}}`).join(String(value));
  }
  void locale;
  return out;
}

export function getLocalizedPath(path: string, locale: Locale): string {
  const clean = path.startsWith('/') ? path : `/${path}`;
  if (locale === 'en') {
    return clean === '/ko' || clean === '/ko/' ? '/' : clean.replace(/^\/ko(?=\/|$)/, '') || '/';
  }
  if (clean === '/') return '/ko/';
  if (clean === '/ko' || clean === '/ko/') return '/ko/';
  return `/ko${clean.startsWith('/') ? '' : '/'}${clean}`;
}

export function formatUsd(value: number, locale: Locale): string {
  return new Intl.NumberFormat(locale === 'ko' ? 'ko-KR' : 'en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatPct(value: number, digits = 2): string {
  return `${value.toFixed(digits)}%`;
}

export function formatSignedPct(value: number, digits = 0): string {
  const sign = value > 0 ? '+' : value < 0 ? '-' : '';
  return `${sign}${Math.abs(value).toFixed(digits)}%`;
}

export function formatSignedPp(value: number): string {
  const sign = value > 0 ? '+' : value < 0 ? '-' : '';
  return `${sign}${Math.abs(value).toFixed(0)}%p`;
}

export function buildFaqJsonLd(locale: Locale, dict: TranslationDictionary): Record<string, unknown> {
  const faq = dict.faq;
  const items = [1, 2, 3, 4].map((n) => ({
    '@type': 'Question',
    name: faq[`q${n}` as 'q1'],
    acceptedAnswer: {
      '@type': 'Answer',
      text: faq[`a${n}` as 'a1'],
    },
  }));
  void locale;
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items,
  };
}

export function buildWebAppJsonLd(locale: Locale, url: string): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: 'DotWay',
    url,
    inLanguage: locale,
    applicationCategory: 'FinanceApplication',
    operatingSystem: 'Web',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  };
}
