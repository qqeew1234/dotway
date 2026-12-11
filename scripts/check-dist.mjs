import { existsSync, globSync, readdirSync, readFileSync, statSync } from 'node:fs';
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
expectRegex(en, /37%/, 'en default cash weight 37% in SSR HTML (dotplot rates vs snapshot mid baseline)');

// security headers (public/_headers ships verbatim to Cloudflare Pages)
expectIncludes('dist/_headers', 'Content-Security-Policy:', 'CSP header');
expectIncludes('dist/_headers', "default-src 'self'", 'CSP default-src self');
expectIncludes('dist/_headers', "object-src 'none'", 'CSP object-src none');
expectIncludes('dist/_headers', "frame-ancestors 'none'", 'CSP frame-ancestors none');
expectIncludes('dist/_headers', 'X-Content-Type-Options: nosniff', 'nosniff header');
expectIncludes('dist/_headers', 'Cache-Control: public, max-age=31536000, immutable', 'immutable _astro cache');

// no source maps in production output
if (globSync('dist/**/*.map').length > 0) failures.push('dist: source maps must not ship to production');

// per-page SEO: archive titles are unique, 404 is noindex without JSON-LD
const snapshotForDist = JSON.parse(readFileSync('src/config/macroSnapshots/latest.json', 'utf8'));
const briefForDist = JSON.parse(readFileSync('src/config/macroSnapshots/latestBrief.json', 'utf8'));
const fomcYm = snapshotForDist.asOfDate.slice(0, 7);
const briefDate = briefForDist.updatedAt.slice(0, 10);
expectIncludes(`dist/fomc/${fomcYm}/index.html`, `FOMC Snapshot ${fomcYm}`, 'fomc archive own title');
expectIncludes(`dist/brief/${briefDate}/index.html`, `Market Brief ${briefDate}`, 'brief archive own title');
expectIncludes('dist/404.html', 'name="robots" content="noindex, follow"', '404 noindex');
expectIncludes('dist/404.html', '<title>404 — DotWay</title>', '404 own title');
if (existsSync('dist/404.html') && readFileSync('dist/404.html', 'utf8').includes('FAQPage')) {
  failures.push('dist/404.html: JSON-LD must not ship on the noindex 404 page');
}
expectIncludes(en, 'name="twitter:card"', 'twitter card meta');
expectIncludes(en, '<noscript>', 'no-JS fallback note');

// Yunyun hub dual-logo in header (SSR renders the light-theme mark); CSP must allow the hub image origin
for (const file of [en, ko]) {
  expectIncludes(file, 'href="https://yunyun.page"', 'yunyun hub dual-logo link in header');
  expectIncludes(file, 'dw-hub-logo', 'yunyun hub logo img in header');
  expectIncludes(file, 'https://yunyun.page/favicon.svg', 'yunyun hub light logo in SSR header');
  if (readFileSync(file, 'utf8').includes('dw-hub-corner')) {
    failures.push(`${file}: corner hub link must not duplicate the header dual-logo`);
  }
}
expectIncludes('dist/_headers', "img-src 'self' data: https://yunyun.page", 'CSP img-src allows yunyun hub logos');
// header-less pages get the small corner hub link instead
expectIncludes('dist/404.html', 'dw-hub-corner', '404 corner hub link');
expectIncludes(`dist/fomc/${fomcYm}/index.html`, 'dw-hub-corner', 'fomc archive corner hub link');
expectIncludes(`dist/brief/${briefDate}/index.html`, 'dw-hub-corner', 'brief archive corner hub link');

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
  if (/<script[^>]+src="https:\/\/yunyun\.page/i.test(all)) failures.push('dist: floating yunyun hub widget script must not ship');
} else {
  failures.push('dist/ missing — run npm run build first');
}

if (failures.length) {
  console.error('Dist check FAILED:');
  for (const f of failures) console.error(` - ${f}`);
  process.exit(1);
}
console.log('Dist check OK: SSR HTML, hreflang/canonical, JSON-LD, sitemap, tabular-nums, bottom-sheet present');
