const assert = require('node:assert/strict');
const { after, before, test } = require('node:test');
const { createTestHarness } = require('wrangler');
const { stringify } = require('yaml');

const server = createTestHarness({ workers: [{ configPath: './tests/fixtures/github-submission.wrangler.jsonc' }] });
const id = '01234567-89ab-4cde-8fab-0123456789ab';
const branch = `comments/${id}`;
const baseSha = 'a1'.repeat(20);
const fileSha = 'b2'.repeat(20);
const blobSha = 'c3'.repeat(20);
const settings = { owner: 'test-owner', repository: 'test_repository.github', baseBranch: 'main',
  token: 'ghs_local_submission_test_only', slug: 'article',
  comment: { id, message: 'Hello 😀', name: 'Reader', email: '', url: '', date: '2026-11-01T12:00:00.000Z' } };
const path = `_data/comments/${settings.slug}/comment-${id}.yml`;
const url = `https://github.com/${settings.owner}/${settings.repository}/pull/42`;
const repo = { full_name: `${settings.owner}/${settings.repository}` };
const pr = (state = 'open') => ({ number: 42, html_url: url, state,
  head: { ref: branch, sha: fileSha, repo }, base: { ref: 'main', repo } });

before(async () => { await server.listen(); });
after(async () => { await server.close(); });

async function run(overrides = {}) {
  const response = await server.fetch('https://submission.test/', { method: 'POST',
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...settings, ...overrides }) });
  return { status: response.status, ...await response.json() };
}

async function withFetch(stub, action) {
  const original = globalThis.fetch;
  globalThis.fetch = stub;
  try { return await action(); } finally { globalThis.fetch = original; }
}

function failure(result) {
  assert.equal(result.status, 503);
  assert.equal(result.error, 'GitHub comment submission unavailable');
  assert.ok(!result.error.includes(settings.token));
}

function mock() {
  const state = { branch: false, content: null, pull: null, calls: [], lose: null, failGet: null, pulls: null, compare: null };
  const ref = sha => ({ ref: `refs/heads/${branch}`, object: { type: 'commit', sha } });
  const handler = async (target, init) => {
    const request = new Request(target, init);
    const parsed = new URL(request.url);
    const route = decodeURIComponent(parsed.pathname.replace(`/repos/${settings.owner}/${settings.repository}`, ''));
    const method = request.method;
    state.calls.push(`${method} ${route}`);
    if (method === 'GET' && state.failGet && route.includes(state.failGet.route)) return new Response('private', { status: state.failGet.status });
    let result;
    if (method === 'GET' && route === '/pulls') {
      assert.equal(parsed.searchParams.get('state'), 'all');
      assert.equal(parsed.searchParams.get('head'), `${settings.owner}:${branch}`);
      assert.equal(parsed.searchParams.get('base'), 'main');
      assert.equal(parsed.searchParams.get('per_page'), '2');
      result = Response.json(state.pulls ?? (state.pull ? [state.pull] : []));
    } else if (method === 'GET' && route === `/git/ref/heads/${branch}`) {
      result = state.branch ? Response.json(state.branchRef ?? ref(state.content ? fileSha : baseSha)) : new Response('', { status: 404 });
    } else if (method === 'GET' && route === '/git/ref/heads/main') {
      result = Response.json({ ref: 'refs/heads/main', object: { type: 'commit', sha: baseSha } });
    } else if (method === 'GET' && route.startsWith('/contents/')) {
      assert.ok([baseSha, fileSha].includes(parsed.searchParams.get('ref')), 'read must use immutable SHA');
      result = state.content && route === `/contents/${path}` ? Response.json({ type: 'file', name: `comment-${id}.yml`,
        path, sha: blobSha, size: Buffer.from(state.content, 'base64').length, encoding: 'base64', content: state.content,
        ...(state.contentPadding ? { padding: 'x'.repeat(state.contentPadding) } : {}) }) : new Response('', { status: 404 });
    } else if (method === 'GET' && route.startsWith('/compare/')) {
      result = Response.json(state.comparison ?? { status: state.content ? 'ahead' : 'identical', ahead_by: state.content ? 1 : 0,
        total_commits: state.content ? 1 : 0, files: state.compare ?? (state.content ? [{ filename: path }] : []) });
    } else if (method === 'POST' && route === '/git/refs') {
      const body = await request.json();
      assert.deepEqual(body, { ref: `refs/heads/${branch}`, sha: baseSha });
      state.branch = true;
      result = Response.json(ref(baseSha), { status: 201 });
    } else if (method === 'PUT' && route === `/contents/${path}`) {
      const body = await request.json();
      assert.equal(body.branch, branch);
      state.content = body.content;
      result = Response.json({ content: { type: 'file', name: `comment-${id}.yml`, path, sha: blobSha,
        size: Buffer.from(body.content, 'base64').length }, commit: { sha: fileSha } }, { status: 201 });
    } else if (method === 'POST' && route === '/pulls') {
      state.pull = pr();
      result = Response.json(state.pull, { status: 201 });
    } else throw new Error(`Unexpected request ${method} ${route}`);
    if (method !== 'GET' && state.lose === method + ' ' + route) {
      state.lose = null;
      throw new Error('lost response with private upstream details');
    }
    return result;
  };
  return { state, handler };
}

