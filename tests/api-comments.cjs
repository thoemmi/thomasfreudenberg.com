const assert = require('node:assert/strict');
const { createHash, generateKeyPairSync } = require('node:crypto');
const { after, before, test } = require('node:test');
const { parse } = require('yaml');
const { createTestHarness } = require('wrangler');

const id = '01234567-89ab-4cde-8fab-0123456789ab';
const slug = 'encrypting-values-when-serializing-with-json-net';
const branch = `comments/${id}`;
const path = `_data/comments/${slug}/comment-${id}.yml`;
const baseSha = 'a1'.repeat(20), fileSha = 'b2'.repeat(20), blobSha = 'c3'.repeat(20);
const token = 'ghs_local_test_only';
const vars = { TURNSTILE_HOSTNAME: 'example.test', GITHUB_APP_CLIENT_ID: 'Iv1.local-test-client',
  GITHUB_APP_INSTALLATION_ID: '12345', GITHUB_OWNER: 'test-owner',
  GITHUB_REPOSITORY: 'test_repository.github', GITHUB_BASE_BRANCH: 'main' };
const payload = { submissionId: id, slug, name: '  Cafe\u0301  ', message: 'Hello 😀\r\nWorld',
  email: ' Reader@Example.Test ', url: ' https://example.test/profile ', turnstileToken: 'test-token' };
let server, privateKey, nextIp = 0;

function harness(overrides = {}, secretsOverrides = {}) {
  return createTestHarness({ workers: [{ configPath: './wrangler.jsonc', vars: { ...vars, ...overrides },
    secrets: { TURNSTILE_SECRET_KEY: 'test-secret', GITHUB_APP_PRIVATE_KEY: privateKey, ...secretsOverrides } }] });
}
before(async () => {
  privateKey = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' });
  server = harness();
  await server.listen();
});
after(async () => { await server.close(); });

async function request(target = server, body = payload, origin = 'https://example.test') {
  return target.fetch('https://example.test/api/comments', { method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json',
      'CF-Connecting-IP': `2001:db8::${(++nextIp).toString(16)}` }, body: JSON.stringify(body) });
}
async function withFetch(handler, action) {
  const original = globalThis.fetch;
  globalThis.fetch = handler;
  try { return await action(); } finally { globalThis.fetch = original; }
}
async function expectResponse(response, status, body) {
  assert.equal(response.status, status);
  assert.match(response.headers.get('content-type'), /^application\/json/);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.deepEqual(await response.json(), body);
}

function mock() {
  const state = { calls: [], branch: false, content: null, pull: null, lose: null, fail: null, reject: false };
  const ref = sha => ({ ref: `refs/heads/${branch}`, object: { type: 'commit', sha } });
  const repo = { full_name: 'test-owner/test_repository.github' };
  const pull = { number: 42, html_url: 'https://github.com/test-owner/test_repository.github/pull/42', state: 'open',
    head: { ref: branch, sha: fileSha, repo }, base: { ref: 'main', repo } };
  async function handler(target, init) {
    const req = new Request(target, init), url = new URL(req.url);
    if (url.origin === 'https://challenges.cloudflare.com' && url.pathname === '/turnstile/v0/siteverify') {
      state.calls.push('siteverify');
      assert.equal(req.method, 'POST');
      const body = await req.json();
      assert.equal(body.secret, 'test-secret');
      assert.ok(body.response);
      return Response.json({ success: !state.reject, hostname: 'example.test' });
    }
    assert.equal(url.origin, 'https://api.github.com');
    const route = decodeURIComponent(url.pathname.replace('/repos/test-owner/test_repository.github', ''));
    const call = `${req.method} ${route}`;
    state.calls.push(call);
    if (state.fail === call) return new Response('private upstream information', { status: 500 });
    let result;
    if (call === 'POST /app/installations/12345/access_tokens') {
      assert.match(req.headers.get('authorization'), /^Bearer /);
      assert.deepEqual(await req.json(), { repositories: ['test_repository.github'], permissions: { contents: 'write', pull_requests: 'write' } });
      result = Response.json({ token, expires_at: new Date(Date.now() + 3600000).toISOString() }, { status: 201 });
    } else if (call === 'GET /pulls') {
      result = Response.json(state.pull ? [state.pull] : []);
    } else if (call === `GET /git/ref/heads/${branch}`) {
      result = state.branch ? Response.json(ref(state.content ? fileSha : baseSha)) : new Response('', { status: 404 });
    } else if (call === 'GET /git/ref/heads/main') {
      result = Response.json({ ref: 'refs/heads/main', object: { type: 'commit', sha: baseSha } });
    } else if (call === `GET /contents/${path}`) {
      assert.ok([baseSha, fileSha].includes(url.searchParams.get('ref')));
      result = state.content ? Response.json({ type: 'file', name: `comment-${id}.yml`, path, sha: blobSha,
        size: Buffer.from(state.content, 'base64').length, encoding: 'base64', content: state.content }) : new Response('', { status: 404 });
    } else if (call.startsWith('GET /compare/')) {
      result = Response.json({ status: state.content ? 'ahead' : 'identical', ahead_by: state.content ? 1 : 0,
        total_commits: state.content ? 1 : 0, files: state.content ? [{ filename: path }] : [] });
    } else if (call === 'POST /git/refs') {
      assert.deepEqual(await req.json(), { ref: `refs/heads/${branch}`, sha: baseSha });
      state.branch = true; result = Response.json(ref(baseSha), { status: 201 });
    } else if (call === `PUT /contents/${path}`) {
      const body = await req.json(); assert.equal(body.branch, branch); state.content = body.content;
      result = Response.json({ content: { type: 'file', name: `comment-${id}.yml`, path, sha: blobSha,
        size: Buffer.from(body.content, 'base64').length }, commit: { sha: fileSha } }, { status: 201 });
    } else if (call === 'POST /pulls') {
      state.pull = pull; result = Response.json(pull, { status: 201 });
    } else throw new Error(`Unexpected external request: ${call}`);
    if (state.lose === call) { state.lose = null; throw new Error('lost response with private details'); }
    return result;
  }
  return { state, handler };
}
const mutations = calls => calls.filter(call => call === 'POST /git/refs' || call.startsWith('PUT /contents/') || call === 'POST /pulls');
const unavailable = { error: 'Comment submission unavailable' };

