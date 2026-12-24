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

const validPayload = {
  slug: 'encrypting-values-when-serializing-with-json-net',
  name: 'Example Name',
  message: 'A useful comment.',
  submissionId: '01234567-89ab-4cde-8fab-0123456789ab',
  email: '',
  url: '',
  turnstileToken: 'test-token'
};

let nextIp = 0;
function request(payload = validPayload, options = {}) {
  const headers = {
    Origin: 'https://example.test',
    'Content-Type': options.contentType || 'application/json',
    'CF-Connecting-IP': `2001:db8::${(++nextIp).toString(16)}`,
    ...options.headers
  };
  if (options.headers && Object.hasOwn(options.headers, 'Origin') && options.headers.Origin === null) delete headers.Origin;
  const method = options.method || 'POST';
  return server.fetch(options.url || 'https://example.test/api/comments', {
    method,
    headers,
    ...(options.raw !== undefined ? { body: options.raw } : method === 'POST' && payload !== undefined ? { body: JSON.stringify(payload) } : {})
  });
}

async function withSiteverify(stub, action) {
  const original = globalThis.fetch;
  globalThis.fetch = stub;
  try { await action(); }
  finally { globalThis.fetch = original; }
}

function assertBadRequestStatus(status) {
  assert.ok(status === 400 || status === 413, `expected 400 or 413, got ${status}`);
}

test('only POST is allowed on the exact comment API path', async () => {
  await withSiteverify(() => { throw new Error('unexpected Siteverify request'); }, async () => {
    for (const method of ['GET', 'PUT', 'PATCH', 'DELETE', 'HEAD']) {
      const response = await request(undefined, { method });
      assert.equal(response.status, 405, method);
    }
    const response = await request(validPayload, { url: 'https://example.test/api/comments/extra' });
    assert.equal(response.status, 405, 'a nested POST must use the static asset method handling, not the comment endpoint');
  });
});

test('Origin is required and must exactly match the request URL origin', async () => {
  await withSiteverify(() => { throw new Error('unexpected Siteverify request'); }, async () => {
    for (const origin of [undefined, 'null', 'https://foreign.test', 'https://example.test/']) {
      const response = await request(validPayload, {
        headers: origin === undefined ? { Origin: null } : { Origin: origin }
      });
      assert.equal(response.status, 403, String(origin));
    }
  });
});

test('JSON content type accepts only application/json with an optional UTF-8 charset', async () => {
  let calls = 0;
  await withSiteverify(async () => {
    calls++;
    return Response.json({ success: true, hostname: 'example.test' });
  }, async () => {
    for (const contentType of ['text/plain', 'application/json; charset=iso-8859-1', 'application/json; charset=utf-16']) {
      const response = await request(validPayload, { contentType });
      assert.equal(response.status, 415, contentType);
    }
    assert.equal(calls, 0);

    const response = await request(validPayload, { contentType: 'application/json; charset=UTF-8' });
    assert.equal(response.status, 503);
    assert.equal(calls, 1);
  });
});

test('valid exact-shape payload reaches Siteverify but missing GitHub settings leave it unavailable', async () => {
  let call;
  await withSiteverify(async (url, init) => {
    const siteverifyRequest = new Request(url, init);
    call = { url: siteverifyRequest.url, method: siteverifyRequest.method, body: await siteverifyRequest.json() };
    return Response.json({ success: true, hostname: 'example.test' });
  }, async () => {
    const response = await request(validPayload);
    assert.equal(response.status, 503);
    assert.deepEqual(call, {
      url: 'https://challenges.cloudflare.com/turnstile/v0/siteverify',
      method: 'POST',
      body: { secret: 'test-secret', response: 'test-token' }
    });
  });
});

test('optional fields may be omitted or contain valid values', async () => {
  await withSiteverify(async () => Response.json({ success: true, hostname: 'example.test' }), async () => {
    const { email, url, ...withoutOptional } = validPayload;
    assert.equal((await request(withoutOptional)).status, 503);
    assert.equal((await request({ ...validPayload, email: 'reader@example.test', url: 'https://example.test/profile' })).status, 503);
    assert.equal((await request({ ...validPayload, name: '  Name  ', email: ' Reader@Example.Test ', url: ' https://example.test/ ' })).status, 503);
  });
});

test('malformed JSON, non-object payloads, missing fields, extra fields, and non-string fields are rejected before Siteverify', async () => {
  let calls = 0;
  await withSiteverify(() => { calls++; throw new Error('unexpected Siteverify request'); }, async () => {
    for (const raw of ['{', 'null', '[]', '"comment"']) {
      const response = await request(undefined, { raw });
      assertBadRequestStatus(response.status);
    }

    const invalidPayloads = [
      Object.fromEntries(Object.entries(validPayload).filter(([key]) => key !== 'slug')),
      Object.fromEntries(Object.entries(validPayload).filter(([key]) => key !== 'submissionId')),
      { ...validPayload, unexpected: 'field' },
      { ...validPayload, email: 42 },
      { ...validPayload, url: null },
      { ...validPayload, name: '\ud800' },
      { ...validPayload, turnstileToken: '' }
    ];
    for (const payload of invalidPayloads) {
      const response = await request(payload);
      assertBadRequestStatus(response.status);
    }
    assert.equal(calls, 0);
  });
});

