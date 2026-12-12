import { useEffect, useMemo, useRef, useState } from 'react';
import { formatPct, formatSignedPct, formatSignedPp, formatUsd, getDictionary, t } from '../../i18n/index';
import type { Locale } from '../../i18n/types';
import { YUNYUN_HUB_LOGO_DARK, YUNYUN_HUB_LOGO_LIGHT, YUNYUN_HUB_URL } from '../../config/siteConfig';
import { buildAllocationViewModel, effectiveRates } from '../../services/allocationService';
import { buildBondComparison } from '../../services/bondDecisionService';
import { buildCopyReport } from '../../services/exportService';
import type { MacroSnapshot } from '../../services/macroFeedService';
import type { MarketBrief } from '../../services/briefService';
import { parseScenario, serializeScenario, type ScenarioState } from '../../services/urlStateService';
import { createInitialState, transitionState, type AppState } from '../store/useDotWayStore';
import { AllocationTable, type AllocationRow } from './AllocationTable';
import { BondComparePanel, type BondScenarioRow } from './BondComparePanel';
import { FloatingRateDock, type DockRanges } from './FloatingRateDock';
import { HeroVerdict } from './HeroVerdict';
import { LocaleSwitcher } from './LocaleSwitcher';
import { MacroCharts } from './MacroCharts';
import { SeoFaqSection } from './SeoFaqSection';

export interface DotWayAppProps {
  locale: Locale;
  currentPath: string;
  snapshot: MacroSnapshot;
  brief: MarketBrief;
  ranges: DockRanges;
  initialBond?: ScenarioState['selectedBond'];
}

const BUDGET_PRESETS = [1000, 10000, 50000, 100000];
const LOSS_PRESETS = [5, 15, 25, 35];