async function localTarget(bindings = {}) {
  const worker = (await import('../worker/index.ts')).default;
  const env = {
    ...vars, TURNSTILE_SECRET_KEY: 'test-secret', GITHUB_APP_PRIVATE_KEY: privateKey,
    ASSETS: { fetch: async () => Response.json([slug]) },
    COMMENT_RATE_LIMITER: { limit: async () => ({ success: true }) },
    ...bindings
  };
  return { fetch: (url, init) => worker.fetch(new Request(url, init), env) };
}

test('GitHub logs distinguish authentication from submission without exposing details', async t => {
  const target = await localTarget();
  const log = t.mock.method(console, 'error', () => {});
  const { state, handler } = mock();
  await withFetch(handler, async () => {
    state.fail = 'POST /app/installations/12345/access_tokens';
    await expectResponse(await request(target), 503, unavailable);
    state.fail = null;
    state.lose = 'POST /pulls';
    await expectResponse(await request(target), 503, unavailable);
    await expectResponse(await request(target), 202, { submitted: true });
    assert.equal((await request(target, { ...payload, submissionId: 'invalid' })).status, 400);
  });
  assert.deepEqual(log.mock.calls.map(call => call.arguments), [
    [{ operation: 'github.authenticate', reason: 'unavailable' }],
    [{ operation: 'github.submit', reason: 'unavailable' }]
  ]);
});

test('Turnstile infrastructure errors are logged without tokens, error text or routine rejections', async t => {
  const target = await localTarget();
  const log = t.mock.method(console, 'error', () => {});
  const rejected = code => Response.json({ success: false, 'error-codes': [code, 'sensitive detail'] });
  for (const [stub, status, expected] of [
    [async () => rejected('invalid-input-response'), 400, null],
    [async () => rejected('timeout-or-duplicate'), 400, null],
    [async () => rejected('invalid-input-secret'), 400, { reason: 'configuration' }],
    [async () => rejected('internal-error'), 400, { reason: 'unavailable' }],
    [async () => new Response('private upstream details', { status: 502 }), 503, { reason: 'http', upstreamStatus: 502 }],
    [async () => Response.json(null), 503, { reason: 'invalid_response' }],
    [async () => { throw new Error(payload.turnstileToken); }, 503, { reason: 'unavailable' }]
  ]) {
    assert.equal((await withFetch(stub, () => request(target))).status, status);
    assert.deepEqual(log.mock.calls.map(call => call.arguments), expected ? [[{ operation: 'turnstile.verify', ...expected }]] : []);
    log.mock.resetCalls();
  }
});

test('only technical failures of the slug list and rate limiter are logged', async t => {
  const log = t.mock.method(console, 'error', () => {});
  const limited = await localTarget({ COMMENT_RATE_LIMITER: { limit: async () => ({ success: false }) } });
  assert.equal((await request(limited)).status, 429);
  assert.equal(log.mock.callCount(), 0);
  const failed = await localTarget({ COMMENT_RATE_LIMITER: { limit: async ({ key }) => { throw new Error(key); } } });
  assert.equal((await request(failed)).status, 503);
  const missing = await localTarget({ ASSETS: { fetch: async () => new Response('private', { status: 404 }) } });
  assert.equal((await request(missing)).status, 503);
  assert.deepEqual(log.mock.calls.map(call => call.arguments), [
    [{ operation: 'comments.rateLimit', reason: 'unavailable' }],
    [{ operation: 'comments.slugs', reason: 'http', upstreamStatus: 404 }]
  ]);
});

