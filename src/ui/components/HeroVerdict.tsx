import { useState } from 'react';
import type { TranslationDictionary } from '../../i18n/types';

export interface MacroStripValues {
  ffr: string;
  dot2027: string;
  yields1020: string;
  pceGdp: string;
  sp500: string;
  vix: string;
  vixCaution: boolean;
}

interface Props {
  dict: TranslationDictionary;
  verdict: { badge: string; title: string; body: string; tone: 'favorable' | 'caution' | 'neutral' };
  summary: { cash: number; equities: number; hedgesBonds: number };
  macro: MacroStripValues;
  brief: { headline: string; marketMove: string; verdictImpact: string; watchToday: string };
  briefMeta: string;
}

export function HeroVerdict({ dict, verdict, summary, macro, brief, briefMeta }: Props) {
  const [expanded, setExpanded] = useState(false);
  const badgeClass = verdict.tone === 'favorable' ? 'verdict-badge favorable' : 'verdict-badge caution';
  return (
    <section className="card" aria-label="Verdict">
      <div className="ticker" onClick={() => setExpanded(!expanded)} role="button" tabIndex={0} aria-expanded={expanded}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setExpanded(!expanded);
          }
        }}>
        <span className="chip">{dict.hero.tickerLabel}</span>{' '}
        <strong>{brief.headline}</strong>{' '}
        <span className="neu">{expanded ? dict.hero.collapse : dict.hero.expand}</span>
        {expanded ? (
          <div className="ticker-detail">
            <div>{brief.marketMove}</div>
            <div>{brief.verdictImpact}</div>
            <div>{brief.watchToday}</div>
            <div>{briefMeta}</div>
          </div>
        ) : null}
      </div>

      <h1 className="hero-title">{dict.hero.title}</h1>
      <span className={badgeClass}>{verdict.badge}</span>
      <h2 style={{ fontSize: 22, lineHeight: 1.35, margin: '12px 0 8px' }}>{verdict.title}</h2>
      <p style={{ color: 'var(--muted)', lineHeight: 1.6, margin: 0 }}>{verdict.body}</p>
      <p style={{ color: 'var(--muted)', lineHeight: 1.6 }}>{dict.hero.subtitle}</p>

      <div
        className="summary-bar"
        role="img"
        aria-label={`${dict.summary.cash} ${summary.cash}%, ${dict.summary.equities} ${summary.equities}%, ${dict.summary.hedgesBonds} ${summary.hedgesBonds}%`}
      >
        <div className="seg-cash num" style={{ width: `${summary.cash}%` }}>{dict.summary.cash} {summary.cash}%</div>
        <div className="seg-eq num" style={{ width: `${summary.equities}%` }}>{dict.summary.equities} {summary.equities}%</div>
        <div className="seg-hedge num" style={{ width: `${summary.hedgesBonds}%` }}>{dict.summary.hedgesBonds} {summary.hedgesBonds}%</div>
      </div>

      <div className="macro-strip">
        <div className="stat"><div className="label">{dict.macroStrip.ffr}</div><div className="stat-value num">{macro.ffr}</div></div>
        <div className="stat"><div className="label">{dict.macroStrip.dot2027}</div><div className="stat-value num">{macro.dot2027}</div></div>
        <div className="stat"><div className="label">{dict.macroStrip.yields}</div><div className="stat-value num">{macro.yields1020}</div></div>
        <div className="stat"><div className="label">{dict.macroStrip.pceGdp}</div><div className="stat-value num">{macro.pceGdp}</div></div>
        <div className="stat"><div className="label">{dict.macroStrip.sp500}</div><div className="stat-value num">{macro.sp500}</div></div>
        <div className="stat">
          <div className="label">{dict.macroStrip.vix}</div>
          <div className="stat-value num">{macro.vix} {macro.vixCaution ? '▲' : ''}</div>
        </div>
      </div>
    </section>
  );
}
