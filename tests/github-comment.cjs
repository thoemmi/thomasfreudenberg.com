const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { after, before, test } = require('node:test');
const { createTestHarness } = require('wrangler');

const server = createTestHarness({ workers: [{ configPath: './tests/fixtures/github-comment.wrangler.jsonc' }] });
const id = '01234567-89ab-4cde-8fab-0123456789ab';
const comment = {
  id, message: 'First line\nformat: hacked\n---\n!!ruby/object:Foo\nGrüße 😀\u0085\u2028\u2029',
  name: 'Jäne "Quoted"', email: 'ab'.repeat(32), url: 'https://example.com/', date: '2026-11-01T12:00:00.000Z'
};
const settings = {
  owner: 'test-owner', repository: 'test_repository.github', branch: `comments/${id}`,
  token: 'ghs_local_comment_test_only_not_a_real_token', slug: 'article-2026_Test', comment
};
const path = `_data/comments/${settings.slug}/comment-${id}.yml`;
const endpoint = `https://api.github.com/repos/${settings.owner}/${settings.repository}/contents/${encodeURIComponent(path)}`;
const sha = 'a1'.repeat(20);
const privateDetail = 'upstream-private-detail-never-return-this';
let serializedSize;

before(async () => {
  const { serializeComment } = await import('../worker/comment-storage.ts');
  serializedSize = Buffer.byteLength(serializeComment(comment), 'utf8');
  await server.listen();
});
after(async () => { await server.close(); });

async function run(overrides = {}) {
  const response = await server.fetch('https://github-comment.test/', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ settings: { ...settings, ...overrides } })
  });
  return { status: response.status, ...await response.json() };
}

async function withFetch(stub, action) {
  const original = globalThis.fetch;
  globalThis.fetch = stub;
  try { return await action(); }
  finally { globalThis.fetch = original; }
}

function created(overrides = {}) {
  return { content: { type: 'file', name: `comment-${id}.yml`, path, sha, size: serializedSize }, commit: { sha: 'b2'.repeat(20) }, ...overrides };
}

function assertSafeFailure(result) {
  assert.equal(result.status, 503);
  assert.equal(result.error, 'GitHub comment creation unavailable');
  assert.equal(Object.hasOwn(result, 'value'), false);
  for (const value of [settings.token, privateDetail, 'attacker.test']) {
    assert.ok(!result.error.includes(value), 'error must not expose credentials or upstream details');
  }
}

function readYaml(yaml) {
  const script = 'require "yaml"; require "json"; puts JSON.generate(YAML.safe_load(STDIN.read))';
  return JSON.parse(execFileSync('bundle', ['exec', 'ruby', '-e', script], { input: yaml, encoding: 'utf8' }));
}

test('workerd creates exactly the UTF-8 YAML file with a create-only GitHub PUT', async () => {
  const { serializeComment } = await import('../worker/comment-storage.ts');
  let calls = 0;
  await withFetch(async (url, init) => {
    calls++;
    const request = new Request(url, init);
    assert.equal(request.method, 'PUT');
    assert.equal(request.url, endpoint);
    assert.equal(request.headers.get('Authorization'), `Bearer ${settings.token}`);
    assert.equal(request.headers.get('Accept'), 'application/vnd.github+json');
    assert.equal(request.headers.get('X-GitHub-Api-Version'), '2026-03-10');
    assert.equal(request.headers.get('User-Agent'), 'thomasfreudenberg-com-comments');
    assert.equal(request.headers.get('Content-Type'), 'application/json');
    const body = await request.json();
    assert.deepEqual(Object.keys(body).sort(), ['branch', 'content', 'message']);
    assert.equal(body.branch, settings.branch);
    assert.equal(body.message, 'Add comment');
    const bytes = Buffer.from(body.content, 'base64');
    assert.equal(bytes.toString('base64'), body.content);
    assert.deepEqual(bytes, Buffer.from(serializeComment(comment), 'utf8'));
    assert.deepEqual(readYaml(bytes.toString('utf8')), comment);
    for (const value of ['private@example.invalid', 'private-turnstile-token', '192.0.2.123', settings.token]) {
      assert.ok(!bytes.toString('utf8').includes(value), 'only selected public record fields may be uploaded');
    }
    return Response.json(created(), { status: 201 });
  }, async () => {
    const result = await run({ comment: {
      ...comment, rawEmail: 'private@example.invalid', turnstileToken: 'private-turnstile-token',
      ip: '192.0.2.123', token: settings.token, unexpected: { private: true }
    } });
    assert.equal(result.status, 200);
    assert.deepEqual(result.value, { path, commitSha: 'b2'.repeat(20) });
    assert.deepEqual(result.requestOptions, [{ redirect: 'manual', signal: true }]);
  });
  assert.equal(calls, 1);
});