test('real API saves normalized public fields and retries the same ID without new writes', async () => {
  const { state, handler } = mock();
  await withFetch(handler, async () => {
    const start = Date.now();
    await expectResponse(await request(), 202, { submitted: true });
    const end = Date.now();
    assert.equal(mutations(state.calls).length, 3);
    const yaml = Buffer.from(state.content, 'base64').toString('utf8');
    const record = parse(yaml);
    assert.deepEqual(Object.keys(record).sort(), ['date', 'email', 'id', 'message', 'name', 'url']);
    assert.deepEqual({ ...record, date: undefined }, { id, name: 'Café', message: 'Hello 😀\nWorld',
      email: createHash('sha256').update('reader@example.test').digest('hex'), url: 'https://example.test/profile', date: undefined });
    assert.ok(Date.parse(record.date) >= start && Date.parse(record.date) <= end);
    for (const secret of [payload.email.trim(), payload.turnstileToken, 'test-secret', token]) assert.ok(!yaml.includes(secret));
    const saved = state.content;
    state.calls = [];
    await expectResponse(await request(server, { ...payload, turnstileToken: 'fresh-token' }), 202, { submitted: true });
    assert.equal(state.calls[0], 'siteverify');
    assert.equal(state.calls[1], 'POST /app/installations/12345/access_tokens');
    assert.deepEqual(mutations(state.calls), []);
    assert.equal(state.content, saved);
  });
});

test('same ID with changed public fields fails without modifying the existing submission', async () => {
  const { state, handler } = mock();
  await withFetch(handler, async () => {
    await expectResponse(await request(), 202, { submitted: true });
    const content = state.content, pull = state.pull;
    for (const change of [{ message: 'Different message' }, { name: 'Different name' }]) {
      state.calls = [];
      await expectResponse(await request(server, { ...payload, ...change, turnstileToken: 'fresh-token' }), 503, unavailable);
      assert.equal(state.calls[0], 'siteverify');
      assert.deepEqual(mutations(state.calls), []);
      assert.equal(state.content, content);
      assert.equal(state.pull, pull);
    }
  });
});

test('nonexistent article is rejected before contacting external services', async () => {
  const { state, handler } = mock();
  await withFetch(handler, async () => {
    assert.equal((await request(server, { ...payload, slug: 'this-article-does-not-exist' })).status, 400);
    assert.deepEqual(state.calls, []);
  });
});

for (const lost of ['POST /git/refs', `PUT /contents/${path}`, 'POST /pulls']) {
  test(`lost ${lost} response fails safely and later retry recovers`, async () => {
    const { state, handler } = mock(); state.lose = lost;
    await withFetch(handler, async () => {
      await expectResponse(await request(), 503, unavailable);
      assert.equal(state.calls.filter(call => call === lost).length, 1);
      state.calls = [];
      await expectResponse(await request(server, { ...payload, turnstileToken: 'fresh-token' }), 202, { submitted: true });
      assert.equal(state.calls.filter(call => call === lost).length, 0);
    });
  });
}

test('rejected Turnstile, invalid input and origin never contact GitHub', async () => {
  const { state, handler } = mock();
  await withFetch(handler, async () => {
    state.reject = true;
    assert.notEqual((await request()).status, 202);
    assert.deepEqual(state.calls, ['siteverify']);
    state.calls = [];
    assert.equal((await request(server, { ...payload, submissionId: 'bad' })).status, 400);
    assert.equal((await request(server, payload, 'https://foreign.test')).status, 403);
    assert.deepEqual(state.calls, []);
  });
});

for (const failed of ['POST /app/installations/12345/access_tokens', `PUT /contents/${path}`, 'POST /pulls']) {
  test(`${failed} failure is sanitized and never automatically retried`, async () => {
    const { state, handler } = mock(); state.fail = failed;
    await withFetch(handler, async () => {
      await expectResponse(await request(), 503, unavailable);
      assert.equal(state.calls.filter(call => call === failed).length, 1);
    });
  });
}

test('missing or invalid GitHub configuration fails after Siteverify before token exchange', async () => {
  for (const [overrides, secrets] of [[{ GITHUB_OWNER: '' }, {}], [{ GITHUB_OWNER: '../owner' }, {}],
    [{ GITHUB_REPOSITORY: 'other/repo' }, {}], [{ GITHUB_BASE_BRANCH: '../main' }, {}],
    [{ GITHUB_APP_CLIENT_ID: '' }, {}], [{ GITHUB_APP_INSTALLATION_ID: '' }, {}],
    [{}, { GITHUB_APP_PRIVATE_KEY: '' }], [{}, { GITHUB_APP_PRIVATE_KEY: 'invalid' }]]) {
    const target = harness(overrides, secrets), { state, handler } = mock();
    await target.listen();
    try { await withFetch(handler, async () => await expectResponse(await request(target), 503, unavailable)); }
    finally { await target.close(); }
    assert.deepEqual(state.calls, ['siteverify']);
  }
});

test('missing Turnstile configuration fails closed without external requests', async () => {
  for (const [overrides, secrets] of [[{ TURNSTILE_HOSTNAME: '' }, {}], [{}, { TURNSTILE_SECRET_KEY: '' }]]) {
    const target = harness(overrides, secrets), { state, handler } = mock();
    await target.listen();
    try { await withFetch(handler, async () => await expectResponse(await request(target), 503, unavailable)); }
    finally { await target.close(); }
    assert.deepEqual(state.calls, []);
  }
});
