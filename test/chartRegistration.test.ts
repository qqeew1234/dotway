import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const src = readFileSync('src/ui/components/MacroCharts.tsx', 'utf8');

function registeredNames(): string[] {
  const match = src.match(/Chart\.register\(([^)]*)\)/);
  expect(match, 'MacroCharts must call Chart.register(...)').toBeTruthy();
  return (match?.[1] ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .sort();
}

describe('MacroCharts explicit Chart.js registration covers every used feature', () => {
  it('registers exactly the components its chart configs use', () => {
    // Config facts this mapping is derived from (asserted, not assumed):
    expect(src).toContain("type: 'line'"); // → LineController + LineElement + PointElement
    expect(src).toContain("type: 'bar'"); // → BarController + BarElement
    expect(src).toContain('scales:'); // y axis → LinearScale
    expect(src).toContain('labels:'); // category x axis (Chart.js default for labels) → CategoryScale
    expect(src).toContain('label:'); // dataset labels render via default Legend plugin
    // No options.plugins override: Legend/Tooltip stay at Chart.js defaults (enabled) → both required.
    expect(registeredNames()).toEqual([
      'BarController',
      'BarElement',
      'CategoryScale',
      'Legend',
      'LineController',
      'LineElement',
      'LinearScale',
      'PointElement',
      'Tooltip',
    ]);
  });

  it('uses no feature that would require an additional registered plugin/element', () => {
    // fill:true would need Filler; decimation needs Decimation; a plugins.title
    // config would need Title. None are configured (titles are HTML <h2>).
    expect(src).not.toMatch(/\bfill\s*:/);
    expect(src).not.toContain('decimation');
    expect(src).not.toMatch(/plugins\s*:\s*\{/);
    expect(src).not.toMatch(/\bFiller\b|\bDecimation\b/);
  });

  it('named-imports the registered pieces from chart.js (not chart.js/auto)', () => {
    expect(src).toContain("await import('chart.js')");
    expect(src).not.toMatch(/import\(['"]chart\.js\/auto['"]\)/);
    expect(src).not.toMatch(/from\s+['"]chart\.js\/auto['"]/);
  });
});
