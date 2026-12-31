const assert = require('node:assert/strict');
const { after, before, test } = require('node:test');
const { createTestHarness } = require('wrangler');

const server = createTestHarness({ workers: [{
  configPath: './wrangler.jsonc',
  vars: { TURNSTILE_HOSTNAME: 'example.test' },
  secrets: { TURNSTILE_SECRET_KEY: 'test-secret' }
}] });
before(async () => { await server.listen(); });
after(async () => { await server.close(); });
const body = { slug: 'encrypting-values-when-serializing-with-json-net', name: 'Name', message: 'Example', email: '', url: '', turnstileToken: 'test-token', submissionId: '01234567-89ab-4cde-8fab-0123456789ab' };

let nextIp = 0;
async function run(payload = body, options = {}) {
  return server.fetch(options.url || 'https://example.test/api/comments', {
    method: 'POST',
    headers: { 'Content-Type': options.contentType || 'application/json', Origin: new URL(options.url || 'https://example.test').origin,
      'CF-Connecting-IP': `2001:db8::${(++nextIp).toString(16)}` },
    body: options.raw ?? JSON.stringify(payload)
  });
}

test('siteverify success cannot create a comment without GitHub configuration', async () => {
  const original = globalThis.fetch;
  let call;
  globalThis.fetch = async (url, options) => {
    const request = new Request(url, options);
    call = { url: request.url, method: request.method, body: await request.json() };
    return Response.json({ success: true, hostname: 'example.test' });
  };
  try {
    const result = await run();
    assert.equal(result.status, 503);
    assert.equal(result.headers.get('cache-control'), 'no-store');
    assert.equal(call.url, 'https://challenges.cloudflare.com/turnstile/v0/siteverify');
    assert.equal(call.method, 'POST');
    assert.deepEqual(call.body, { secret: 'test-secret', response: 'test-token' });
    assert.deepEqual(await result.json(), { error: 'Comment submission unavailable' });
  } finally { globalThis.fetch = original; }
});

test('missing, invalid and oversized inputs never reach siteverify', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = () => { throw new Error('unexpected network request'); };
  try {
    assert.equal((await run(body, { url: 'https://other.test/api/comments' })).status, 400);
    assert.equal((await run(body, { contentType: 'text/plain' })).status, 415);
    assert.equal((await run(body, { raw: '{' })).status, 400);
    assert.equal((await run({})).status, 400);
    assert.equal((await run({ ...body, turnstileToken: 1 })).status, 400);
    assert.equal((await run({ ...body, turnstileToken: 'x'.repeat(2049) })).status, 400);
    assert.equal((await run({ ...body, message: 'x'.repeat(65536) })).status, 413);
  } finally { globalThis.fetch = original; }
});

test('rejected, replayed and wrong-host tokens fail closed', async () => {
  const original = globalThis.fetch;
  try {
    for (const result of [
      { success: false },
      { success: false, 'error-codes': ['timeout-or-duplicate'] },
      { success: true, hostname: 'other.test' },
      { success: 'true', hostname: 'example.test' }
    ]) {
      globalThis.fetch = async () => Response.json(result);
      const response = await run();
      assert.equal(response.status, 400);
      assert.deepEqual(await response.json(), { error: 'Verification failed' });
    }
  } finally { globalThis.fetch = original; }
});

test('siteverify errors and malformed responses fail closed without leaking details', async () => {
  const original = globalThis.fetch;
  try {
    for (const stub of [
      async () => new Response('', { status: 500 }),
      async () => new Response('not-json'),
      async () => { throw new Error('sensitive error'); }
    ]) {
      globalThis.fetch = stub;
      const response = await run();
      assert.equal(response.status, 503);
      assert.deepEqual(await response.json(), { error: 'Verification unavailable' });
    }
  } finally { globalThis.fetch = original; }
});
