import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

function loadWorkflow(path: string): Record<string, any> {
  return parse(readFileSync(path, 'utf8')) as Record<string, any>;
}

describe('TC-12 GitHub Actions pipeline structure (mock/no-key validation)', () => {
  it('ci.yml runs on PRs with tests before build', () => {
    const wf = loadWorkflow('.github/workflows/ci.yml');
    expect(wf.on?.pull_request?.branches).toContain('main');
    const steps = wf.jobs.ci.steps.map((s: any) => String(s.run ?? s.name ?? ''));
    const text = steps.join('\n');
    expect(text).toContain('npm run test');
    expect(text).toContain('npm run build');
    expect(text.indexOf('npm run test')).toBeLessThan(text.indexOf('npm run build'));
  });

  it('deploy.yml tests before wrangler deploy and targets the dotway project', () => {
    const raw = readFileSync('.github/workflows/deploy.yml', 'utf8');
    const wf = loadWorkflow('.github/workflows/deploy.yml');
    expect(wf.on?.push?.branches).toContain('main');
    const stepText = wf.jobs.deploy.steps.map((s: any) => `${s.name ?? ''} ${s.run ?? ''} ${s.with?.command ?? ''}`).join('\n');
    expect(stepText.indexOf('npm run test')).toBeLessThan(stepText.indexOf('pages deploy dist --project-name=dotway'));
    expect(raw).toContain('secrets.CLOUDFLARE_API_TOKEN');
    expect(raw).toContain('secrets.CLOUDFLARE_ACCOUNT_ID');
  });

  it('sync-6h-data.yml is scheduled every 6h and redeploys in-workflow after committing', () => {
    const raw = readFileSync('.github/workflows/sync-6h-data.yml', 'utf8');
    const wf = loadWorkflow('.github/workflows/sync-6h-data.yml');
    const schedules = wf.on?.schedule as Array<{ cron: string }>;
    expect(schedules?.map((s) => s.cron)).toContain('0 */6 * * *');
    expect(raw).toContain('npm run sync');
    expect(raw).toContain('git push');
    expect(raw).toContain('wrangler pages deploy dist --project-name=dotway');
    expect(raw).toContain('secrets.FRED_API_KEY');
    expect(raw).toContain('secrets.GEMINI_API_KEY');
    expect(raw).not.toContain('OPENROUTER_API_KEY');
    expect(raw).not.toContain('PROVIDER_A_API_KEY');
    expect(raw).not.toContain('PROVIDER_B_API_KEY');
  });

  it('public/_headers ships CSP + hardened response headers and immutable asset caching', () => {
    const raw = readFileSync('public/_headers', 'utf8');
    expect(raw).toContain("Content-Security-Policy:");
    expect(raw).toContain("default-src 'self'");
    expect(raw).toContain("object-src 'none'");
    expect(raw).toContain("frame-ancestors 'none'");
    expect(raw).toContain('X-Content-Type-Options: nosniff');
    expect(raw).toContain('Strict-Transport-Security:');
    expect(raw).toContain('/_astro/*');
    expect(raw).toContain('max-age=31536000, immutable');
    // script/style need unsafe-inline for Astro's inline island loader + React style attrs;
    // external origins must still be blocked.
    expect(raw).not.toMatch(/script-src[^;]*https?:/);
    expect(raw).not.toMatch(/default-src[^;]*\*/);
    // hub dual-logo images load from yunyun.page; scripts from external origins stay blocked above
    expect(raw).toContain("img-src 'self' data: https://yunyun.page");
  });

  it('deploy and sync-redeploy workflows run check:dist before shipping dist', () => {
    for (const path of ['.github/workflows/deploy.yml', '.github/workflows/sync-6h-data.yml']) {
      const raw = readFileSync(path, 'utf8');
      expect(raw).toContain('npm run check:dist');
      expect(raw.indexOf('npm run check:dist')).toBeLessThan(raw.indexOf('--project-name=dotway'));
    }
  });

  it('no workflow exposes API keys as public env vars or hard-codes key material', () => {
    for (const path of ['.github/workflows/ci.yml', '.github/workflows/deploy.yml', '.github/workflows/sync-6h-data.yml']) {
      const raw = readFileSync(path, 'utf8');
      expect(raw).not.toMatch(/(NEXT_PUBLIC_|VITE_|PUBLIC_)[A-Z_]*(KEY|TOKEN|SECRET)/);
      expect(raw).not.toMatch(/sk-[A-Za-z0-9]|AIza[0-9A-Za-z_-]{10,}/);
    }
  });
});
