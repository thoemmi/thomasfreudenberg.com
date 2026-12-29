const assert = require('node:assert/strict');
const { existsSync, readFileSync, readdirSync, statSync } = require('node:fs');
const { join } = require('node:path');
const { after, before, test } = require('node:test');
const { createTestHarness, unstable_readConfig } = require('wrangler');

const server = createTestHarness({ workers: [{ configPath: './wrangler.jsonc' }] });
const retiredPaths = readFileSync('tests/retired-paths.txt', 'utf8').trim().split(/\r?\n/);
const activePaths = file => readFileSync(file, 'utf8').trim().split(/\r?\n/).slice(1)
  .map(line => line.split(',')[0]).filter(path => !retiredPaths.includes(path));
const legacyPaths = activePaths('docs/redirects-baseline-2026-08-08.csv');
const canonicalPaths = activePaths('docs/canonical-urls-baseline-2026-08-08.csv');

before(async () => { await server.listen(); });
after(async () => { await server.close(); });

test('production preserves the tested runtime without managing public hostnames or publishing configuration', () => {
  const preview = unstable_readConfig({ config: './wrangler.jsonc' });
  const production = unstable_readConfig({ config: './wrangler.production.jsonc' });
  assert.equal(production.name, 'thomasfreudenberg-com');
  assert.notEqual(production.name, preview.name);
  assert.equal(production.workers_dev, false);
  assert.equal(production.preview_urls, false);
  for (const key of ['main', 'compatibility_date', 'compatibility_flags', 'assets']) {
    assert.deepEqual(production[key], preview[key], key);
  }
  assert.equal(production.route, undefined);
  assert.ok(!production.routes?.length);
  assert.equal(existsSync('_site/wrangler.production.jsonc'), false);
});

test('preview and production trace every invocation and keep error logs without invocation logs or exports', () => {
  for (const config of ['./wrangler.jsonc', './wrangler.production.jsonc']) {
    const worker = unstable_readConfig({ config });
    assert.deepEqual(worker.observability, {
      redact_query_string: true,
      logs: { enabled: true, invocation_logs: false },
      traces: { enabled: true, head_sampling_rate: 1 }
    }, config);
    assert.equal(worker.logpush, false);
    assert.ok(!worker.tail_consumers?.length);
    assert.ok(!worker.streaming_tail_consumers?.length);
  }
});

test('preview and production enforce the same comment limit with independent counters', () => {
  const preview = unstable_readConfig({ config: './wrangler.jsonc' });
  const production = unstable_readConfig({ config: './wrangler.production.jsonc' });
  const policy = { name: 'COMMENT_RATE_LIMITER', simple: { limit: 5, period: 60 } };
  assert.deepEqual(preview.ratelimits, [{ ...policy, namespace_id: '110231' }]);
  assert.deepEqual(production.ratelimits, [{ ...policy, namespace_id: '110232' }]);
});

