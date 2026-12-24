const assert = require('node:assert/strict');
const { after, before, test } = require('node:test');
const { createTestHarness } = require('wrangler');

const server = createTestHarness({ workers: [{ configPath: './wrangler.jsonc' }] });
const hash = '0123456789abcdef'.repeat(4);
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0u8AAAAASUVORK5CYII=', 'base64');
let originNumber = 0;
const origin = () => `https://avatars-${++originNumber}.test`;

before(async () => { await server.listen(); });
after(async () => { await server.close(); });

async function withUpstream(stub, action) {
  const original = globalThis.fetch;
  let assertion;
  globalThis.fetch = async (...args) => {
    try { return await stub(...args); }
    catch (error) {
      if (error instanceof assert.AssertionError) assertion = error;
      throw error;
    }
  };
  try { await action(); }
  catch (error) { throw assertion || error; }
  finally { globalThis.fetch = original; }
  if (assertion) throw assertion;
}

const image = () => new Response(png, { headers: { 'Content-Type': 'image/png' } });

async function assertFailure(response, status, head = false) {
  assert.equal(response.status, status);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.equal(response.headers.get('Location'), null);
  assert.equal(response.headers.get('Set-Cookie'), null);
  assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
  const text = await response.text();
  if (head) assert.equal(text, '');
  assert.doesNotMatch(text, /sensitive|gravatar\.com|attacker\.test/);
}

test('avatar routing rejects invalid paths, queries and methods before contacting any upstream', async () => {
  await withUpstream(() => { throw new Error('Unexpected upstream fetch'); }, async () => {
    for (const path of ['/avatars', '/avatars/', '/avatars/unknown', `/avatars/${hash}/`,
      `/avatars/${hash.toUpperCase()}`, '/avatars/https://attacker.test/image', '/avatars/%30' + hash.slice(1)]) {
      await assertFailure(await server.fetch(origin() + path), 404);
    }
    for (const query of ['?s=9999', '?url=https://attacker.test/', '?d=https://attacker.test/', '?nonce=1']) {
      await assertFailure(await server.fetch(`${origin()}/avatars/${hash}${query}`), 400);
    }
    for (const method of ['POST', 'PUT', 'DELETE', 'OPTIONS']) {
      const response = await server.fetch(`${origin()}/avatars/default`, { method });
      assert.equal(response.headers.get('Allow'), 'GET, HEAD');
      await assertFailure(response, 405);
    }
  });
});

test('only fixed Gravatar URLs and server headers leave the Worker; no browser identifiers are forwarded', async () => {
  const incoming = {
    'CF-Connecting-IP': '203.0.113.42', 'X-Forwarded-For': '203.0.113.43',
    'X-Real-IP': '203.0.113.44', 'True-Client-IP': '203.0.113.45',
    'CF-Connecting-IPv6': '2001:db8::123', Forwarded: 'for=203.0.113.46',
    Cookie: 'sensitive-cookie', Authorization: 'Bearer sensitive-token',
    Referer: 'https://reader.test/sensitive-page', 'User-Agent': 'sensitive-browser',
    'Accept-Language': 'sensitive-language', 'CF-Ray': 'sensitive-ray',
    'If-None-Match': 'sensitive-etag', Range: 'bytes=0-5'
  };
  await withUpstream(async (input, init) => {
    const request = new Request(input, init);
    assert.equal(request.url, `https://www.gravatar.com/avatar/${hash}?d=mm&s=80`);
    assert.equal(request.method, 'GET');
    assert.equal(request.headers.get('User-Agent'), 'thomasfreudenberg-com-avatar-proxy');
    // The local harness strips some Cloudflare-managed headers at its loopback boundary.
    for (const name of ['CF-Connecting-IP', 'X-Forwarded-For', 'X-Real-IP']) {
      assert.ok([null, '0.0.0.0'].includes(request.headers.get(name)), name);
    }
    assert.ok([null, '::'].includes(request.headers.get('CF-Connecting-IPv6')));
    for (const name of ['cookie', 'authorization', 'referer', 'forwarded', 'true-client-ip',
      'accept-language', 'if-none-match', 'range']) assert.equal(request.headers.get(name), null, name);
    assert.doesNotMatch(JSON.stringify([...request.headers]), /sensitive|203\.0\.113|2001:db8/);
    return new Response(png, { headers: {
      'Content-Type': 'image/png; irrelevant=discarded', 'Set-Cookie': 'sensitive=upstream',
      Location: 'https://attacker.test/', 'X-Upstream-Secret': 'sensitive',
      'Cache-Control': 'private, no-store', Vary: 'Cookie', ETag: 'sensitive-etag'
    } });
  }, async () => {
    const response = await server.fetch(`${origin()}/avatars/${hash}`, { headers: incoming });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Content-Type'), 'image/png');
    assert.equal(response.headers.get('Cache-Control'), 'public, max-age=86400');
    assert.equal(response.headers.get('Referrer-Policy'), 'no-referrer');
    assert.equal(response.headers.get('Content-Security-Policy'), "default-src 'none'; sandbox");
    assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
    assert.equal(response.headers.get('Content-Length'), String(png.length));
    for (const name of ['set-cookie', 'location', 'x-upstream-secret', 'vary', 'etag']) {
      assert.equal(response.headers.get(name), null, name);
    }
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), png);
  });
});

