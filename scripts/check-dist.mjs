import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const failures = [];

function expectIncludes(file, needle, label) {
  if (!existsSync(file)) {
    failures.push(`${file} missing (${label})`);
    return;
  }
  const text = readFileSync(file, 'utf8');
  if (!text.includes(needle)) failures.push(`${file}: expected ${label} -> ${JSON.stringify(needle)}`);
}

function expectRegex(file, regex, label) {
  if (!existsSync(file)) return;
  const text = readFileSync(file, 'utf8');
  if (!regex.test(text)) failures.push(`${file}: expected ${label}`);
}

const en = 'dist/index.html';
const ko = 'dist/ko/index.html';

expectIncludes(en, '<html lang="en">', 'en lang');
expectIncludes(ko, '<html lang="ko">', 'ko lang');
expectIncludes(en, 'https://dotway.yunyun.page/"', 'en canonical');
expectIncludes(ko, 'https://dotway.yunyun.page/ko/"', 'ko canonical');
for (const file of [en, ko]) {
  expectIncludes(file, 'hreflang="en"', 'hreflang en');
  expectIncludes(file, 'hreflang="ko"', 'hreflang ko');
  expectIncludes(file, 'hreflang="x-default"', 'hreflang x-default');
  expectIncludes(file, '<title>', 'title');
  expectIncludes(file, 'og:title', 'og title');
  expectIncludes(file, 'FAQPage', 'FAQ JSON-LD');
  expectIncludes(file, 'WebApplication', 'WebApp JSON-LD');
}
expectIncludes(en, 'Bonds or Stocks With Your USD Today', 'en hero title in SSR HTML');
expectIncludes(ko, '지금 내 달러', 'ko hero title in SSR HTML');
expectIncludes(en, 'SGOV', 'en default tickers in SSR HTML');
expectIncludes(ko, 'SGOV', 'ko default tickers in SSR HTML');
expectRegex(en, /34%/, 'en default cash weight 34% in SSR HTML');

// sitemap + robots
expectIncludes('dist/sitemap.xml', 'hreflang="ko"', 'sitemap hreflang ko');
expectIncludes('dist/sitemap.xml', 'https://dotway.yunyun.page/ko/bond/tlt', 'sitemap ko bond url');
expectIncludes('dist/robots.txt', 'Sitemap: https://dotway.yunyun.page/sitemap.xml', 'robots sitemap line');

// bundled CSS/JS signals: tabular-nums + bottom-sheet + chart
function walkText(dir) {
  let out = '';
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out += walkText(full);
    else if (/\.(css|js|html)$/.test(entry)) out += readFileSync(full, 'utf8');
  }
  return out;
}
if (existsSync('dist')) {
  const all = walkText('dist');
  if (!all.includes('tabular-nums')) failures.push('dist: tabular-nums missing');
  if (!all.includes('bottom-sheet')) failures.push('dist: bottom-sheet (mobile sheet) missing');
  if (!all.includes('DotWay')) failures.push('dist: DotWay brand missing');
} else {
  failures.push('dist/ missing — run npm run build first');
}

if (failures.length) {
  console.error('Dist check FAILED:');
  for (const f of failures) console.error(` - ${f}`);
  process.exit(1);
}
console.log('Dist check OK: SSR HTML, hreflang/canonical, JSON-LD, sitemap, tabular-nums, bottom-sheet present');
