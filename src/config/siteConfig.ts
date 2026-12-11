export const SITE_URL = 'https://dotway.yunyun.page';
/** Yunyun hub (parent brand) linked from the header dual-logo. */
export const YUNYUN_HUB_URL = 'https://yunyun.page';
/** Hub mark for light headers. */
export const YUNYUN_HUB_LOGO_LIGHT = 'https://yunyun.page/favicon.svg';
/** Hub mark for dark headers. */
export const YUNYUN_HUB_LOGO_DARK = 'https://yunyun.page/logo-mark.svg';
export const DEFAULT_LOCALE = 'en' as const;
export const LOCALES = ['en', 'ko'] as const;
export type Locale = (typeof LOCALES)[number];

export const siteConfig = {
  siteUrl: SITE_URL,
  defaultLocale: DEFAULT_LOCALE,
  locales: LOCALES,
} as const;
