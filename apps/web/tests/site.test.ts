import { describe, expect, it } from 'vitest';
import { DOC_PAGES, findDocPage } from '../src/docs/docsData.js';
import { normalizePathname, parseRoute } from '../src/router.js';

describe('Pathloom public website routes & docs', () => {
  it('normalizes trailing slashes, queries, and hashes', () => {
    expect(normalizePathname('/docs/')).toBe('/docs');
    expect(normalizePathname('/pricing?tab=core')).toBe('/pricing');
    expect(normalizePathname('/#graph-explorer')).toBe('/');
  });

  it('parses all top-level and docs routes and returns not-found for unknown paths', () => {
    expect(parseRoute('/').kind).toBe('home');
    expect(parseRoute('/docs').kind).toBe('docs-index');
    expect(parseRoute('/docs/quick-start')).toEqual({
      kind: 'docs-page',
      path: '/docs/quick-start',
      docSlug: 'quick-start',
    });
    expect(parseRoute('/pricing').kind).toBe('pricing');
    expect(parseRoute('/login').kind).toBe('login');
    expect(parseRoute('/signup').kind).toBe('signup');
    expect(parseRoute('/account').kind).toBe('account');
    expect(parseRoute('/does-not-exist').kind).toBe('not-found');
    expect(parseRoute('/docs/a/b').kind).toBe('not-found');
  });

  it('includes all 11 end-user & contributor docs pages and keeps legacy slug aliases working', () => {
    expect(DOC_PAGES).toHaveLength(11);
    expect(findDocPage('getting-started')?.slug).toBe('quick-start');
    expect(findDocPage('ai-setup')?.slug).toBe('ai-and-privacy');

    const installDoc = findDocPage('installation');
    expect(installDoc?.status).toBe('Implemented');
    expect(installDoc?.sections[0]?.code).toContain('npm install -g @pathloom/cli');

    const cliDoc = findDocPage('cli');
    expect(cliDoc).toBeDefined();
    const tableText = cliDoc!.sections.flatMap((s) => s.table?.rows.flat() ?? []).join('\n');
    expect(tableText).toContain('pathloom scan <path>');
    expect(tableText).toContain('pathloom index <path>');
    expect(tableText).toContain('pathloom dashboard [path]');
    expect(tableText).toContain('pathloom search <query>');
    expect(tableText).toContain('pathloom semantic-search <query>');

    const troubleshootingDoc = findDocPage('troubleshooting');
    expect(troubleshootingDoc?.sections[0]?.table?.rows.length).toBeGreaterThanOrEqual(12);
  });
});
