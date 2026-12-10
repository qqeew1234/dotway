import type { TranslationDictionary } from '../../i18n/types';

interface Props {
  dict: TranslationDictionary;
}

export function SeoFaqSection({ dict }: Props) {
  const indices = [1, 2, 3, 4];
  return (
    <section aria-label={dict.faq.title}>
      <h2 style={{ margin: '28px 0 12px' }}>{dict.faq.title}</h2>
      {indices.map((n) => (
        <details key={n} className="faq">
          <summary>{dict.faq[`q${n}` as 'q1']}</summary>
          <p>{dict.faq[`a${n}` as 'a1']}</p>
        </details>
      ))}

      <h2 style={{ margin: '28px 0 12px' }}>{dict.footer.triggersTitle}</h2>
      <details className="faq" open>
        <summary>{dict.footer.triggersTitle}</summary>
        <p>▲ {dict.footer.trigger1}</p>
        <p>▼ {dict.footer.trigger2}</p>
        <p>▲ {dict.footer.trigger3}</p>
      </details>

      <p className="footer-note">
        {dict.footer.sources}
        <br />
        {dict.footer.disclaimer}
      </p>
    </section>
  );
}
