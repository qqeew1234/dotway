import type { Locale } from '../config/siteConfig';
import type en from './locales/en.json';

export type { Locale };
export type TranslationDictionary = typeof en;
export type TranslationKey = keyof TranslationDictionary;
