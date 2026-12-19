const assert = require('node:assert/strict');
const { generateKeyPairSync, verify } = require('node:crypto');
const { after, before, test } = require('node:test');
const { createTestHarness } = require('wrangler');

const server = createTestHarness({ workers: [{ configPath: './tests/fixtures/github-auth.wrangler.jsonc' }] });
const fakeToken = 'ghs_local_test_only_never_a_real_token';
let settings;
let publicKey;

before(async () => {
  // Generate this key in memory; never persist it or print key material.
  const pair = generateKeyPairSync('rsa', { modulusLength: 2048 });
  publicKey = pair.publicKey;
  settings = {
    clientId: 'Iv1.local-test-client',
    privateKey: pair.privateKey.export({ type: 'pkcs8', format: 'pem' }),
    installationId: '12345',
    repository: 'test-repository'
  };
  await server.listen();
});
after(async () => { await server.close(); });

async function run(operation = 'token', overrides = {}) {
  const response = await server.fetch('https://github-auth.test/', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ operation, settings: { ...settings, ...overrides } })
  });
  return { status: response.status, ...await response.json() };
}

async function withFetch(stub, action) {
  const original = globalThis.fetch;
  globalThis.fetch = stub;
  try { return await action(); }
  finally { globalThis.fetch = original; }
}

function verifyJwt(jwt, beforeTime, afterTime) {
  assert.equal(typeof jwt, 'string');
  const parts = jwt.split('.');
  assert.equal(parts.length, 3);
  assert.ok(parts.every(part => /^[A-Za-z0-9_-]+$/.test(part)));
  const header = JSON.parse(Buffer.from(parts[0], 'base64url'));
  const payload = JSON.parse(Buffer.from(parts[1], 'base64url'));
  assert.deepEqual(header, { alg: 'RS256', typ: 'JWT' });
  assert.deepEqual(Object.keys(payload).sort(), ['exp', 'iat', 'iss']);
  assert.equal(payload.iss, settings.clientId);
  assert.ok(Number.isInteger(payload.iat));
  assert.ok(payload.iat >= beforeTime - 30 && payload.iat <= afterTime - 30);
  assert.ok(payload.exp >= beforeTime + 570 && payload.exp <= afterTime + 570);
  assert.equal(payload.exp - payload.iat, 600);
  assert.ok(verify('RSA-SHA256', Buffer.from(`${parts[0]}.${parts[1]}`), publicKey, Buffer.from(parts[2], 'base64url')));
}

function assertSafeFailure(result, secrets = []) {
  assert.equal(result.status, 503);
  assert.equal(typeof result.error, 'string');
  assert.ok(result.error.length > 0);
  assert.equal(Object.hasOwn(result, 'value'), false);
  for (const secret of [fakeToken, settings.privateKey, 'BEGIN PRIVATE KEY', ...secrets]) {
    assert.ok(!result.error.includes(secret), 'failure must not disclose sensitive material');
  }
}

function validResponse() {
  return Response.json({ token: fakeToken, expires_at: new Date(Date.now() + 3600_000).toISOString() }, { status: 201 });
}

test('workerd creates a cryptographically valid RS256 App JWT with bounded claims', async () => {
  await withFetch(() => { throw new Error('JWT creation must not use the network'); }, async () => {
    const start = Math.floor(Date.now() / 1000);
    const result = await run('jwt');
    assert.equal(result.status, 200);
    verifyJwt(result.value, start, Math.floor(Date.now() / 1000));
  });
});

test('installation exchange fixes endpoint, JWT authorization, redirect policy and least-privilege scope', async () => {
  let calls = 0;
  const start = Math.floor(Date.now() / 1000);
  await withFetch(async (url, init) => {
    calls++;
    const request = new Request(url, init);
    assert.equal(request.url, 'https://api.github.com/app/installations/12345/access_tokens');
    assert.equal(request.method, 'POST');
    assert.equal(request.headers.get('Accept'), 'application/vnd.github+json');
    assert.equal(request.headers.get('Content-Type'), 'application/json');
    assert.equal(request.headers.get('User-Agent'), 'thomasfreudenberg-com-comments');
    assert.equal(request.headers.get('X-GitHub-Api-Version'), '2026-03-10');
    const authorization = request.headers.get('Authorization');
    assert.ok(authorization.startsWith('Bearer '));
    verifyJwt(authorization.slice(7), start, Math.floor(Date.now() / 1000));
    assert.deepEqual(await request.json(), {
      repositories: ['test-repository'],
      permissions: { contents: 'write', pull_requests: 'write' }
    });
    return validResponse();
  }, async () => {
    const result = await run();
    assert.equal(result.status, 200);
    assert.equal(result.value, fakeToken);
    assert.deepEqual(result.requestOptions, { redirect: 'manual', signal: true });
    assert.equal(calls, 1);
  });
});

