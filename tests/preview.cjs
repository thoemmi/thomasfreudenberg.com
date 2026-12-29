const assert = require('node:assert/strict');
const { createHash, randomBytes } = require('node:crypto');
const { readFileSync, readdirSync } = require('node:fs');
const { join, relative, sep } = require('node:path');
const vm = require('node:vm');

const origin = new URL(process.argv[2]);
assert.equal(origin.protocol, 'https:');
assert.match(origin.hostname, /^thomasfreudenberg-com-preview\.[a-z0-9-]+\.workers\.dev$/);
const avatarsOnly = process.argv[3] === '--avatars-only';
assert.equal(process.argv.length, avatarsOnly ? 4 : 3, 'Expected a preview origin and optional --avatars-only');
assert.equal(origin.href, `${origin.origin}/`, 'Pass only the preview origin, without credentials, path, or query');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const scripts = new Map();
const request = (path, init = {}) => fetch(new URL(path, origin), {
  redirect: 'manual', signal: AbortSignal.timeout(30_000), ...init
});

async function checkAll(items, check) {
  let next = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (next < items.length) await check(items[next++]);
  }));
}

function avatarPaths(html) {
  return Array.from(html.matchAll(/<img class="comment__avatar" src="([^"]+)"/g), match => match[1]);
}

async function checkAvatars(paths) {
  assert.ok(paths.has('/avatars/default'), 'Missing default comment avatar');
  async function image(path, method = 'GET') {
    assert.match(path, /^\/avatars\/(?:default|[a-f0-9]{32}|[a-f0-9]{64})$/);
    const response = await request(path, { method });
    const { headers } = response;
    assert.equal(response.status, 200, 'Avatar request failed');
    assert.ok(!headers.has('location') && !headers.has('set-cookie'));
    assert.match(headers.get('content-type'), /^image\/(?:png|jpeg|gif|webp)$/);
    assert.equal(headers.get('cache-control'), 'public, max-age=86400');
    assert.equal(headers.get('x-content-type-options'), 'nosniff');
    const bytes = Buffer.from(await response.arrayBuffer());
    if (method === 'HEAD') assert.equal(bytes.byteLength, 0);
    else assert.ok(bytes.byteLength > 0 && bytes.byteLength <= 256 * 1024);
    return { digest: hash(bytes), hit: headers.get('cf-cache-status') === 'HIT' };
  }
  await checkAll([...paths], path => image(path));
  console.log('Verified %d distinct hosted comment avatars.', paths.size);

  // Use a fresh cache key without deriving it from a visitor's email.
  const sample = '/avatars/' + randomBytes(32).toString('hex');
  const first = await image(sample);
  const repeat = await image(sample);
  assert.equal(first.digest, repeat.digest, 'Repeated avatar differs');
  const head = await image(sample, 'HEAD');
  assert.ok(repeat.hit || head.hit, 'No avatar cache HIT observed; retry from a stable edge location');
  console.log('Verified identical image bytes, empty HEAD and hosted avatar cache reuse.');
}

