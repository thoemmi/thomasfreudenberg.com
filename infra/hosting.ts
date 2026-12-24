// Only the apex changes owner. www keeps the same protected A record throughout.
export type Rule = 'off' | 'on' | 'release';
export interface Hosting {
  www: 'pages' | 'to-redirect' | 'redirect' | 'to-pages';
  apex: 'pages' | 'release-dns' | 'detached' | 'attach' | 'release-domain' | 'restore';
  redirects: Rule | 'rss';
  rateLimit: Rule;
}

const stages = {
  // Only adopt isolates the five DNS imports from the RSS and Analytics changes.
  'github-pages':        { www: 'pages',          apex: 'pages',          redirects: 'rss',     rateLimit: 'off' },
  adopt:                 { www: 'pages',          apex: 'pages',          redirects: 'off',     rateLimit: 'off' },
  pages:                 { www: 'pages',          apex: 'pages',          redirects: 'off',     rateLimit: 'off' },
  redirects:             { www: 'pages',          apex: 'pages',          redirects: 'on',      rateLimit: 'off' },
  'www-redirect':        { www: 'to-redirect',    apex: 'pages',          redirects: 'on',      rateLimit: 'off' },
  'rate-limit':          { www: 'redirect',       apex: 'pages',          redirects: 'on',      rateLimit: 'on' },
  'release-apex-dns':    { www: 'redirect',       apex: 'release-dns',    redirects: 'on',      rateLimit: 'on' },
  'detach-apex':         { www: 'redirect',       apex: 'detached',       redirects: 'on',      rateLimit: 'on' },
  workers:               { www: 'redirect',       apex: 'attach',         redirects: 'on',      rateLimit: 'on' },
  // Restore www before releasing the redirect rules.
  'release-apex-domain': { www: 'redirect',       apex: 'release-domain', redirects: 'on',      rateLimit: 'on' },
  'restore-apex':        { www: 'redirect',       apex: 'restore',        redirects: 'on',      rateLimit: 'on' },
  'release-rate-limit':  { www: 'redirect',       apex: 'pages',          redirects: 'on',      rateLimit: 'release' },
  'restore-www':         { www: 'to-pages',       apex: 'pages',          redirects: 'on',      rateLimit: 'off' },
  'release-redirects':   { www: 'pages',          apex: 'pages',          redirects: 'release', rateLimit: 'off' }
} satisfies Record<string, Hosting>;

export function hostingStage(name: string): Hosting | undefined {
  // Before DNS adoption, declare no website records, domains or rules.
  if (name === 'turnstile') return undefined;
  if (!Object.hasOwn(stages, name)) throw new Error('Invalid websiteHosting stage; see docs/dns-cutover.md.');
  return stages[name as keyof typeof stages];
}