export function DotWayApp(props: DotWayAppProps) {
  const dict = getDictionary(props.locale);
  const initial = useMemo(
    () =>
      createInitialState(
        props.locale,
        props.snapshot.fedFunds.mid,
        props.initialBond ? { selectedBond: props.initialBond } : {},
      ),
    [props.locale, props.initialBond, props.snapshot.fedFunds.mid],
  );
  const [state, setState] = useState<AppState>(initial);
  const dispatch = (action: Parameters<typeof transitionState>[1]) =>
    setState((prev) => transitionState(prev, action));

  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hydrated = useRef(false);

  const showToast = (message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2200);
  };

  useEffect(() => {
    if (hydrated.current) return;
    hydrated.current = true;
    const partial = parseScenario(window.location.search);
    if (Object.keys(partial).length > 0) {
      setState((prev) => transitionState(prev, { type: 'HYDRATE', partial }));
    }
  }, []);

  useEffect(() => {
    const qs = serializeScenario(state);
    const url = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    const current = `${window.location.pathname}${window.location.search}`;
    if (url !== current) window.history.replaceState(null, '', url);
  }, [state]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', state.theme);
  }, [state.theme]);

  const eff = effectiveRates(state, { y2027: props.snapshot.dotPlot.y2027, y2028: props.snapshot.dotPlot.y2028 });
  const allocationVM = useMemo(
    () => buildAllocationViewModel(eff.r2027, eff.r2028, state.investBudgetUsd, props.snapshot.fedFunds.mid),
    [eff.r2027, eff.r2028, state.investBudgetUsd, props.snapshot.fedFunds.mid],
  );
  const bondVM = useMemo(
    () =>
      buildBondComparison({
        bondKey: state.selectedBond,
        destKey: state.switchDest,
        lossPct: state.currentLossPct,
        customSellPct: state.customSellPct,
        bondYieldDelta2YBp: state.bondYieldDelta2YBp,
        bondShockBp: state.bondShockBp,
        r2027: eff.r2027,
        r2028: eff.r2028,
        currentFedMid: props.snapshot.fedFunds.mid,
      }),
    [state.selectedBond, state.switchDest, state.currentLossPct, state.customSellPct, state.bondYieldDelta2YBp, state.bondShockBp, eff.r2027, eff.r2028, props.snapshot.fedFunds.mid],
  );

  const [prevWeights, setPrevWeights] = useState(allocationVM.weights);
  useEffect(() => {
    setPrevWeights(allocationVM.weights);
  }, [allocationVM.weights]);

  const verdictCopy = dict.verdicts[allocationVM.verdictKey];
  const verdictTone = allocationVM.verdictKey === 'rebuild_bonds' ? 'favorable' : 'caution';

  const allocationRows: AllocationRow[] = allocationVM.keys.map((key) => {
    const category = dict.allocation.categories[key];
    const vs = allocationVM.vs6040[key];
    return {
      name: category.name,
      tickers: category.tickers,
      weight: allocationVM.weights[key],
      amountFormatted: formatUsd(allocationVM.amounts[key], props.locale),
      vsFormatted: formatSignedPp(vs),
      vsClass: vs > 0 ? 'pos' : vs < 0 ? 'neg' : 'neu',
      changed: prevWeights[key] !== allocationVM.weights[key],
    };
  });

  const bondScenarioLabel = (kind: BondScenarioRow['kind']) =>
    kind === 'recommended' ? dict.bond.recommended : kind === 'custom' ? dict.bond.customPartial : dict.bond.fullSale;

  const bondRows: BondScenarioRow[] = bondVM.scenarios.map((scenario) => ({
    kind: scenario.kind,
    label: bondScenarioLabel(scenario.kind),
    sellPct: scenario.sellPct,
    keepFormatted: formatUsd(scenario.result.keepValue, props.locale),
    switchFormatted: formatUsd(scenario.result.sellValue, props.locale),
    projectedFormatted: formatUsd(scenario.result.value2Y, props.locale),
    netFormatted: formatSignedPct(scenario.result.net2YPct, 1),
    netClass: scenario.result.net2YPct >= 0 ? 'pos' : 'neg',
    lockedFormatted: formatUsd(scenario.result.lockedLoss, props.locale),
    stressFormatted: `${scenario.result.netStressPct < 0 ? '▼' : '▲'} ${formatSignedPct(scenario.result.netStressPct, 1)}`,
    recommended: scenario.kind === 'recommended',
  }));

  const summaryLine =
    state.rateMode === 'custom'
      ? t(props.locale, dict.dock.summaryCustom, { r27: eff.r2027.toFixed(3), r28: eff.r2028.toFixed(3) })
      : `${dict.dock.summaryOfficial} · 2027 ${formatPct(props.snapshot.dotPlot.y2027, 3)} · 2028 ${formatPct(props.snapshot.dotPlot.y2028, 3)}`;

  const dotChart = useMemo(() => {
    const previousDot = props.snapshot.previousDotPlot ?? props.snapshot.dotPlot;
    return {
      labels: ['2026', '2027', '2028', '2029', dict.charts.longerRun],
      dec: [
        props.snapshot.dotPlot.y2026,
        props.snapshot.dotPlot.y2027,
        props.snapshot.dotPlot.y2028,
        props.snapshot.dotPlot.y2029,
        props.snapshot.dotPlot.longerRun,
      ],
      sep: [previousDot.y2026, previousDot.y2027, previousDot.y2028, previousDot.y2029, previousDot.longerRun],
      custom:
        state.rateMode === 'custom'
          ? [props.snapshot.fedFunds.mid, eff.r2027, eff.r2028, props.snapshot.dotPlot.y2029, props.snapshot.dotPlot.longerRun]
          : null,
    };
  }, [dict, props.snapshot, state.rateMode, eff.r2027, eff.r2028]);

  const compareChart = useMemo(
    () => ({
      labels: allocationVM.compare.labels.map((key) => dict.allocation.categories[key].name),
      dotway: allocationVM.compare.dotway,
      traditional: allocationVM.compare.traditional,
    }),
    [allocationVM, dict],
  );

  const briefCopy = props.brief.locales[props.locale];
  const briefMeta = `${t(props.locale, dict.brief.updatedAt, { time: props.brief.updatedAt })} · ${
    props.brief.modelUsed === 'rule_fallback' ? dict.brief.modelRule : dict.brief.modelAi
  }`;

  const copyText = async (text: string, message: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(message);
      return;
    } catch {
      // clipboard API unavailable (permissions/insecure context): legacy fallback.
    }
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(area);
      showToast(ok ? message : dict.nav.copyFailed);
    } catch {
      showToast(dict.nav.copyFailed);
    }
  };

  const handleShare = () => {
    const qs = serializeScenario(state);
    const url = `${window.location.origin}${window.location.pathname}${qs ? '?' : ''}${qs}`;
    void copyText(url, dict.nav.linkCopied);
  };

  const handleCopyPlan = () => {
    const report = buildCopyReport({
      title: dict.export.reportTitle,
      buyPlanHeading: t(props.locale, dict.export.buyPlan, { budget: formatUsd(state.investBudgetUsd, props.locale) }),
      bondPlanHeading: dict.export.bondPlan,
      scenarioLine: t(props.locale, dict.export.scenario, { r27: eff.r2027.toFixed(3), r28: eff.r2028.toFixed(3) }),
      allocationRows: allocationRows.map((row, i) => ({
        name: row.name,
        weightPct: row.weight,
        amountUsd: allocationVM.amounts[allocationVM.keys[i] ?? 'shortCash'],
      })),
      bondRows: bondRows.map((row, i) => ({
        label: row.label,
        sellPct: row.sellPct,
        value2YUsd: bondVM.scenarios[i]?.result.value2Y ?? 0,
        netPct: bondVM.scenarios[i]?.result.net2YPct ?? 0,
      })),
      formatUsd: (value) => formatUsd(value, props.locale),
    });
    void copyText(report, dict.nav.copied);
  };

  return (
    <div className="dw-wrap">
      <header className="dw-header">
        <span className="dw-brand-dual">
          <a className="dw-hub-link" href={YUNYUN_HUB_URL} aria-label={dict.nav.hubLabel} draggable={false}>
            <img
              className="dw-hub-logo"
              src={state.theme === 'dark' ? YUNYUN_HUB_LOGO_DARK : YUNYUN_HUB_LOGO_LIGHT}
              width={32}
              height={32}
              alt=""
              draggable={false}
            />
          </a>
          <span className="dw-dual-separator" aria-hidden="true" />
          <a className="dw-service-link" href="/" draggable={false}>
            <img
              className="dw-service-logo"
              src="/favicon.svg"
              width={32}
              height={32}
              alt=""
              draggable={false}
            />
            <span className="dw-logo">
              Dot<span>Way</span>
            </span>
          </a>
        </span>
        <span className="neu hide-mobile" style={{ fontSize: 12, fontWeight: 600 }}>{dict.nav.brandTagline}</span>
        <span className="spacer" />
        <span className="chip hide-mobile num">
          {t(props.locale, dict.freshness.updatedAgo, { date: props.snapshot.asOfDate })} ·{' '}
          {props.snapshot.sourceStatus === 'live' ? dict.freshness.live : dict.freshness.cached}
        </span>
        <LocaleSwitcher locale={props.locale} currentPath={props.currentPath} />
        <button type="button" className="btn hide-mobile" onClick={handleShare}>{dict.nav.shareScenario}</button>
        <button type="button" className="btn primary hide-mobile" onClick={handleCopyPlan}>{dict.nav.copyUsdPlan}</button>
        <button type="button" className="btn" onClick={() => dispatch({ type: 'TOGGLE_THEME' })}>
          {state.theme === 'light' ? dict.nav.themeDark : dict.nav.themeLight}
        </button>
      </header>

      <FloatingRateDock
        dict={dict}
        state={state}
        ranges={props.ranges}
        summaryLine={summaryLine}
        onSetMode={(mode) => dispatch({ type: 'SET_MODE', mode })}
        onRateChange={(field, value) => dispatch({ type: 'SET_RATE', field, value })}
        onBondSliderChange={(field, value) => dispatch({ type: 'SET_BOND_SLIDER', field, value })}
        onToggleDock={() => dispatch({ type: 'TOGGLE_DOCK' })}
        onReset={() => dispatch({ type: 'SET_MODE', mode: 'dotplot' })}
      />

      <HeroVerdict
        dict={dict}
        verdict={{ badge: verdictCopy.badge, title: verdictCopy.title, body: verdictCopy.body, tone: verdictTone }}
        summary={allocationVM.summary}
        macro={{
          ffr: formatPct(props.snapshot.fedFunds.mid, 3),
          dot2027: formatPct(props.snapshot.dotPlot.y2027, 3),
          yields1020: `${formatPct(props.snapshot.treasuryYields.y10)} / ${formatPct(props.snapshot.treasuryYields.y20)}`,
          pceGdp: `${formatPct(props.snapshot.macro.pce2026, 1)} / ${formatPct(props.snapshot.macro.gdp2026, 1)}`,
          sp500: props.snapshot.marketIndices.sp500.toFixed(1),
          vix: props.snapshot.marketIndices.vix.toFixed(1),
          vixCaution: props.snapshot.marketIndices.vix >= 20,
        }}
        brief={briefCopy}
        briefMeta={briefMeta}
      />

      <AllocationTable
        dict={dict}
        rows={allocationRows}
        budget={state.investBudgetUsd}
        presets={BUDGET_PRESETS.map((value, index) => ({
          value,
          label: [dict.controls.presets.k1, dict.controls.presets.k10, dict.controls.presets.k50, dict.controls.presets.k100][index] ?? String(value),
        }))}
        onBudgetChange={(value) => dispatch({ type: 'SET_BUDGET', value })}
      />

      <BondComparePanel
        dict={dict}
        bondKey={state.selectedBond}
        destKey={state.switchDest}
        lossPct={state.currentLossPct}
        customSellPct={state.customSellPct}
        ytmFormatted={formatPct(bondVM.ytmPct)}
        durationFormatted={bondVM.duration.toFixed(1)}
        lossPresets={LOSS_PRESETS.map((value) => ({ value, label: `-${value}%` }))}
        scenarios={bondRows}
        onSelectBond={(bond) => dispatch({ type: 'SET_BOND', bond: bond as AppState['selectedBond'] })}
        onLossChange={(value) => dispatch({ type: 'SET_LOSS', value })}
        onSellChange={(value) => dispatch({ type: 'SET_SELL', value })}
        onApplyRecommended={() => dispatch({ type: 'APPLY_RECOMMENDED', recommendedPct: bondVM.recommendedPct })}
        onSelectDest={(dest) => dispatch({ type: 'SET_DEST', dest })}
      />

      <MacroCharts dict={dict} dotChart={dotChart} compareChart={compareChart} />

      <SeoFaqSection dict={dict} />

      {toast ? <div className="toast" role="status">{toast}</div> : null}
    </div>
  );
}