async function main() {
  const avatars = new Set();
  const assets = readdirSync('_site', { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => join(entry.parentPath, entry.name))
    .filter(path => !['_headers', '_redirects'].includes(relative('_site', path)));
  await checkAll(assets, async file => {
    if (avatarsOnly && !file.endsWith('.html')) return;
    const assetPath = '/' + relative('_site', file).split(sep).map(encodeURIComponent).join('/');
    const path = assetPath.replace(/\/index\.html$/, '/');
    const response = await request(path);
    assert.equal(response.status, 200, path);
    assert.equal(response.headers.get('location'), null, path);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (file.endsWith('.html')) {
      const sources = avatarPaths(bytes.toString());
      if (avatarsOnly) assert.deepEqual(sources, avatarPaths(readFileSync(file, 'utf8')), 'Avatar references differ: ' + path);
      for (const source of sources) avatars.add(source);
    }
    if (avatarsOnly) return;
    assert.equal(response.headers.get('x-robots-tag'), 'noindex', path);
    assert.equal(response.headers.get('cache-control'), 'no-cache', path);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff', path);
    assert.equal(response.headers.get('x-frame-options'), 'SAMEORIGIN', path);
    assert.equal(response.headers.get('referrer-policy'), 'strict-origin-when-cross-origin', path);
    assert.equal(response.headers.get('permissions-policy'), 'camera=(), microphone=(), geolocation=()', path);
    assert.equal(response.headers.get('strict-transport-security'), 'max-age=86400', path);
    assert.equal(response.headers.get('content-security-policy'), "base-uri 'self'; object-src 'none'; frame-ancestors 'self'", path);
    if (file.endsWith('.html')) assert.match(response.headers.get('content-type'), /^text\/html\b/, path);
    if (file.endsWith('.aspx')) assert.equal(response.headers.get('content-type'), 'text/html; charset=utf-8', path);
    if (file.endsWith('.css')) assert.match(response.headers.get('content-type'), /^text\/css\b/, path);
    if (file.endsWith('.js')) assert.match(response.headers.get('content-type'), /^(text|application)\/javascript\b/, path);
    assert.equal(hash(bytes), hash(readFileSync(file)), `Body differs: ${path}`);
    if (path.startsWith('/assets/js/lunr/')) scripts.set(path.split('/').pop(), bytes.toString());
  });
  await checkAvatars(avatars);
  if (avatarsOnly) return;
  console.log(`Verified ${assets.length} deployed assets against the local build (four concurrent requests).`);

  const retiredPaths = readFileSync('tests/retired-paths.txt', 'utf8').trim().split(/\r?\n/);
  const paths = readFileSync('docs/canonical-urls-baseline-2026-08-08.csv', 'utf8')
    .trim().split(/\r?\n/).slice(1).map(line => line.split(',')[0])
    .filter(path => path.endsWith('/') && !retiredPaths.includes(path));
  const aliases = paths.flatMap(path => (path === '/' ? ['/index.html'] : [path.slice(0, -1), `${path}index.html`])
    .map(alias => [alias, path]));
  await checkAll(aliases, async ([alias, target]) => {
    const response = await request(alias);
    assert.equal(response.status, 307, alias);
    assert.equal(new URL(response.headers.get('location'), origin).href, new URL(target, origin).href, alias);
    await response.arrayBuffer();
  });
  console.log(`Verified ${paths.length} canonical pages and ${aliases.length} one-hop aliases.`);

  const errorBody = readFileSync('_site/404.html');
  for (const path of [...retiredPaths, '/missing-preview-page', '/missing.html', '/blog/missing.aspx', '/_headers', '/_redirects', '/wrangler.jsonc', '/worker/index.js', '/worker/index.ts', '/worker/github-client.ts']) {
    const response = await request(path);
    assert.equal(response.status, 404, path);
    assert.equal(hash(Buffer.from(await response.arrayBuffer())), hash(errorBody), path);
  }
  for (const path of ['/404.html', '/404.html?check=preview']) {
    const response = await request(path, { method: 'HEAD' });
    assert.equal(response.status, 200, path);
    assert.equal(response.headers.get('location'), null, path);
    assert.equal(await response.text(), '');
  }
  for (const path of ['/', '/assets/css/main.css', '/assets/js/lunr/lunr-en.js', '/feed.xml']) {
    const headers = { 'Accept-Encoding': 'identity' };
    const first = await request(path, { headers });
    const etag = first.headers.get('etag');
    await first.arrayBuffer();
    if (path === '/' && !etag) {
      console.log('Observed edge behavior: HTML has no ETag; no-cache still requires a network response before reuse.');
      continue;
    }
    assert.ok(etag, `${path}: missing asset validator`);
    const cached = await request(path, { headers: { ...headers, 'If-None-Match': etag } });
    assert.equal(cached.status, 304, path);
    assert.equal(cached.headers.get('cache-control'), 'no-cache', path);
    assert.equal(await cached.text(), '', path);
  }

  const context = vm.createContext({ document: {}, $: () => ({ ready() {} }) });
  for (const file of ['lunr.min.js', 'lunr-store.js', 'lunr-en.js']) vm.runInContext(scripts.get(file), context);
  for (const [query, title] of [['async', 'Async/await in Desktop Applications'], ['NuGet', 'Cleaning NuGet'], ['Graphviz', 'Generating workflow diagrams']]) {
    assert.ok(context.idx.search(query).some(result => context.store[result.ref].title.includes(title)), query);
  }
  console.log('Verified custom 404s, protected source files, direct /404.html HEAD/query access, ETag 304, and deployed search index.');
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
