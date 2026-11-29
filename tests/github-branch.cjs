const assert = require('node:assert/strict');
const { after, before, test } = require('node:test');
const { createTestHarness } = require('wrangler');

const server = createTestHarness({ workers: [{ configPath: './tests/fixtures/github-branch.wrangler.jsonc' }] });
const settings = {
  owner: 'test-owner', repository: 'test_repository.github', baseBranch: 'main',
  token: 'ghs_local_branch_test_only_not_a_real_token'
};
const sha = 'a1'.repeat(20);
const baseUrl = 'https://api.github.com/repos/test-owner/test_repository.github/git';
const privateDetail = 'upstream-private-detail-never-return-this';

before(async () => { await server.listen(); });
after(async () => { await server.close(); });

async function run(overrides = {}) {
  const response = await server.fetch('https://github-branch.test/', {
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

function reference(ref = 'refs/heads/main', object = { type: 'commit', sha }) {
  return { ref, object };
}

function assertSafeFailure(result) {
  assert.equal(result.status, 503);
  assert.equal(typeof result.error, 'string');
  assert.equal(result.error, 'GitHub branch creation unavailable');
  assert.equal(Object.hasOwn(result, 'value'), false);
  for (const value of [settings.token, privateDetail, 'attacker.test']) {
    assert.ok(!result.error.includes(value), 'error must not expose secrets or upstream details');
  }
}

function baseResponse() { return Response.json(reference()); }

test('workerd creates unique UUID branches from the exact base SHA and fixed GitHub API contract', async () => {
  const branches = [];
  let calls = 0;
  await withFetch(async (url, init) => {
    calls++;
    const request = new Request(url, init);
    assert.equal(request.headers.get('Authorization'), `Bearer ${settings.token}`);
    assert.equal(request.headers.get('Accept'), 'application/vnd.github+json');
    assert.equal(request.headers.get('X-GitHub-Api-Version'), '2026-03-10');
    assert.equal(request.headers.get('User-Agent'), 'thomasfreudenberg-com-comments');
    if (request.method === 'GET') {
      assert.equal(request.url, `${baseUrl}/ref/heads%2Fmain`);
      assert.equal(await request.text(), '');
      return baseResponse();
    }
    assert.equal(request.method, 'POST');
    assert.equal(request.url, `${baseUrl}/refs`);
    assert.equal(request.headers.get('Content-Type'), 'application/json');
    const body = await request.json();
    assert.deepEqual(Object.keys(body).sort(), ['ref', 'sha']);
    assert.equal(body.sha, sha);
    assert.match(body.ref, /^refs\/heads\/comments\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    branches.push(body.ref.slice('refs/heads/'.length));
    return Response.json(reference(body.ref), { status: 201 });
  }, async () => {
    for (let index = 0; index < 2; index++) {
      const result = await run();
      assert.equal(result.status, 200);
      assert.equal(result.value, branches[index]);
      assert.deepEqual(result.requestOptions, Array(2).fill({ redirect: 'manual', signal: true }));
    }
  });
  assert.equal(calls, 4);
  assert.equal(new Set(branches).size, 2);
});

test('invalid settings and URL/header injection fail before any network request', async () => {
  let calls = 0;
  const invalid = [
    { owner: '' }, { owner: 123 }, { owner: 'owner/repo' }, { owner: 'owner.name' }, { owner: 'owner\n' },
    { owner: '../other' }, { owner: 'owner?scope=all' }, { owner: 'owner\r\nInjected: value' },
    { repository: '' }, { repository: 123 }, { repository: 'repo/other' }, { repository: 'repo\n' },
    { repository: '..' }, { repository: '.' }, { repository: 'repo#fragment' }, { repository: 'repo%2fother' },
    { baseBranch: '' }, { baseBranch: 123 }, { baseBranch: 'feature/nested' }, { baseBranch: 'main\n' },
    { baseBranch: '..' }, { baseBranch: '.' }, { baseBranch: 'main?scope=all' },
    { baseBranch: 'main%2fother' }, { baseBranch: 'main\nInjected: value' },
    { token: '' }, { token: 123 }, { token: 'with spaces' }, { token: 'secret\r\nHeader: value' },
    { token: 'nul\u0000token' }, { token: 'non-ascii-ä' }, { token: 'delete\u007ftoken' }
  ];
  await withFetch(() => { calls++; throw new Error(privateDetail); }, async () => {
    for (const overrides of invalid) assertSafeFailure(await run(overrides));
  });
  assert.equal(calls, 0);
});

test('base lookup network/HTTP/redirect failures never create a branch or retry', async () => {
  const statuses = [201, 301, 302, 303, 307, 308, 400, 401, 403, 404, 409, 422, 429, 500, 503];
  for (const status of [null, ...statuses]) {
    let calls = 0;
    await withFetch(async () => {
      calls++;
      if (status === null) throw new Error(`${privateDetail} ${settings.token}`);
      return new Response(`${privateDetail} ${settings.token}`, {
        status, headers: { Location: 'https://attacker.test/steal' }
      });
    }, async () => { assertSafeFailure(await run()); });
    assert.equal(calls, 1);
  }
});

test('branch creation network/HTTP/collision/redirect failures are sanitized and never retried', async () => {
  for (const status of [null, 200, 301, 302, 303, 307, 308, 400, 401, 403, 404, 409, 422, 429, 500, 503]) {
    let calls = 0;
    await withFetch(async () => {
      if (++calls === 1) return baseResponse();
      if (status === null) throw new Error(`${privateDetail} ${settings.token}`);
      return new Response(`${privateDetail} ${settings.token}`, {
        status, headers: { Location: 'https://attacker.test/steal' }
      });
    }, async () => { assertSafeFailure(await run()); });
    assert.equal(calls, 2);
  }
});

test('invalid base JSON, reference, object type and SHA fail closed before POST', async () => {
  const bodies = [
    'not-json', 'null', '[]', '{}', JSON.stringify({ ref: 'refs/heads/main' }),
    ...[null, {}, { sha }, { type: 'tag', sha },
      ...[null, 123, '', 'a'.repeat(39), 'a'.repeat(41), 'z'.repeat(40), 'a'.repeat(40) + '\n'].map(value => ({ type: 'commit', sha: value }))
    ].map(object => JSON.stringify(reference('refs/heads/main', object))),
    JSON.stringify(reference('refs/heads/other')), JSON.stringify(reference('refs/tags/main'))
  ];
  for (const body of bodies) {
    let calls = 0;
    await withFetch(async () => { calls++; return new Response(body); }, async () => {
      assertSafeFailure(await run());
    });
    assert.equal(calls, 1);
  }
});

test('creation response must confirm the exact new ref, commit type and original SHA', async () => {
  const variants = [
    () => 'not-json', () => 'null', () => '[]', () => '{}',
    body => JSON.stringify(reference(`${body.ref}-other`)),
    body => JSON.stringify(reference(body.ref, null)),
    body => JSON.stringify(reference(body.ref, { sha })),
    body => JSON.stringify(reference(body.ref, { type: 'tag', sha })),
    ...[null, 123, 'b'.repeat(40), 'a'.repeat(39), 'z'.repeat(40)].map(value =>
      body => JSON.stringify(reference(body.ref, { type: 'commit', sha: value })))
  ];
  for (const variant of variants) {
    let calls = 0;
    await withFetch(async (url, init) => {
      if (++calls === 1) return baseResponse();
      return new Response(variant(JSON.parse(init.body)), { status: 201 });
    }, async () => { assertSafeFailure(await run()); });
    assert.equal(calls, 2);
  }
});

test('both GitHub responses enforce the 64 KiB body limit without content-length', async () => {
  for (const stage of [1, 2]) {
    let calls = 0;
    await withFetch(async (url, init) => {
      calls++;
      if (calls !== stage) return baseResponse();
      const body = { ...reference(stage === 1 ? 'refs/heads/main' : JSON.parse(init.body).ref), padding: 'x'.repeat(65536) };
      return new Response(JSON.stringify(body), { status: stage === 1 ? 200 : 201 });
    }, async () => { assertSafeFailure(await run()); });
    assert.equal(calls, stage);
  }
});

for (const stage of [1, 2]) {
  for (const stallBody of [false, true]) {
    test(`stage ${stage} ${stallBody ? 'response body' : 'fetch'} deadline is five seconds`, { timeout: 10000 }, async () => {
      let calls = 0;
      await withFetch(async () => {
        if (++calls !== stage) return baseResponse();
        if (!stallBody) return new Promise(() => {});
        return new Response(new ReadableStream({
          start(controller) { controller.enqueue(new TextEncoder().encode('{"private":"')); }
        }), { status: stage === 1 ? 200 : 201 });
      }, async () => {
        const start = Date.now();
        assertSafeFailure(await run());
        const elapsed = Date.now() - start;
        assert.ok(elapsed >= 4500 && elapsed < 9000, `unexpected timeout duration: ${elapsed}ms`);
      });
      assert.equal(calls, stage);
    });
  }
}