test('upload reuses the YAML validated before branch creation', async () => {
  const { prepareCommentFile } = await import('../worker/github-comment.ts');
  const { serializeComment } = await import('../worker/comment-storage.ts');
  const input = { ...comment };
  const file = prepareCommentFile({ ...settings, comment: input });
  input.message = 'changed after preparation';
  let uploaded;
  await withFetch(async (url, init) => {
    const body = await new Request(url, init).json();
    uploaded = Buffer.from(body.content, 'base64');
    return Response.json(created(), { status: 201 });
  }, () => file.upload());
  assert.deepEqual(uploaded, Buffer.from(serializeComment(comment)));
});

test('empty email and URL remain strings in uploaded YAML', async () => {
  let calls = 0;
  await withFetch(async (url, init) => {
    calls++;
    const body = await new Request(url, init).json();
    const yaml = Buffer.from(body.content, 'base64').toString('utf8');
    assert.deepEqual(readYaml(yaml), { ...comment, email: '', url: '' });
    return Response.json(created({ content: { ...created().content, size: Buffer.byteLength(yaml, 'utf8') } }), { status: 201 });
  }, async () => { assert.equal((await run({ comment: { ...comment, email: '', url: '' } })).status, 200); });
  assert.equal(calls, 1);
});

test('invalid settings, path traversal, branches, UUIDs and private email fail before network', async () => {
  const invalid = [
    ...['', 123, '../owner', 'owner.name', 'owner/repo', 'owner?query', 'owner\r\nHeader: x', 'owner\n'].map(owner => ({ owner })),
    ...['', 123, '.', '..', 'repo/other', 'repo%2fother', 'repo#fragment', 'repo\n'].map(repository => ({ repository })),
    ...['', 123, 'main', `refs/heads/comments/${id}`, `comments/${id}/other`, `comments/${id}?x`,
      `comments/${id.replace('-4cde-', '-1cde-')}`, `comments/${id.replace('-8fab-', '-7fab-')}`,
      `comments/../${id}`, `comments/${id}\n`].map(branch => ({ branch })),
    ...['', 123, '.', '..', '../other', 'a/b', 'a%2fb', 'a?x', 'a#x', '-start', '_start',
      'ä', 'a'.repeat(201), 'article\n'].map(slug => ({ slug })),
    ...['', 123, 'secret with spaces', 'secret\r\nHeader: x', 'nul\u0000token', 'ä', 'delete\u007f'].map(token => ({ token })),
    ...[null, [], 'comment', {}].map(value => ({ comment: value })),
    ...['', 123, '../other', `${id}/other`, id.replace('-4cde-', '-5cde-'), id.replace('-8fab-', '-7fab-'), `${id}\n`]
      .map(id => ({ comment: { ...comment, id } })),
    ...[null, 123, 'private@example.invalid', 'a'.repeat(63), 'a'.repeat(65), 'g'.repeat(64)]
      .map(email => ({ comment: { ...comment, email } })),
    ...['message', 'name', 'url', 'date'].flatMap(field => [null, 123, {}, [], '\ud800', '\udfff']
      .map(value => ({ comment: { ...comment, [field]: value } }))),
    ...Object.keys(comment).map(field => ({ comment: Object.fromEntries(Object.entries(comment).filter(([key]) => key !== field)) }))
  ];
  let calls = 0;
  await withFetch(() => { calls++; throw new Error(privateDetail); }, async () => {
    for (const overrides of invalid) assertSafeFailure(await run(overrides));
  });
  assert.equal(calls, 0);
});

test('network, HTTP and redirect failures are sanitized and never retried', async () => {
  for (const status of [null, 200, 202, 204, 301, 302, 303, 307, 308, 400, 401, 403, 404, 409, 422, 429, 500, 503]) {
    let calls = 0;
    await withFetch(async () => {
      calls++;
      if (status === null) throw new Error(`${privateDetail} ${settings.token}`);
      return new Response(status === 204 ? null : `${privateDetail} ${settings.token}`, {
        status, headers: { Location: 'https://attacker.test/steal' }
      });
    }, async () => { assertSafeFailure(await run()); });
    assert.equal(calls, 1);
  }
});