test('invalid settings fail before any network access', async () => {
  let calls = 0;
  await withFetch(() => { calls++; throw new Error('unexpected network access'); }, async () => {
    const invalid = [
      { clientId: '' }, { clientId: 123 }, { clientId: 'client\r\nInjected: value' }, { clientId: 'client\n' },
      { privateKey: '' }, { privateKey: 'not a PEM key' },
      { privateKey: settings.privateKey.replaceAll('PRIVATE KEY', 'RSA PRIVATE KEY') },
      { installationId: '' }, { installationId: '0' }, { installationId: '-1' }, { installationId: '123\n' },
      { installationId: '9007199254740993' },
      { installationId: '../other' }, { installationId: '123?scope=all' },
      { repository: '' }, { repository: 'owner/repository' }, { repository: 'repository\n' },
      { repository: '../repository' }, { repository: 'repo\nname' }, { repository: 123 }
    ];
    for (const overrides of invalid) assertSafeFailure(await run('token', overrides));
    assert.equal(calls, 0);
  });
});

test('network, HTTP and redirect failures are sanitized and never retried or followed', async () => {
  const sensitive = 'upstream-sensitive-body-and-authorization';
  for (const stub of [
    async () => { throw new Error(sensitive); },
    ...[200, 301, 302, 307, 308, 400, 401, 403, 404, 422, 429, 500, 503].map(status => async () =>
      new Response(sensitive, { status, headers: { Location: 'https://attacker.test/steal' } }))
  ]) {
    let calls = 0;
    await withFetch((...args) => { calls++; return stub(...args); }, async () => {
      assertSafeFailure(await run(), [sensitive, 'attacker.test']);
      assert.equal(calls, 1);
    });
  }
});

test('malformed JSON, tokens and expiry values fail closed without echoing response data', async () => {
  const expiry = new Date(Date.now() + 3600_000).toISOString();
  const invalid = [
    'not-json', 'null', '[]', JSON.stringify({}),
    ...[null, 123, '', 'with spaces', 'line\nbreak', 'nul\u0000byte', 'Bearer secret'].map(token => JSON.stringify({ token, expires_at: expiry })),
    ...[undefined, null, 123, '', 'tomorrow', new Date(Date.now() - 1000).toISOString()].map(expires_at => JSON.stringify({ token: fakeToken, expires_at }))
  ];
  for (const body of invalid) {
    await withFetch(async () => new Response(body, { status: 201 }), async () => {
      assertSafeFailure(await run());
    });
  }
});

test('oversized GitHub JSON responses are rejected even when the token would otherwise be valid', async () => {
  await withFetch(async () => Response.json({
    token: fakeToken,
    expires_at: new Date(Date.now() + 3600_000).toISOString(),
    padding: 'x'.repeat(65536)
  }, { status: 201 }), async () => {
    assertSafeFailure(await run());
  });
});

test('a stalled GitHub exchange is aborted after five seconds and fails safely', { timeout: 10000 }, async () => {
  // Abort events do not cross the harness's Node fetch proxy. Assert the
  // real workerd request deadline, not the proxy's unrelated AbortSignal.
  await withFetch(() => new Promise(() => {}), async () => {
    const start = Date.now();
    assertSafeFailure(await run(), ['sensitive timeout details']);
    const elapsed = Date.now() - start;
    assert.ok(elapsed >= 4500 && elapsed < 9000, `unexpected timeout duration: ${elapsed}ms`);
  });
});

test('the timeout also covers a response whose JSON body never completes', { timeout: 10000 }, async () => {
  await withFetch(async () => new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('{"token":'));
    }
  }), { status: 201 }), async () => {
    const start = Date.now();
    assertSafeFailure(await run(), ['sensitive stalled-body details']);
    const elapsed = Date.now() - start;
    assert.ok(elapsed >= 4500 && elapsed < 9000, `unexpected body timeout duration: ${elapsed}ms`);
  });
});