test('the fetch options explicitly mask platform IP forwarding and enforce a five-second deadline', async () => {
  const { avatarRequest } = await import('../worker/avatar-proxy.ts');
  await withUpstream(async (input, init) => {
    const request = new Request(input, init);
    assert.equal(request.redirect, 'manual');
    for (const name of ['CF-Connecting-IP', 'X-Forwarded-For', 'X-Real-IP']) {
      assert.equal(request.headers.get(name), '0.0.0.0', name);
    }
    assert.equal(request.headers.get('CF-Connecting-IPv6'), '::');
    assert.ok(init.signal instanceof AbortSignal);
    return new Promise((resolve, reject) => {
      init.signal.addEventListener('abort', () => reject(init.signal.reason), { once: true });
    });
  }, async () => {
    // No Cache API exists in Node: this also exercises optional-cache failure handling.
    const start = Date.now();
    await assertFailure(await avatarRequest(new Request(`${origin()}/avatars/${hash}`)), 502);
    assert.ok(Date.now() - start >= 4500 && Date.now() - start < 10000);
  });
});

test('avatar error logs omit request data, upstream responses and exception details', async t => {
  const { avatarRequest } = await import('../worker/avatar-proxy.ts');
  const log = t.mock.method(console, 'error', () => {});
  const request = () => new Request(`${origin()}/avatars/${hash}`);
  for (const [stub, expected] of [
    [async () => new Response('sensitive upstream body', { status: 503 }), { reason: 'http', upstreamStatus: 503 }],
    [async () => new Response('sensitive', { headers: { 'Content-Type': 'text/html' } }), { reason: 'invalid_response' }],
    [async () => { throw new Error('sensitive network detail'); }, { reason: 'unavailable' }]
  ]) {
    await withUpstream(stub, async () => assert.equal((await avatarRequest(request())).status, 502));
    assert.deepEqual(log.mock.calls.map(call => call.arguments), [[{ operation: 'gravatar.fetch', ...expected }]]);
    log.mock.resetCalls();
  }
  await withUpstream(image, async () => assert.equal((await avatarRequest(request())).status, 200));
  assert.equal((await avatarRequest(new Request(`${origin()}/avatars/invalid`))).status, 404);
  assert.equal((await avatarRequest(new Request(request().url + '?x=1'))).status, 400);
  assert.equal(log.mock.callCount(), 0);
});

test('GET and HEAD share the actual workerd cache without varying on visitor headers', async () => {
  const host = origin();
  let calls = 0;
  await withUpstream(async () => { calls++; return image(); }, async () => {
    for (const [method, cookie] of [['GET', 'first'], ['GET', 'second'], ['HEAD', 'third']]) {
      const response = await server.fetch(`${host}/avatars/${hash}`, { method, headers: { Cookie: cookie } });
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('Cache-Control'), 'public, max-age=86400');
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), method === 'HEAD' ? Buffer.alloc(0) : png);
    }
    assert.equal(calls, 1);
  });
});

test('all supported raster types survive cache read/write failures without an external fallback', async () => {
  const { avatarRequest } = await import('../worker/avatar-proxy.ts');
  const previous = globalThis.caches;
  globalThis.caches = { default: {
    match: async () => { throw new Error('cache read unavailable'); },
    put: async () => { throw new Error('cache write unavailable'); }
  } };
  try {
    for (const type of ['image/png', 'image/jpeg', 'image/gif', 'image/webp']) {
      await withUpstream(async () => new Response(png, { headers: { 'Content-Type': type } }), async () => {
        const response = await avatarRequest(new Request(`${origin()}/avatars/${hash}`));
        assert.equal(response.status, 200);
        assert.equal(response.headers.get('Content-Type'), type);
        assert.equal(response.headers.get('Location'), null);
        assert.deepEqual(Buffer.from(await response.arrayBuffer()), png);
      });
    }
  } finally {
    if (previous === undefined) delete globalThis.caches;
    else globalThis.caches = previous;
  }
});

