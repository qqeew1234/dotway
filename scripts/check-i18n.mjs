import { readFileSync } from 'node:fs';

const en = JSON.parse(readFileSync('src/i18n/locales/en.json', 'utf8'));
const ko = JSON.parse(readFileSync('src/i18n/locales/ko.json', 'utf8'));

function collectKeys(obj, prefix = '', out = new Set()) {
  if (Array.isArray(obj)) {
    obj.forEach((v, i) => collectKeys(v, `${prefix}[${i}]`, out));
  } else if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) collectKeys(v, prefix ? `${prefix}.${k}` : k, out);
  } else {
    out.add(prefix);
  }
  return out;
}

const enKeys = collectKeys(en);
const koKeys = collectKeys(ko);
const missingInKo = [...enKeys].filter((k) => !koKeys.has(k));
const missingInEn = [...koKeys].filter((k) => !enKeys.has(k));

if (missingInKo.length || missingInEn.length) {
  console.error('i18n key mismatch');
  if (missingInKo.length) console.error('missing in ko:', missingInKo.join(', '));
  if (missingInEn.length) console.error('missing in en:', missingInEn.join(', '));
  process.exit(1);
}

console.log(`i18n OK: ${enKeys.size} keys identical in en/ko`);
