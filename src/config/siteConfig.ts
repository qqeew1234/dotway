export const SITE_URL = 'https://dotway.yunyun.page';
export const DEFAULT_LOCALE = 'en' as const;
export const LOCALES = ['en', 'ko'] as const;
export type Locale = (typeof LOCALES)[number];

export const siteConfig = {
  siteUrl: SITE_URL,
  defaultLocale: DEFAULT_LOCALE,
  locales: LOCALES,
} as const;
