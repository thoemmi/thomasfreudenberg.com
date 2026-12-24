// The build uses local workerd. Only the manual phases contact the website.
const assert = require('node:assert/strict');

const phase = process.argv[2];
if (process.argv.length !== 3 || !['local', 'github-pages', 'pages', 'redirects', 'workers'].includes(phase)) {
  throw new Error('Usage: node tests/hosting.cjs local|github-pages|pages|redirects|workers');
}
const apex = 'https://thomasfreudenberg.com';
const www = 'https://www.thomasfreudenberg.com';
const post = '/archive/2017/02/11/encrypting-values-when-serializing-with-json-net/';
const html = /^text\/html\b/i;
const local = phase === 'local';
const worker = local || phase === 'workers';
const siteKey = process.env.TURNSTILE_SITE_KEY;
if (worker && !/^0x[A-Za-z0-9_-]{22}$/.test(siteKey)) {
  throw new Error('Set TURNSTILE_SITE_KEY to the expected public widget key');
}
const server = local && require('wrangler').createTestHarness({
  workers: [{ configPath: './wrangler.production.jsonc' }]
});

async function get(url, status, type, location) {
  const options = { redirect: 'manual', signal: AbortSignal.timeout(10_000) };
  // Cloudflare can omit the beacon for fetch's default Accept: */*.
  if (type === html) options.headers = { Accept: 'text/html' };
  const response = local ? await server.fetch(url, options) : await fetch(url, options);
  const body = await response.text();
  console.log(response.status, url, response.headers.get('location') ?? '');
  assert.equal(response.status, status, url);
  assert.equal(response.headers.get('location'), location ?? null, url);
  if (type) assert.match(response.headers.get('content-type') ?? '', type, url);
  if (worker && status === 200) {
    assert.doesNotMatch(response.headers.get('x-robots-tag') ?? '', /noindex/i, url);
  }
  if (type === html && /<script\b[^>]*(?:data-cf-beacon|static\.cloudflareinsights\.com\/beacon)/i.test(body)) {
    if (phase !== 'github-pages') throw new Error('Unexpected Cloudflare Web Analytics beacon: ' + url);
    console.log('Cloudflare Web Analytics beacon present (baseline)');
  }
  return { body, headers: response.headers };
}

async function check() {
  const xml = /^(application|text)\/(atom\+)?xml\b/i;
  const home = await get(apex + '/', 200, html);
  assert.doesNotMatch(home.headers.get('x-robots-tag') ?? '', /noindex/i);
  const article = await get(apex + post, 200, html);
  assert.match(article.body, /<title>Encrypting values when serializing with JSON\.NET/i);
  assert.equal(article.body.includes('id="comment-worker-form"'), worker, 'Unexpected comment form');
  if (worker) assert.ok(article.body.includes(`id="comment-turnstile" data-sitekey="${siteKey}"`), 'Missing or unexpected Turnstile widget');
  const api = await get(apex + '/api/comments', worker ? 405 : 404, worker ? /^application\/json\b/ : html);
  if (worker) assert.equal(api.headers.get('allow'), 'POST');

  if (!local) await checkEdgeRedirects();
  const legacy = await get(apex + '/blog/archive/2003/08/31/145.aspx', 200,
    worker ? html : /^application\/octet-stream\b/i);
  assert.ok(legacy.body.includes('url=' + apex + '/archive/2003/08/31/starting-signal/'), 'Wrong ASPX target');

  await get(apex + '/assets/css/main.css', 200, /^text\/css\b/);
  await get(apex + '/feed.xml', 200, xml);
  await get(apex + '/sitemap.xml', 200, xml);
  const robots = await get(apex + '/robots.txt', 200, /^text\/plain\b/);
  assert.ok(robots.body.includes('Sitemap: ' + apex + '/sitemap.xml'), 'Missing sitemap');
  for (const [path, status] of [['/404.html', 200], ['/hosting-check-not-found/', 404]]) {
    const page = await get(apex + path, status, html);
    assert.match(page.body, /<title>Page Not Found/i, path);
  }
  console.log('Hosting checks passed:', phase);
}

async function checkEdgeRedirects() {
  const redirects = phase === 'redirects' || phase === 'workers';
  const probe = post + '?probe=1';
  await get(www + probe, redirects ? 308 : 301, null, apex + probe);
  const rss = '/blog/rss.aspx?probe=1';
  if (redirects) {
    for (const host of [apex, www]) await get(host + rss, 301, null, apex + '/feed.xml');
  } else {
    await get(apex + rss, 404, html);
    await get(www + rss, 301, null, apex + rss);
  }
}

async function run() {
  if (!local) return check();
  await server.listen();
  try {
    await check();
  } finally {
    await server.close();
  }
}

run().catch(error => {
  console.error(error.message, error.cause?.message ?? '');
  process.exitCode = 1;
});