test('a cold HEAD stores the full image and the no-email default remains Gravatar mm', async () => {
  const host = origin();
  let calls = 0;
  await withUpstream(async (input, init) => {
    calls++;
    const request = new Request(input, init);
    assert.equal(request.url, 'https://www.gravatar.com/avatar/?d=mm&s=80');
    assert.equal(request.method, 'GET');
    return image();
  }, async () => {
    const head = await server.fetch(`${host}/avatars/default`, { method: 'HEAD' });
    assert.equal(head.status, 200);
    assert.equal(await head.text(), '');
    const get = await server.fetch(`${host}/avatars/default`);
    assert.deepEqual(Buffer.from(await get.arrayBuffer()), png);
    assert.equal(calls, 1);
  });
});

test('historical MD5 identifiers are supported without rewriting comment data', async () => {
  const md5 = hash.slice(0, 32);
  await withUpstream(async (input, init) => {
    assert.equal(new Request(input, init).url, `https://www.gravatar.com/avatar/${md5}?d=mm&s=80`);
    return image();
  }, async () => {
    const response = await server.fetch(`${origin()}/avatars/${md5}`);
    assert.equal(response.status, 200);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), png);
  });
});

test('redirects and HTTP failures never escape to the browser or become cached success', async () => {
  for (const status of [301, 302, 307, 308, 404, 429, 500, 503]) {
    const host = origin();
    let calls = 0;
    await withUpstream(async () => {
      calls++;
      if (calls === 1) return new Response('sensitive', { status, headers: { Location: 'https://attacker.test/' } });
      return image();
    }, async () => {
      await assertFailure(await server.fetch(`${host}/avatars/${hash}`), 502);
      const retry = await server.fetch(`${host}/avatars/${hash}`);
      assert.equal(retry.status, 200);
      await retry.arrayBuffer();
      assert.equal(calls, 2);
    });
  }
});

test('HTML, SVG, absent types and empty images are rejected instead of served from our origin', async () => {
  for (const type of ['text/html', 'image/svg+xml', 'application/octet-stream', '']) {
    await withUpstream(async () => new Response('<svg onload="sensitive"/>', { headers: { 'Content-Type': type } }), async () => {
      await assertFailure(await server.fetch(`${origin()}/avatars/${hash}`), 502);
    });
  }
  await withUpstream(async () => new Response(null, { headers: { 'Content-Type': 'image/png' } }), async () => {
    await assertFailure(await server.fetch(`${origin()}/avatars/${hash}`, { method: 'HEAD' }), 502, true);
  });
});

test('declared and streamed image sizes are bounded even without Content-Length', async () => {
  for (const headers of [{ 'Content-Length': String(256 * 1024 + 1) }, {}]) {
    await withUpstream(async () => new Response(new Uint8Array(256 * 1024 + 1), {
      headers: { 'Content-Type': 'image/png', ...headers }
    }), async () => {
      await assertFailure(await server.fetch(`${origin()}/avatars/${hash}`), 502);
    });
  }
});

test('network failures are generic, noncacheable and allow a later successful retry', async () => {
  const host = origin();
  let calls = 0;
  await withUpstream(async () => {
    if (++calls === 1) throw new Error('sensitive upstream network failure');
    return image();
  }, async () => {
    await assertFailure(await server.fetch(`${host}/avatars/${hash}`), 502);
    const response = await server.fetch(`${host}/avatars/${hash}`);
    assert.equal(response.status, 200);
    await response.arrayBuffer();
    assert.equal(calls, 2);
  });
});

test('the real workerd deadline also aborts an image body that never finishes', { timeout: 10000 }, async () => {
  await withUpstream(async () => new Response(new ReadableStream({
    start(controller) { controller.enqueue(png); }
  }), { headers: { 'Content-Type': 'image/png' } }), async () => {
    const start = Date.now();
    await assertFailure(await server.fetch(`${origin()}/avatars/${hash}`), 502);
    const elapsed = Date.now() - start;
    assert.ok(elapsed >= 4500 && elapsed < 9000, `unexpected body timeout: ${elapsed}ms`);
  });
});