const mutations = calls => calls.filter(call => !call.startsWith('GET '));

test('initial submission creates once; identical retry preserves original date without writes', async () => {
  const { state, handler } = mock();
  await withFetch(handler, async () => {
    const initial = await run();
    assert.deepEqual(initial.value, { number: 42, url }, `initial result ${JSON.stringify(initial)}, calls ${JSON.stringify(state.calls)}`);
    assert.equal(mutations(state.calls).length, 3);
    const saved = state.content;
    state.calls = [];
    assert.deepEqual((await run({ comment: { ...settings.comment, date: '2026-11-02T12:00:00.000Z' } })).value, { number: 42, url });
    assert.deepEqual(mutations(state.calls), []);
    assert.equal(state.content, saved);
  });
});

test('a retry recognizes a previous quoted _id record without rewriting it', async () => {
  const { state, handler } = mock();
  const { id, ...fields } = settings.comment;
  const legacy = stringify({ _id: id, ...fields }, { defaultStringType: 'QUOTE_DOUBLE' });
  state.content = Buffer.from(legacy).toString('base64');
  state.pull = pr();
  await withFetch(handler, async () => {
    assert.deepEqual((await run()).value, { number: 42, url });
    assert.deepEqual(mutations(state.calls), []);
  });
});

for (const lost of ['POST /git/refs', `PUT /contents/${path}`, 'POST /pulls']) {
  test(`lost ${lost} response is not retried automatically and user retry resumes`, async () => {
    const { state, handler } = mock();
    state.lose = lost;
    await withFetch(handler, async () => {
      failure(await run());
      assert.equal(state.calls.filter(call => call === lost).length, 1);
      state.calls = [];
      assert.deepEqual((await run()).value, { number: 42, url });
      assert.equal(state.calls.filter(call => call === lost).length, 0);
      if (lost === 'POST /git/refs') assert.ok(state.calls.some(call => call.startsWith('GET /compare/')));
    });
  });
}

test('conflicting content or a second slug cannot reuse an existing submission', async () => {
  const { state, handler } = mock();
  await withFetch(handler, async () => {
    assert.equal((await run()).status, 200);
    for (const change of [{ comment: { ...settings.comment, message: 'different' } }, { slug: 'other' }]) {
      state.calls = [];
      failure(await run(change));
      assert.deepEqual(mutations(state.calls), []);
    }
    state.pull = null;
    state.calls = [];
    failure(await run({ slug: 'other' }));
    assert.deepEqual(mutations(state.calls), []);
  });
});

test('closed PR remains reusable even after its branch is deleted', async () => {
  const { state, handler } = mock();
  await withFetch(handler, async () => {
    assert.equal((await run()).status, 200);
    state.pull = pr('closed');
    state.branch = false;
    state.calls = [];
    assert.deepEqual((await run()).value, { number: 42, url });
    assert.deepEqual(mutations(state.calls), []);
    assert.ok(!state.calls.some(call => call.includes('/git/ref/heads/comments/')));
  });
});

test('GET errors other than 404 never mean absence', async () => {
  for (const route of ['/pulls', '/git/ref/heads/comments/']) for (const status of [401, 503]) {
    const { state, handler } = mock();
    state.failGet = { route, status };
    await withFetch(handler, async () => failure(await run()));
    assert.deepEqual(mutations(state.calls), []);
  }
});

