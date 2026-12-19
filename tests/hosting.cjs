// Manual HTTPS checks only. Never follow redirects, submit a comment or run a rate-limit probe.
const assert = require('node:assert/strict');

const phase = process.argv[2];
if (process.argv.length !== 3 || !['github-pages', 'redirects', 'workers'].includes(phase)) {
  throw new Error('Usage: node tests/hosting.cjs github-pages|redirects|workers');
}
const apex = 'https://thomasfreudenberg.com';
const www = 'https://www.thomasfreudenberg.com';
const post = '/archive/2017/02/11/encrypting-values-when-serializing-with-json-net/';
const worker = phase === 'workers';
const redirects = phase !== 'github-pages';

async function get(url, status, type, location) {
  const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(10_000) });
  const body = await response.text();
  console.log(response.status, url, response.headers.get('location') ?? '');
  assert.equal(response.status, status, url);
  assert.equal(response.headers.get('location'), location ?? null, url);
  if (type) assert.match(response.headers.get('content-type') ?? '', type, url);
  return { body, headers: response.headers };
}

async function check() {
  const html = /^text\/html\b/i;
  const xml = /^(application|text)\/(atom\+)?xml\b/i;
  const home = await get(apex + '/', 200, html);
  assert.doesNotMatch(home.headers.get('x-robots-tag') ?? '', /noindex/i);
  const article = await get(apex + post, 200, html);
  assert.match(article.body, /<title>Encrypting values when serializing with JSON\.NET/i);
  assert.equal(article.body.includes('id="comment-worker-form"'), worker, 'Unexpected comment form');
  if (worker) assert.ok(article.body.includes('id="comment-turnstile"'), 'Missing production widget');
  const api = await get(apex + '/api/comments', worker ? 405 : 404, worker ? /^application\/json\b/ : html);
  if (worker) assert.equal(api.headers.get('allow'), 'POST');

  const probe = post + '?probe=1';
  await get(www + probe, redirects ? 308 : 301, null, apex + probe);
  const rss = '/blog/rss.aspx?probe=1';
  if (redirects) {
    for (const host of [apex, www]) await get(host + rss, 301, null, apex + '/feed.xml');
  } else {
    await get(apex + rss, 404, html);
    await get(www + rss, 301, null, apex + rss);
  }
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

check().catch(error => {
  console.error(error.message, error.cause?.message ?? '');
  process.exitCode = 1;
});