test('the complete build fits the Workers Free static asset limits', t => {
  // https://developers.cloudflare.com/workers/platform/limits/#static-assets
  // Count all regular files, conservatively including _headers and _redirects.
  const files = readdirSync('_site', { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => {
      const path = join(entry.parentPath, entry.name);
      return { path, bytes: statSync(path).size };
    });
  assert.ok(files.length > 0, 'A production build is required');
  assert.ok(files.length <= 20_000, `${files.length} files exceed the free-tier limit`);
  for (const file of files) {
    assert.ok(file.bytes <= 25 * 1024 * 1024, `${file.path}: ${file.bytes} bytes exceed 25 MiB`);
  }
  const largest = files.reduce((a, b) => a.bytes > b.bytes ? a : b);
  t.diagnostic(`${files.length} files; ${files.reduce((sum, file) => sum + file.bytes, 0)} bytes total; largest: ${largest.path} (${largest.bytes} bytes)`);
});

test('all legacy redirect documents are served as HTML with their generated content', async () => {
  for (const path of legacyPaths) {
    const response = await server.fetch(path, { redirect: 'manual' });
    assert.equal(response.status, 200, path);
    assert.equal(response.headers.get('location'), null, path);
    assert.equal(response.headers.get('content-type'), 'text/html; charset=utf-8', path);
    assert.equal(await response.text(), readFileSync(`_site${path}`, 'utf8'), path);
  }
});

test('canonical directory URLs serve their exact pages without redirects', async () => {
  for (const path of canonicalPaths.filter(path => path.endsWith('/'))) {
    const response = await server.fetch(path, { redirect: 'manual' });
    assert.equal(response.status, 200, path);
    assert.equal(response.headers.get('location'), null, path);
    assert.equal(await response.text(), readFileSync(`_site${path}index.html`, 'utf8'), path);
  }
});

test('directory and HTML aliases normalize directly to the canonical URL without loops', async () => {
  for (const path of canonicalPaths.filter(path => path.endsWith('/'))) {
    const aliases = path === '/' ? ['/index.html'] : [path.slice(0, -1), `${path}index.html`];
    for (const alias of aliases) {
      const response = await server.fetch(alias, { redirect: 'manual' });
      assert.equal(response.status, 307, alias);
      assert.equal(response.headers.get('location'), path, alias);
      await response.arrayBuffer();
    }
  }
});

test('HTML redirects preserve query strings and HEAD semantics; unknown paths remain 404', async () => {
  for (const method of ['GET', 'HEAD']) {
    for (const path of ['/about', '/about/index.html', '/about.html']) {
      const response = await server.fetch(`${path}?q=one%20two&return=%2Fposts%2F`, { method, redirect: 'manual' });
      assert.equal(response.status, 307, path);
      assert.equal(response.headers.get('location'), '/about/?q=one%20two&return=%2Fposts%2F', path);
      if (method === 'HEAD') assert.equal(await response.text(), '');
      else await response.arrayBuffer();
    }
  }
  for (const path of [...retiredPaths, '/missing-directory', '/missing-directory/', '/missing.html', '/assets/css/', `${legacyPaths[0]}/`]) {
    const response = await server.fetch(path, { redirect: 'manual' });
    assert.equal(response.status, 404, path);
    assert.equal(response.headers.get('location'), null, path);
    assert.equal(await response.text(), readFileSync('_site/404.html', 'utf8'), path);
  }
});

test('direct /404.html retains its baseline URL and status', async () => {
  for (const path of ['/404.html', '/404.html?reason=missing']) {
    for (const method of ['GET', 'HEAD']) {
      const response = await server.fetch(path, { method, redirect: 'manual' });
      assert.equal(response.status, 200, `${method} ${path}`);
      assert.equal(response.headers.get('location'), null);
      assert.equal(response.headers.get('content-type'), 'text/html; charset=utf-8');
      assert.equal(response.headers.get('cache-control'), 'no-cache');
      assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(await response.text(), method === 'HEAD' ? '' : readFileSync('_site/404.html', 'utf8'));
    }
  }
});

test('legacy HTML Content-Type also applies to HEAD requests and query strings', async () => {
  const response = await server.fetch(`${legacyPaths[0]}?legacy=1`, { method: 'HEAD' });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'text/html; charset=utf-8');
  assert.equal(await response.text(), '');
});

test('asset routing serves the home page and the custom 404 for unknown URLs', async () => {
  const home = await server.fetch('/');
  assert.equal(home.status, 200);
  assert.equal(await home.text(), readFileSync('_site/index.html', 'utf8'));
  for (const path of ['/missing-page', '/api/comments/']) {
    for (const mode of ['navigate', 'cors']) {
      const response = await server.fetch(path, { headers: { 'Sec-Fetch-Mode': mode } });
      assert.equal(response.status, 404, `${path} (${mode})`);
      assert.equal(await response.text(), readFileSync('_site/404.html', 'utf8'));
    }
  }
  const head = await server.fetch('/missing-page', { method: 'HEAD' });
  assert.equal(head.status, 404);
  assert.equal(await head.text(), '');
});

test('the comment API reaches the Worker but requires explicit runtime configuration', async () => {
  for (const path of ['/api/comments', '/api/comments?test=1']) {
    for (const method of ['GET', 'POST', 'HEAD']) {
      const response = await server.fetch(`https://example.test${path}`, {
        method,
        redirect: 'manual',
        ...(method === 'POST' ? { body: JSON.stringify({ slug: 'post', name: 'Name', message: 'test', turnstileToken: 'token', submissionId: '01234567-89ab-4cde-8fab-0123456789ab' }), headers: { 'Content-Type': 'application/json', Origin: 'https://example.test' } } : {})
      });
      assert.equal(response.status, method === 'POST' ? 503 : 405, `${method} ${path}`);
      assert.equal(response.headers.get('content-type'), 'application/json; charset=utf-8');
      assert.equal(response.headers.get('cache-control'), 'no-store');
      assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(response.headers.get('location'), null);
      assert.equal(await response.text(), method === 'HEAD' ? '' : method === 'POST' ? '{"error":"Comment submission unavailable"}' : '{"error":"Method not allowed"}');
    }
  }
});