test('submission ID must be a lowercase UUID v4 before any verification', async () => {
  let calls = 0;
  await withSiteverify(() => { calls++; throw new Error('unexpected Siteverify request'); }, async () => {
    const invalidIds = [null, 123, '', 'invalid', '01234567-89ab-1cde-8fab-0123456789ab',
      '01234567-89ab-4cde-7fab-0123456789ab', '01234567-89ab-4cde-8fab-0123456789AB',
      '01234567-89ab-4cde-8fab-0123456789ab\n'];
    for (const submissionId of invalidIds) {
      assert.equal((await request({ ...validPayload, submissionId })).status, 400);
    }
    assert.equal(calls, 0);
  });
});

test('reusing a submission ID never bypasses Turnstile, even without GitHub configuration', async () => {
  let calls = 0;
  await withSiteverify(async () => {
    calls++;
    return Response.json({ success: true, hostname: 'example.test' });
  }, async () => {
    assert.equal((await request(validPayload)).status, 503);
    assert.equal((await request({ ...validPayload, turnstileToken: 'fresh-token' })).status, 503);
    assert.equal(calls, 2);
  });
});

test('blank names or messages, unsafe slugs, and field limits are rejected before Siteverify', async () => {
  let calls = 0;
  await withSiteverify(() => { calls++; throw new Error('unexpected Siteverify request'); }, async () => {
    const invalidPayloads = [
      { ...validPayload, name: ' \t\n ' },
      { ...validPayload, message: '  \n\t' },
      { ...validPayload, slug: 'posts/example/../../other' },
      { ...validPayload, slug: 'posts\\example' },
      { ...validPayload, slug: 'this-post-does-not-exist' },
      { ...validPayload, name: 'n'.repeat(81) },
      { ...validPayload, message: 'm'.repeat(10001) },
      { ...validPayload, email: 'not-an-email' },
      { ...validPayload, email: 'x'.repeat(255) },
      { ...validPayload, url: `https://example.test/${'u'.repeat(2049)}` },
      { ...validPayload, url: 'ftp://example.test/profile' },
      { ...validPayload, url: 'javascript:alert(1)' },
      { ...validPayload, url: 'https://user:password@example.test/' }
    ];
    for (const payload of invalidPayloads) {
      const response = await request(payload);
      assertBadRequestStatus(response.status);
    }
    assert.equal(calls, 0);
  });
});

test('bounded reads accept the exact byte limit and cancel on the first oversized chunk', async () => {
  const { readLimited } = await import('../worker/read-limited.ts');
  const bytes = new TextEncoder().encode('a😀');
  let cancelled = false;
  const stream = () => new ReadableStream({
    start(controller) {
      controller.enqueue(bytes.slice(0, 2));
      controller.enqueue(bytes.slice(2));
    },
    cancel() { cancelled = true; }
  });
  assert.equal(await readLimited(stream(), bytes.length - 1), null);
  assert.equal(cancelled, true);
  assert.deepEqual(await readLimited(new Response(bytes).body, bytes.length), bytes);
});

test('an oversized request body is rejected before Siteverify', async () => {
  let calls = 0;
  await withSiteverify(() => { calls++; throw new Error('unexpected Siteverify request'); }, async () => {
    const response = await request(undefined, { raw: 'x'.repeat(65537) });
    assert.equal(response.status, 413);
    assert.equal(calls, 0);
  });
});

test('Markdown permits up to five links but rejects HTML and images', async () => {
  let calls = 0;
  await withSiteverify(async () => {
    calls++;
    return Response.json({ success: true, hostname: 'example.test' });
  }, async () => {
    const allowed = [
      'Hello **world**',
      '[one](https://one.test) [two](https://two.test) [three](https://three.test) [four](https://four.test) [five](https://five.test)',
      'Examples: `<b>hello</b>` and `![image](https://example.test/i.png)`',
      '```html\n<iframe src="https://example.test"></iframe>\n```'
    ];
    for (const message of allowed) assert.equal((await request({ ...validPayload, message })).status, 503, message);
    assert.equal(calls, allowed.length);

    const rejected = [
      '<script>alert(1)</script>',
      '<iframe src="https://example.test"></iframe>',
      '[bad](javascript:alert(1))',
      '[bad](https://example.test){:onclick="alert(1)"}',
      '![photo](https://example.test/i.png)',
      '![photo][picture]\n\n[picture]: https://example.test/i.png',
      Array.from({ length: 6 }, (_, i) => `[${i}](https://example.test/${i})`).join(' '),
      Array.from({ length: 6 }, () => '[link][ref]').join(' ') + '\n\n[ref]: https://example.test/'
    ];
    for (const message of rejected) assert.equal((await request({ ...validPayload, message })).status, 400, message);
    assert.equal(calls, allowed.length);
  });
});