test('ambiguous and malformed existing pull requests fail closed', async () => {
  for (const pulls of [[pr(), pr()], [{}], [pr('unknown')], [{ ...pr(), html_url: 'https://attacker.test/' }],
    [{ ...pr(), head: { ...pr().head, sha: 'bad' } }], [{ ...pr(), base: { ...pr().base, repo: { full_name: 'other/repo' } } }]]) {
    const { state, handler } = mock();
    state.pulls = pulls;
    await withFetch(handler, async () => failure(await run()));
    assert.deepEqual(mutations(state.calls), []);
  }
});

test('invalid runtime settings fail before any network request', async () => {
  const cases = [{ owner: '../owner' }, { repository: 'other/repo' }, { baseBranch: '../main' },
    { token: 'bad token' }, { slug: '../article' }, { comment: null },
    { comment: { ...settings.comment, id: 'invalid' } },
    { comment: { ...settings.comment, message: 7 } },
    { comment: { ...settings.comment, message: '😀'.repeat(16384) } },
    { comment: { ...settings.comment, email: 'not-a-hash' } },
    { comment: { ...settings.comment, date: 'invalid' } }];
  for (const overrides of cases) {
    const { state, handler } = mock();
    await withFetch(handler, async () => failure(await run(overrides)));
    assert.deepEqual(state.calls, []);
  }
});

test('altered or malformed stored comments fail without writes', async () => {
  const { state, handler } = mock();
  await withFetch(handler, async () => {
    assert.equal((await run()).status, 200);
    const changed = fields => stringify({ ...settings.comment, ...fields });
    const variants = [
      changed({ id: '11234567-89ab-4cde-8fab-0123456789ab' }), changed({ _id: id }),
      changed({ message: 'Different' }), changed({ name: 'Different' }),
      changed({ email: 'a'.repeat(64) }), changed({ url: 'https://example.com/' }),
      changed({ date: 'not-a-date' }),
      'invalid: [yaml', Buffer.from([0xc3, 0x28])
    ];
    for (const text of variants) {
      state.content = Buffer.from(text).toString('base64');
      state.calls = [];
      failure(await run());
      assert.deepEqual(mutations(state.calls), []);
    }
    state.content = 'not-valid-base64!';
    state.calls = [];
    failure(await run());
    assert.deepEqual(mutations(state.calls), []);
  });
});

test('contents and comparison GET failures do not become absence', async () => {
  for (const route of ['/contents/', '/compare/']) for (const status of [401, 503]) {
    const { state, handler } = mock();
    state.branch = true;
    state.failGet = { route, status };
    await withFetch(handler, async () => failure(await run()));
    assert.deepEqual(mutations(state.calls), []);
  }
});

test('a branch with missing file requires a confirmed unchanged comparison', async () => {
  for (const comparison of [{ files: [] }, { status: 'ahead', ahead_by: 0, total_commits: 0, files: [] },
    { status: 'identical', ahead_by: 1, total_commits: 0, files: [] },
    { status: 'identical', ahead_by: 0, total_commits: 1, files: [] },
    { status: 'identical', ahead_by: 0, total_commits: 0, files: [{ filename: 'other' }] }]) {
    const { state, handler } = mock();
    state.branch = true;
    state.comparison = comparison;
    await withFetch(handler, async () => failure(await run()));
    assert.deepEqual(mutations(state.calls), []);
  }
});

test('a large valid comment survives the larger encoded contents response on retry', async () => {
  const { state, handler } = mock();
  const comment = { ...settings.comment, message: 'A' + '\u2028'.repeat(9999) };
  await withFetch(handler, async () => {
    assert.deepEqual((await run({ comment })).value, { number: 42, url });
    assert.ok(state.content.length > 65536);
    state.calls = [];
    assert.deepEqual((await run({ comment })).value, { number: 42, url });
    assert.deepEqual(mutations(state.calls), []);
    state.contentPadding = 131073;
    state.calls = [];
    failure(await run({ comment }));
    assert.deepEqual(mutations(state.calls), []);
  });
});

test('malformed existing branch reference fails before writes', async () => {
  const { state, handler } = mock();
  state.branch = true;
  state.branchRef = { ref: `refs/heads/${branch}`, object: { type: 'commit', sha: 'invalid' } };
  await withFetch(handler, async () => failure(await run()));
  assert.deepEqual(mutations(state.calls), []);
});