test('other assets retain their Content-Type and missing ASPX pages remain 404', async () => {
  for (const [path, expected] of [
    ['/assets/css/main.css', 'text/css; charset=utf-8'],
    ['/assets/vendor/fontawesome/7.3.1/css/all.min.css', 'text/css; charset=utf-8'],
    ...['fa-brands-400', 'fa-regular-400', 'fa-solid-900', 'fa-v4compatibility'].map(font =>
      [`/assets/vendor/fontawesome/7.3.1/webfonts/${font}.woff2`, 'font/woff2']),
    ['/assets/js/lunr/lunr-en.js', 'text/javascript; charset=utf-8'],
    ['/files/archive/Exceptions.PNG', 'image/png'],
    ['/feed.xml', 'application/xml']
  ]) {
    const response = await server.fetch(path);
    assert.equal(response.status, 200, path);
    assert.equal(response.headers.get('content-type'), expected, path);
    assert.deepEqual(new Uint8Array(await response.arrayBuffer()), new Uint8Array(readFileSync(`_site${path}`)), path);
  }
  for (const path of ['/blog/nonexistent-legacy-page.aspx', '/_headers', '/_redirects', '/worker/index.ts', '/worker/github-client.ts']) {
    const response = await server.fetch(path);
    assert.equal(response.status, 404, path);
    assert.equal(await response.text(), readFileSync('_site/404.html', 'utf8'), path);
  }
});

test('security and cache headers cover pages, assets, legacy redirects, and custom 404s', async () => {
  const expected = {
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'SAMEORIGIN',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'permissions-policy': 'camera=(), microphone=(), geolocation=()',
    'content-security-policy': "base-uri 'self'; object-src 'none'; frame-ancestors 'self'",
    'strict-transport-security': 'max-age=86400',
    'cache-control': 'no-cache'
  };
  for (const path of [
    '/', '/archive/2019/01/28/async-await-in-desktop-applications/',
    '/assets/css/main.css', '/assets/js/lunr/lunr-en.js', '/files/archive/Exceptions.PNG',
    '/feed.xml', '/sitemap.xml', '/robots.txt', legacyPaths[0],
    '/missing-page', '/blog/nonexistent-legacy-page.aspx'
  ]) {
    const response = await server.fetch(path);
    for (const [name, value] of Object.entries(expected)) {
      assert.equal(response.headers.get(name), value, `${path}: ${name}`);
    }
    await response.arrayBuffer();
  }
});

test('ETags permit empty 304 responses while preserving cache and security headers', async () => {
  for (const path of ['/', '/assets/css/main.css', '/assets/js/lunr/lunr-en.js', '/feed.xml', legacyPaths[0]]) {
    const first = await server.fetch(path);
    const etag = first.headers.get('etag');
    assert.ok(etag, `${path}: missing ETag`);
    await first.arrayBuffer();
    const unchanged = await server.fetch(path, { headers: { 'If-None-Match': etag } });
    assert.equal(unchanged.status, 304, path);
    assert.equal(unchanged.headers.get('etag'), etag, path);
    assert.equal(unchanged.headers.get('cache-control'), 'no-cache', path);
    assert.equal(unchanged.headers.get('x-content-type-options'), 'nosniff', path);
    assert.equal(await unchanged.text(), '', path);
  }
  const head = await server.fetch('/', { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(head.headers.get('cache-control'), 'no-cache');
  assert.equal(head.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(await head.text(), '');
});

test('only the workers.dev preview receives the noindex header', async () => {
  for (const [origin, expected] of [
    ['https://thomasfreudenberg-com-preview.example.workers.dev', 'noindex'],
    ['https://thomasfreudenberg.com', null]
  ]) {
    const response = await server.fetch(`${origin}/`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('x-robots-tag'), expected, origin);
    await response.arrayBuffer();
  }
});