test('201 must confirm the exact file path and valid content and commit SHAs', async () => {
  const variants = [
    'not-json', 'null', '[]', '{}', JSON.stringify(created({ content: null })),
    JSON.stringify(created({ content: { ...created().content, path: undefined } })),
    ...[`${path}.other`, '../other', `/${path}`, `${path}\n`].map(value => JSON.stringify(created({ content: { ...created().content, path: value } }))),
    ...[undefined, null, 'dir', 'symlink'].map(type => JSON.stringify(created({ content: { ...created().content, type } }))),
    ...[undefined, null, 'other.yml', `comment-${id}.yml\n`].map(name => JSON.stringify(created({ content: { ...created().content, name } }))),
    ...[undefined, null, '123', -1, 0, serializedSize - 1, serializedSize + 1].map(size => JSON.stringify(created({ content: { ...created().content, size } }))),
    JSON.stringify(created({ commit: null })), JSON.stringify(created({ commit: {} })),
    ...[null, 123, '', 'a'.repeat(39), 'a'.repeat(41), 'z'.repeat(40), 'a'.repeat(40) + '\n'].flatMap(value => [
      JSON.stringify(created({ content: { ...created().content, sha: value } })),
      JSON.stringify(created({ commit: { sha: value } }))
    ])
  ];
  for (const body of variants) {
    let calls = 0;
    await withFetch(async () => { calls++; return new Response(body, { status: 201 }); }, async () => {
      assertSafeFailure(await run());
    });
    assert.equal(calls, 1);
  }
});

test('the serialized upload limit is 64 KiB of UTF-8 bytes and is checked before network', async () => {
  const { serializeComment } = await import('../worker/comment-storage.ts');
  const empty = { ...comment, message: '' };
  const remaining = 65536 - Buffer.byteLength(serializeComment(empty), 'utf8');
  const exact = { ...empty, message: 'x'.repeat(remaining) };
  assert.equal(Buffer.byteLength(serializeComment(exact), 'utf8'), 65536);
  let calls = 0;
  await withFetch(async (url, init) => {
    calls++;
    // Read the streamed upload before replying so unread bytes cannot block
    // later requests in the local harness.
    const body = await new Request(url, init).json();
    const yaml = Buffer.from(body.content, 'base64');
    assert.equal(yaml.byteLength, 65536);
    assert.equal(yaml.toString('utf8'), serializeComment(exact));
    return Response.json(created({ content: { ...created().content, size: 65536 } }), { status: 201 });
  }, async () => {
    assert.deepEqual((await run({ comment: exact })).value, { path, commitSha: 'b2'.repeat(20) });
    for (const message of [exact.message + 'x', '😀'.repeat(Math.ceil(remaining / 4) + 1)]) {
      assertSafeFailure(await run({ comment: { ...empty, message } }));
    }
  });
  assert.equal(calls, 1);
});

test('missing, invalid UTF-8 and failing response bodies fail closed without retry', async () => {
  const bodies = [
    () => null,
    () => new Uint8Array([0xc3, 0x28]),
    () => new ReadableStream({
      start(controller) { controller.error(new Error(`${privateDetail} ${settings.token}`)); }
    })
  ];
  for (const [index, body] of bodies.entries()) {
    let calls = 0;
    let result;
    await withFetch(async () => { calls++; return new Response(body(), { status: 201 }); }, async () => {
      result = await run();
      assertSafeFailure(result);
    });
    assert.equal(calls, 1, JSON.stringify({ body: ['missing', 'invalid UTF-8', 'failing stream'][index], calls, requestOptions: result.requestOptions }));
  }
});

test('the response body limit is 64 KiB of bytes, regardless of content-length', async () => {
  const prefix = JSON.stringify(created()).slice(0, -1) + ',"padding":"';
  const exact = prefix + 'x'.repeat(65536 - Buffer.byteLength(prefix) - 2) + '"}';
  assert.equal(Buffer.byteLength(exact), 65536);
  for (const [body, headers, success] of [
    [exact, {}, true],
    [exact + ' ', {}, false],
    [exact + ' ', { 'Content-Length': '1' }, false],
    [JSON.stringify({ ...created(), padding: '😀'.repeat(17000) }), {}, false]
  ]) {
    let calls = 0;
    await withFetch(async () => { calls++; return new Response(body, { status: 201, headers }); }, async () => {
      const result = await run();
      if (success) assert.deepEqual(result.value, { path, commitSha: 'b2'.repeat(20) });
      else assertSafeFailure(result);
    });
    assert.equal(calls, 1);
  }
});

for (const stallBody of [false, true]) {
  test(`PUT ${stallBody ? 'response body' : 'fetch'} deadline is five seconds without retry`, { timeout: 10000 }, async () => {
    let calls = 0;
    await withFetch(async () => {
      calls++;
      if (!stallBody) return new Promise(() => {});
      return new Response(new ReadableStream({
        start(controller) { controller.enqueue(new TextEncoder().encode('{"private":"')); }
      }), { status: 201 });
    }, async () => {
      const start = Date.now();
      assertSafeFailure(await run());
      const elapsed = Date.now() - start;
      assert.ok(elapsed >= 4500 && elapsed < 9000, `unexpected timeout duration: ${elapsed}ms`);
    });
    assert.equal(calls, 1);
  });
}
