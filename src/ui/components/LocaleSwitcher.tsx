import { getLocalizedPath } from '../../i18n/index';
import type { Locale } from '../../i18n/types';

interface Props {
  locale: Locale;
  currentPath: string;
}

export function LocaleSwitcher({ locale, currentPath }: Props) {
  return (
    <nav className="locale-switch" aria-label="Language">
      <a href={getLocalizedPath(currentPath, 'en')} className={locale === 'en' ? 'active' : undefined} hrefLang="en" aria-current={locale === 'en' ? 'page' : undefined}>
        EN
      </a>
      <a href={getLocalizedPath(currentPath, 'ko')} className={locale === 'ko' ? 'active' : undefined} hrefLang="ko" aria-current={locale === 'ko' ? 'page' : undefined}>
        KO
      </a>
    </nav>
  );
}
