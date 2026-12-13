const assert = require('node:assert/strict');
const { after, before, test } = require('node:test');
const { createTestHarness } = require('wrangler');

const slug = 'encrypting-values-when-serializing-with-json-net';
const payload = { slug, name: 'Reader', message: 'A useful comment.', email: '', url: '',
  submissionId: '01234567-89ab-4cde-8fab-0123456789ab', turnstileToken: 'test-token' };
const vars = { TURNSTILE_HOSTNAME: 'example.test' };
const server = createTestHarness({ workers: [{ configPath: './wrangler.jsonc', vars,
  secrets: { TURNSTILE_SECRET_KEY: 'test-secret' } }] });
let worker;

before(async () => { worker = (await import('../worker/index.ts')).default; await server.listen(); });
after(async () => { await server.close(); });

function request(ip = '192.0.2.1', body = payload, extraHeaders = {}) {
  return new Request('https://example.test/api/comments', { method: 'POST',
    headers: { Origin: 'https://example.test', 'Content-Type': 'application/json',
      ...(ip === null ? {} : { 'CF-Connecting-IP': ip }), ...extraHeaders }, body: JSON.stringify(body) });
}

async function runtimeRequest(ip) {
  const req = request(ip);
  return server.fetch(req.url, { method: req.method, headers: Object.fromEntries(req.headers), body: await req.text() });
}

function environment(limiter) {
  return { ...vars, TURNSTILE_SECRET_KEY: 'test-secret', COMMENT_RATE_LIMITER: limiter,
    ASSETS: { fetch: async () => Response.json([slug, 'another-article']) } };
}

async function withFetch(stub, action) {
  const original = globalThis.fetch;
  globalThis.fetch = stub;
  try { return await action(); } finally { globalThis.fetch = original; }
}

function assertHeaders(response) {
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(response.headers.get('content-type'), 'application/json; charset=utf-8');
}

test('native workerd binding allows five attempts and rejects further ones before Siteverify', async () => {
  let calls = 0;
  await withFetch(async (url) => {
    assert.equal(String(url), 'https://challenges.cloudflare.com/turnstile/v0/siteverify');
    calls++;
    return Response.json({ success: true, hostname: 'example.test' });
  }, async () => {
    for (let i = 0; i < 5; i++) {
      const result = await runtimeRequest('192.0.2.44');
      assert.equal(result.status, 503, 'valid verification reaches missing GitHub configuration');
    }
    for (let i = 0; i < 2; i++) {
      const result = await runtimeRequest('192.0.2.44');
      assert.equal(result.status, 429);
      assertHeaders(result);
      assert.equal(result.headers.get('retry-after'), '60');
      assert.deepEqual(await result.json(), { error: 'Too many submission attempts' });
    }
    const probe = await server.fetch('https://example.test/api/comments', {
      method: 'GET', headers: { 'CF-Connecting-IP': '192.0.2.44' }
    });
    assert.equal(probe.status, 405, 'GET probes for the zone rule must bypass the exhausted Worker limit');
    assert.equal(calls, 5);
    assert.equal((await runtimeRequest('192.0.2.45')).status, 503);
    assert.equal(calls, 6, 'a different client has an independent allowance');
  });
});

test('canonical IP keys ignore slug, submission ID and spoofed forwarding headers', async () => {
  const keys = [];
  const env = environment({ limit: async ({ key }) => { keys.push(key); return { success: false }; } });
  await withFetch(() => { throw new Error('must not reach external services'); }, async () => {
    for (const [ip, body, headers] of [
      ['192.000.002.001', payload, { 'X-Forwarded-For': '198.51.100.1' }],
      ['192.0.2.1', { ...payload, slug: 'another-article', submissionId: '11234567-89ab-4cde-8fab-0123456789ab' }, { 'X-Real-IP': '198.51.100.2' }],
      ['2001:0DB8:0:0:0:0:0:1', payload, {}], ['2001:db8::1', payload, {}]
    ]) assert.equal((await worker.fetch(request(ip, body, headers), env)).status, 429);
  });
  assert.deepEqual(keys, ['comments:192.0.2.1', 'comments:192.0.2.1', 'comments:[2001:db8::1]', 'comments:[2001:db8::1]']);
});

test('missing or malformed Cloudflare client IP never falls back to forwarding headers', async () => {
  let calls = 0;
  const env = environment({ limit: async () => { calls++; return { success: true }; } });
  await withFetch(() => { throw new Error('must not reach external services'); }, async () => {
    for (const ip of [null, '', 'not-an-ip', '192.0.2.256', '192.0.2.1, 198.51.100.2', ':::1', 'fe80::1%eth0']) {
      const result = await worker.fetch(request(ip, payload, { 'X-Forwarded-For': '192.0.2.1', 'X-Real-IP': '192.0.2.1' }), env);
      assert.equal(result.status, 503);
      assertHeaders(result);
    }
  });
  assert.equal(calls, 0);
});

test('missing, failing or malformed limiter responses fail closed without exposing details', async () => {
  await withFetch(() => { throw new Error('must not reach external services'); }, async () => {
    for (const limiter of [undefined, { limit: async () => { throw new Error('private upstream detail'); } },
      ...[null, {}, { success: 'true' }, { success: 1 }].map(value => ({ limit: async () => value }))]) {
      const result = await worker.fetch(request(), environment(limiter));
      assert.equal(result.status, 503);
      assertHeaders(result);
      assert.deepEqual(await result.json(), { error: 'Comment submission unavailable' });
    }
  });
});

test('malformed input, bad origin and unknown articles do not consume the application allowance', async () => {
  let calls = 0;
  const env = environment({ limit: async () => { calls++; return { success: false }; } });
  await withFetch(() => { throw new Error('must not reach external services'); }, async () => {
    for (const req of [request('192.0.2.1', { ...payload, name: '' }),
      request('192.0.2.1', { ...payload, slug: 'unknown-article' }),
      request('192.0.2.1', payload, { Origin: 'https://foreign.test' })]) {
      const result = await worker.fetch(req, env);
      assert.ok([400, 403].includes(result.status));
    }
  });
  assert.equal(calls, 0);
});
