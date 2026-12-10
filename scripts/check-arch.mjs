import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const failures = [];

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if (/\.(ts|tsx)$/.test(entry)) out.push(full);
  }
  return out;
}

function readImports(file) {
  const text = readFileSync(file, 'utf8');
  const imports = [...text.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);
  return { text, imports };
}

// core/quant: pure functions only — no UI, DOM frameworks, services, or i18n
for (const file of walk('src/core/quant')) {
  const { imports } = readImports(file);
  for (const imp of imports) {
    if (/ui\/|i18n|services|react|astro/.test(imp)) {
      failures.push(`${file}: forbidden import "${imp}" in core/quant`);
    }
    if (imp.includes('macroFeedService') || imp.includes('briefService')) {
      failures.push(`${file}: forbidden service import "${imp}" in core/quant`);
    }
  }
}

// ui: no direct financial formulas, no core imports, no hard-coded Korean copy
for (const file of [...walk('src/ui/components'), ...walk('src/ui/store')]) {
  const { text, imports } = readImports(file);
  for (const imp of imports) {
    if (imp.includes('core/quant')) failures.push(`${file}: forbidden core import "${imp}" in ui`);
  }
  if (/Math\./.test(text)) failures.push(`${file}: Math.* formula usage forbidden in ui`);
  if (/\bcalcAllocation\b|\bsimulateSplit\b|\bcalcBondReturn\b/.test(text)) {
    failures.push(`${file}: direct quant function usage forbidden in ui`);
  }
  if (/[\uAC00-\uD7A3]/.test(text)) failures.push(`${file}: hard-coded Korean copy forbidden in ui (use i18n dict)`);
}

// services: no DOM / React / chart library imports
for (const file of walk('src/services')) {
  const { imports } = readImports(file);
  for (const imp of imports) {
    if (/react|chart\.js|astro|\.\./.test(imp) && /ui\//.test(imp)) {
      failures.push(`${file}: forbidden ui import "${imp}" in services`);
    }
    if (imp === 'react' || imp.startsWith('chart')) {
      failures.push(`${file}: forbidden import "${imp}" in services`);
    }
  }
}

if (failures.length) {
  console.error('Architecture check FAILED:');
  for (const f of failures) console.error(` - ${f}`);
  process.exit(1);
}
console.log('Architecture check OK: core pure, ui formula-free, layering respected');
