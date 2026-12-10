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
    expect(raw).toContain('secrets.OPENROUTER_API_KEY');
    expect(raw).toContain('secrets.PROVIDER_A_API_KEY');
    expect(raw).toContain('secrets.PROVIDER_B_API_KEY');
  });

  it('no workflow exposes API keys as public env vars or hard-codes key material', () => {
    for (const path of ['.github/workflows/ci.yml', '.github/workflows/deploy.yml', '.github/workflows/sync-6h-data.yml']) {
      const raw = readFileSync(path, 'utf8');
      expect(raw).not.toMatch(/(NEXT_PUBLIC_|VITE_|PUBLIC_)[A-Z_]*(KEY|TOKEN|SECRET)/);
      expect(raw).not.toMatch(/sk-[A-Za-z0-9]|AIza[0-9A-Za-z_-]{10,}/);
    }
  });
});
