// Each row is a separate preview/update. Never remove one owner and create its
// replacement in the same update: Cloudflare must release that hostname first.
export type Host = 'pages' | 'release-dns' | 'detached' | 'attach' | 'worker' | 'release-domain' | 'restore';
export type Rule = 'off' | 'on' | 'release';
export interface Hosting {
  www: Host;
  apex: Host;
  redirects: Rule | 'rss';
  rateLimit: Rule;
}

const stages = {
  // Only adopt isolates the five DNS imports from the RSS and Analytics changes.
  'github-pages':        { www: 'pages',          apex: 'pages',          redirects: 'rss',     rateLimit: 'off' },
  adopt:                 { www: 'pages',          apex: 'pages',          redirects: 'off',     rateLimit: 'off' },
  pages:                 { www: 'pages',          apex: 'pages',          redirects: 'off',     rateLimit: 'off' },
  redirects:             { www: 'pages',          apex: 'pages',          redirects: 'on',      rateLimit: 'off' },
  'release-www-dns':     { www: 'release-dns',    apex: 'pages',          redirects: 'on',      rateLimit: 'off' },
  'detach-www':          { www: 'detached',       apex: 'pages',          redirects: 'on',      rateLimit: 'off' },
  'www-worker':          { www: 'attach',         apex: 'pages',          redirects: 'on',      rateLimit: 'off' },
  'rate-limit':          { www: 'worker',         apex: 'pages',          redirects: 'on',      rateLimit: 'on' },
  'release-apex-dns':    { www: 'worker',         apex: 'release-dns',    redirects: 'on',      rateLimit: 'on' },
  'detach-apex':         { www: 'worker',         apex: 'detached',       redirects: 'on',      rateLimit: 'on' },
  workers:               { www: 'worker',         apex: 'attach',         redirects: 'on',      rateLimit: 'on' },
  // Roll back in reverse order, reusing the detached stages above.
  'release-apex-domain': { www: 'worker',         apex: 'release-domain', redirects: 'on',      rateLimit: 'on' },
  'restore-apex':        { www: 'worker',         apex: 'restore',        redirects: 'on',      rateLimit: 'on' },
  'release-rate-limit':  { www: 'worker',         apex: 'pages',          redirects: 'on',      rateLimit: 'release' },
  'release-www-domain':  { www: 'release-domain', apex: 'pages',          redirects: 'on',      rateLimit: 'off' },
  'restore-www':         { www: 'restore',        apex: 'pages',          redirects: 'on',      rateLimit: 'off' },
  'release-redirects':   { www: 'pages',          apex: 'pages',          redirects: 'release', rateLimit: 'off' }
} satisfies Record<string, Hosting>;

export function hostingStage(name: string): Hosting | undefined {
  // Before DNS adoption, declare no website records, domains or rules.
  if (name === 'turnstile') return undefined;
  if (!Object.hasOwn(stages, name)) throw new Error('Invalid websiteHosting stage; see docs/dns-cutover.md.');
  return stages[name as keyof typeof stages];
}
