const assert = require('node:assert/strict');
const { after, before, test } = require('node:test');
const { createTestHarness } = require('wrangler');

const server = createTestHarness({ workers: [{ configPath: './tests/fixtures/github-pr.wrangler.jsonc' }] });
const id = '01234567-89ab-4cde-8fab-0123456789ab';
const settings = {
  owner: 'test-owner', repository: 'test_repository.github', branch: `comments/${id}`,
  baseBranch: 'main', token: 'ghs_local_pr_test_only_not_a_real_token', slug: 'article-2026_Test',
  expectedHeadSha: 'a1'.repeat(20)
};
const endpoint = `https://api.github.com/repos/${settings.owner}/${settings.repository}/pulls`;
const url = `https://github.com/${settings.owner}/${settings.repository}/pull/42`;
const privateDetail = 'upstream-private-detail-never-return-this';

before(async () => { await server.listen(); });
after(async () => { await server.close(); });

async function run(overrides = {}, operation = 'pr') {
  const response = await server.fetch('https://github-pr.test/', {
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

function created(overrides = {}) {
  const repo = { full_name: `${settings.owner}/${settings.repository}` };
  return { number: 42, html_url: url, state: 'open',
    head: { ref: settings.branch, sha: settings.expectedHeadSha, repo }, base: { ref: settings.baseBranch, repo }, ...overrides };
}

function assertSafeFailure(result) {
  assert.equal(result.status, 503);
  assert.equal(result.error, 'GitHub pull request creation unavailable');
  assert.equal(Object.hasOwn(result, 'value'), false);
  for (const value of [settings.token, privateDetail, 'attacker.test']) {
    assert.ok(!result.error.includes(value), 'error must not expose credentials or upstream details');
  }
}

test('workerd creates one PR using only the fixed GitHub request contract and public slug', async () => {
  let calls = 0;
  await withFetch(async (target, init) => {
    calls++;
    const request = new Request(target, init);
    assert.equal(request.method, 'POST');
    assert.equal(request.url, endpoint);
    assert.equal(request.headers.get('Authorization'), `Bearer ${settings.token}`);
    assert.equal(request.headers.get('Accept'), 'application/vnd.github+json');
    assert.equal(request.headers.get('Content-Type'), 'application/json');
    assert.equal(request.headers.get('X-GitHub-Api-Version'), '2026-03-10');
    assert.equal(request.headers.get('User-Agent'), 'thomasfreudenberg-com-comments');
    const body = await request.text();
    assert.deepEqual(JSON.parse(body), {
      title: `New comment: ${settings.slug}`, head: settings.branch, base: settings.baseBranch,
      body: `A new comment was submitted for ${settings.slug}.\n\nPlease review the comment before merging.`
    });
    for (const value of ['Private Name', 'private@example.invalid', 'private comment text', settings.token]) {
      assert.ok(!body.includes(value), 'PR metadata must not contain commenter data or credentials');
    }
    return Response.json(created(), { status: 201 });
  }, async () => {
    const result = await run({ name: 'Private Name', email: 'private@example.invalid', message: 'private comment text',
      comment: { name: 'Private Name', email: 'private@example.invalid', message: 'private comment text' } });
    assert.equal(result.status, 200);
    assert.deepEqual(result.value, { number: 42, url });
    assert.deepEqual(result.requestOptions, [{ redirect: 'manual', signal: true }]);
  });
  assert.equal(calls, 1);
});

test('the PR adapter verifies the actual commit returned by the YAML file adapter', async () => {
  const comment = { _id: id, message: 'Hello 😀', name: 'Reader', email: '', url: '', date: '2026-11-01T12:00:00.000Z' };
  const expectedPath = `_data/comments/${settings.slug}/comment-${id}.yml`;
  for (const matches of [true, false]) {
    let calls = 0;
    await withFetch(async (target, init) => {
      calls++;
      const request = new Request(target, init);
      if (calls === 1) {
        assert.equal(request.method, 'PUT');
        assert.equal(request.url, `https://api.github.com/repos/${settings.owner}/${settings.repository}/contents/${encodeURIComponent(expectedPath)}`);
        const body = await request.json();
        return Response.json({ content: { type: 'file', name: `comment-${id}.yml`, path: expectedPath,
          size: Buffer.from(body.content, 'base64').length, sha: 'c3'.repeat(20) }, commit: { sha: 'b2'.repeat(20) } }, { status: 201 });
      }
      assert.equal(request.method, 'POST');
      return Response.json(created({ head: { ...created().head, sha: matches ? 'b2'.repeat(20) : 'a1'.repeat(20) } }), { status: 201 });
    }, async () => {
      const result = await run({ comment, expectedHeadSha: 'a1'.repeat(20) }, 'store_then_pr');
      if (matches) assert.deepEqual(result.value, { number: 42, url });
      else assertSafeFailure(result);
    });
    assert.equal(calls, 2);
  }
});

test('invalid configuration, branch UUIDs, path/header injection and terminal newlines never fetch', async () => {
  const invalid = [
    ...['', 123, '../owner', 'owner.name', 'owner/repo', 'owner?query', 'owner\r\nHeader: x', 'owner\n'].map(owner => ({ owner })),
    ...['', 123, '.', '..', 'repo/other', 'repo%2fother', 'repo#fragment', 'repo\n'].map(repository => ({ repository })),
    ...['', 123, '.', '..', 'feature/nested', 'main?query', 'main%2fother', 'main\r\nHeader: x', 'main\n'].map(baseBranch => ({ baseBranch })),
    ...['', 123, 'main', `refs/heads/comments/${id}`, `comments/${id}/other`, `comments/${id}?x`,
      `comments/${id.replace('-4cde-', '-1cde-')}`, `comments/${id.replace('-8fab-', '-7fab-')}`,
      `comments/../${id}`, `comments/${id}\n`].map(branch => ({ branch })),
    ...['', 123, '.', '..', '../other', 'a/b', 'a%2fb', 'a?x', 'a#x', '-start', '_start', 'ä',
      'a'.repeat(201), 'article\n', 'article\r\nInjected: x', 'article\u2028'].map(slug => ({ slug })),
    ...['', 123, 'secret with spaces', 'secret\r\nHeader: x', 'nul\u0000token', 'ä', 'delete\u007f'].map(token => ({ token })),
    ...[undefined, null, 123, '', 'a'.repeat(39), 'a'.repeat(41), 'g'.repeat(40), 'a'.repeat(40) + '\n']
      .map(expectedHeadSha => ({ expectedHeadSha }))
  ];
  let calls = 0;
  await withFetch(() => { calls++; throw new Error(privateDetail); }, async () => {
    for (const overrides of invalid) assertSafeFailure(await run(overrides));
  });
  assert.equal(calls, 0);
});

test('slug accepts one character and the exact 200-character boundary', async () => {
  let calls = 0;
  await withFetch(async (target, init) => {
    calls++;
    const body = await new Request(target, init).json();
    assert.match(body.title, /^New comment: [A-Za-z0-9][A-Za-z0-9_-]{0,199}$/);
    return Response.json(created(), { status: 201 });
  }, async () => {
    for (const slug of ['a', 'Z' + '_-9'.repeat(66) + 'x']) assert.equal((await run({ slug })).status, 200);
  });
  assert.equal(calls, 2);
});

test('network, non-201 HTTP responses, conflicts and redirects fail safely without retries', async () => {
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

test('201 must contain a positive safe PR number and confirm both exact branch refs', async () => {
  const bodies = [
    'not-json', 'null', '[]', '{}',
    ...[null, 0, -1, 1.5, '42', Number.MAX_SAFE_INTEGER + 1].map(number => JSON.stringify(created({ number }))),
    ...[undefined, null, 'closed', 'OPEN', true].map(state => JSON.stringify(created({ state }))),
    ...['head', 'base'].flatMap(field => [null, {}, { ref: 123 }, { ref: 'other' },
      { ref: `${settings[field === 'head' ? 'branch' : 'baseBranch']}\n` }]
      .map(value => JSON.stringify(created({ [field]: value }))))
  ];
  for (const body of bodies) {
    let calls = 0;
    await withFetch(async () => { calls++; return new Response(body, { status: 201 }); }, async () => {
      assertSafeFailure(await run());
    });
    assert.equal(calls, 1);
  }
});

test('201 must confirm both repository identities and the exact uploaded commit SHA', async () => {
  const variants = [
    ...['head', 'base'].flatMap(field => [undefined, null, {}, { full_name: 123 },
      { full_name: 'other-owner/other-repo' }, { full_name: `${settings.owner}/${settings.repository}\n` }]
      .map(repo => ({ [field]: { ...created()[field], repo } }))),
    ...[undefined, null, 123, '', 'b2'.repeat(20), 'a'.repeat(39), 'g'.repeat(40), settings.expectedHeadSha + '\n']
      .map(sha => ({ head: { ...created().head, sha } }))
  ];
  for (const variant of variants) {
    let calls = 0;
    await withFetch(async () => { calls++; return Response.json(created(variant), { status: 201 }); }, async () => {
      assertSafeFailure(await run());
    });
    assert.equal(calls, 1);
  }
});

test('PR URL must be the exact GitHub repository and PR without credentials, port or suffixes', async () => {
  const urls = [
    undefined, null, 42, '', 'https://attacker.test/steal', url.replace('https:', 'http:'),
    url.replace('github.com', 'api.github.com'), url.replace('github.com', 'github.com.attacker.test'),
    url.replace('github.com', 'user:secret@github.com'), url.replace('github.com', 'github.com:443'),
    url.replace(settings.owner, 'other-owner'), url.replace(settings.repository, 'other-repo'),
    url.replace('/pull/42', '/pull/43'), url.replace('/pull/42', '/pull/042'),
    url.replace('/pull/42', '/pulls/42'), `${url}/`, `${url}?secret=x`, `${url}#fragment`,
    `${url}\n`, url.replace('/pull/', '/%70ull/'), url.replace('/pull/42', '/other/../pull/42')
  ];
  for (const html_url of urls) {
    let calls = 0;
    await withFetch(async () => { calls++; return Response.json(created({ html_url }), { status: 201 }); }, async () => {
      assertSafeFailure(await run());
    });
    assert.equal(calls, 1);
  }
});

test('GitHub repository identity in the PR URL and both refs is case-insensitive', async () => {
  const html_url = `https://github.com/${settings.owner.toUpperCase()}/${settings.repository.toUpperCase()}/pull/42`;
  const repo = { full_name: `${settings.owner.toUpperCase()}/${settings.repository.toUpperCase()}` };
  await withFetch(async () => Response.json(created({ html_url,
    head: { ...created().head, repo }, base: { ...created().base, repo }
  }), { status: 201 }), async () => {
    const result = await run();
    assert.equal(result.status, 200);
    assert.deepEqual(result.value, { number: 42, url: html_url });
  });
});

test('missing, invalid UTF-8 and failing response streams fail closed without retries', async () => {
  for (const body of [() => null, () => new Uint8Array([0xc3, 0x28]), () => new ReadableStream({
    start(controller) { controller.error(new Error(`${privateDetail} ${settings.token}`)); }
  })]) {
    let calls = 0;
    await withFetch(async () => { calls++; return new Response(body(), { status: 201 }); }, async () => {
      assertSafeFailure(await run());
    });
    assert.equal(calls, 1);
  }
});

test('64 KiB limit counts streamed bytes regardless of content-length and preserves split UTF-8', async () => {
  const prefix = JSON.stringify(created()).slice(0, -1) + ',"padding":"';
  const exact = prefix + 'x'.repeat(65536 - Buffer.byteLength(prefix) - 6) + '😀"}';
  assert.equal(Buffer.byteLength(exact), 65536);
  for (const [body, valid] of [[exact, true], [exact.replace('😀', '😀x'), false]]) {
    for (const contentLength of valid ? [undefined, '65536'] : [undefined, '1', '999999']) {
      let calls = 0;
      await withFetch(async () => {
        calls++;
        const bytes = new TextEncoder().encode(body);
        let offset = 0;
        return new Response(new ReadableStream({
          pull(controller) {
            if (offset >= bytes.length) return controller.close();
            // Deliberately split the four-byte emoji across chunks.
            const end = offset < bytes.length - 8 ? Math.min(offset + 4096, bytes.length - 8) : offset + 1;
            controller.enqueue(bytes.slice(offset, end)); offset = end;
          }
        }), { status: 201, headers: contentLength ? { 'Content-Length': contentLength } : {} });
      }, async () => {
        const result = await run();
        if (valid) assert.deepEqual(result.value, { number: 42, url }, `content-length=${contentLength}; ${JSON.stringify(result)}`);
        else assertSafeFailure(result);
      });
      assert.equal(calls, 1);
    }
  }
});

for (const stallBody of [false, true]) {
  test(`${stallBody ? 'response body' : 'fetch'} deadline is five seconds and never retries`, { timeout: 10000 }, async () => {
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
