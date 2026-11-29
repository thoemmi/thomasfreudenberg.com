const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const { after, before, test } = require('node:test');
const { createTestHarness } = require('wrangler');

const server = createTestHarness({ workers: [{ configPath: './wrangler.jsonc' }] });
before(async () => { await server.listen(); });
after(async () => { await server.close(); });

const submissionIds = [
  'd93d2f8a-19e6-4d21-b8cb-55b9a451a6bd',
  '7e37e1a1-0414-4de5-81d0-1bcd57890b76',
  '374421b0-70a1-48e3-a12b-d5a39439c282',
  'cd620d94-58b7-46da-91da-1770c1459b88',
  'c1a6dfa8-b7e3-4608-b25e-31a372b5035b',
  '2d2816a9-fdf5-43a7-9e9b-f95c0bc2e546'
];

function formWith(fetch, options = {}) {
  const notice = { hidden: true, textContent: '' };
  const button = { disabled: false };
  const form = {
    action: 'https://example.test/api/comments',
    fields: { slug: 'article-slug', name: 'Name', message: 'A comment', email: '', url: '', 'cf-turnstile-response': 'test-token' },
    resetCount: 0,
    querySelector: () => button,
    addEventListener(type, handler) { assert.equal(type, 'submit'); this.submit = handler; },
    reset() { this.resetCount++; }
  };
  const widget = {};
  let resets = 0;
  const document = { getElementById: id => id === 'comment-worker-form' ? form : id === 'comment-turnstile' ? widget : notice };
  const window = { turnstile: { reset(selector) { assert.equal(selector, '#comment-turnstile'); resets++; } } };
  class FormData {
    constructor(source) { this.source = source; }
    get(name) { return this.source.fields[name]; }
  }
  let generated = 0;
  const crypto = Object.hasOwn(options, 'crypto') ? options.crypto : {
    randomUUID() {
      assert.ok(generated < submissionIds.length, 'unexpected UUID generation');
      return submissionIds[generated++];
    }
  };
  vm.runInNewContext(readFileSync('_site/assets/js/comment-form.js', 'utf8'), { document, window, FormData, fetch, crypto });
  return { form, notice, button, resets: () => resets, generated: () => generated };
}

test('real 503 response preserves entered values and reports unavailability', async () => {
  let call;
  const { form, notice, button, resets } = formWith((url, init) => {
    call = { url, init };
    return server.fetch(url, { ...init, headers: { ...init.headers, Origin: new URL(url).origin } });
  });
  let prevented = false;
  await form.submit({ preventDefault() { prevented = true; } });
  assert.ok(prevented);
  assert.equal(call.url, 'https://example.test/api/comments');
  assert.equal(call.init.method, 'POST');
  assert.equal(call.init.mode, 'same-origin');
  assert.equal(call.init.redirect, 'error');
  assert.equal(call.init.headers['Content-Type'], 'application/json');
  const { 'cf-turnstile-response': token, ...fields } = form.fields;
  assert.deepEqual(JSON.parse(call.init.body), { ...fields, turnstileToken: token, submissionId: submissionIds[0] });
  assert.equal(form.resetCount, 0);
  assert.equal(notice.hidden, false);
  assert.match(notice.textContent, /currently unavailable/i);
  assert.equal(button.disabled, false);
  assert.equal(resets(), 1);
});

test('missing security token does not submit, generate an ID, or erase the form', async () => {
  const { form, notice, button, resets, generated } = formWith(() => { throw new Error('must not submit'); });
  form.fields['cf-turnstile-response'] = '';
  await form.submit({ preventDefault() {} });
  assert.match(notice.textContent, /complete the security check/i);
  assert.equal(form.resetCount, 0);
  assert.equal(button.disabled, false);
  assert.equal(resets(), 0);
  assert.equal(generated(), 0);
});

test('rate rejection preserves content and the retry ID and gives a specific notice', async () => {
  const payloads = [];
  const { form, notice, resets, generated } = formWith(async (_url, init) => {
    payloads.push(JSON.parse(init.body));
    return { ok: false, status: 429 };
  });
  await form.submit({ preventDefault() {} });
  assert.match(notice.textContent, /too many submission attempts.*wait a minute/i);
  assert.equal(form.resetCount, 0);
  form.fields['cf-turnstile-response'] = 'fresh-token';
  await form.submit({ preventDefault() {} });
  assert.equal(payloads[1].submissionId, payloads[0].submissionId);
  assert.equal(generated(), 1);
  assert.equal(resets(), 2);
});

test('optional email and website are included without clearing the form on failure', async () => {
  let payload;
  const { form, notice } = formWith(async (_url, init) => {
    payload = JSON.parse(init.body);
    return { ok: false };
  });
  form.fields.email = 'reader@example.test';
  form.fields.url = 'https://example.test/';
  await form.submit({ preventDefault() {} });
  assert.equal(payload.email, 'reader@example.test');
  assert.equal(payload.url, 'https://example.test/');
  assert.equal(form.resetCount, 0);
  assert.match(notice.textContent, /currently unavailable/i);
});

test('network failures preserve the form; a successful response is reported once', async () => {
  const failed = formWith(async () => { throw new Error('network unavailable'); });
  await failed.form.submit({ preventDefault() {} });
  assert.equal(failed.form.resetCount, 0);
  assert.match(failed.notice.textContent, /currently unavailable/i);
  assert.equal(failed.button.disabled, false);

  let finish;
  let calls = 0;
  const success = formWith(() => { calls++; return new Promise(resolve => { finish = resolve; }); });
  const first = success.form.submit({ preventDefault() {} });
  await success.form.submit({ preventDefault() {} });
  assert.equal(calls, 1);
  assert.equal(success.button.disabled, true);
  finish({ ok: true });
  await first;
  assert.equal(success.form.resetCount, 1);
  assert.match(success.notice.textContent, /submitted for review/i);
  assert.equal(success.button.disabled, false);
});

test('unchanged retries reuse the submission ID across failed responses, network errors, and token changes', async () => {
  const payloads = [];
  const fixture = formWith(async (_url, init) => {
    payloads.push(JSON.parse(init.body));
    if (payloads.length === 2) throw new Error('response lost');
    return { ok: false };
  });
  await fixture.form.submit({ preventDefault() {} });
  fixture.form.fields['cf-turnstile-response'] = 'replacement-token';
  await fixture.form.submit({ preventDefault() {} });
  fixture.form.fields['cf-turnstile-response'] = '';
  await fixture.form.submit({ preventDefault() {} });
  fixture.form.fields['cf-turnstile-response'] = 'another-token';
  await fixture.form.submit({ preventDefault() {} });
  assert.deepEqual(payloads.map(payload => payload.submissionId), Array(3).fill(submissionIds[0]));
  assert.deepEqual(payloads.map(payload => payload.turnstileToken), ['test-token', 'replacement-token', 'another-token']);
  assert.equal(fixture.generated(), 1);
  assert.equal(fixture.form.resetCount, 0);
  assert.equal(fixture.resets(), 3);
});

test('each of the five exact field values participates in submission identity', async () => {
  const payloads = [];
  const fixture = formWith(async (_url, init) => {
    payloads.push(JSON.parse(init.body));
    return { ok: false };
  });
  await fixture.form.submit({ preventDefault() {} });
  for (const field of ['slug', 'name', 'message', 'email', 'url']) {
    fixture.form.fields[field] += ' ';
    await fixture.form.submit({ preventDefault() {} });
  }
  assert.deepEqual(payloads.map(payload => payload.submissionId), submissionIds);
  assert.equal(fixture.generated(), 6);
  assert.equal(fixture.form.resetCount, 0);
});

test('changing content and then returning to an earlier value creates a new attempt', async () => {
  const payloads = [];
  const fixture = formWith(async (_url, init) => {
    payloads.push(JSON.parse(init.body));
    return { ok: false };
  });
  const original = fixture.form.fields.message;
  await fixture.form.submit({ preventDefault() {} });
  fixture.form.fields.message = 'Changed comment';
  await fixture.form.submit({ preventDefault() {} });
  fixture.form.fields.message = original;
  await fixture.form.submit({ preventDefault() {} });
  assert.deepEqual(payloads.map(payload => payload.submissionId), submissionIds.slice(0, 3));
});

test('a confirmed success releases the ID even when the next submission has identical content', async () => {
  const payloads = [];
  const fixture = formWith(async (_url, init) => {
    payloads.push(JSON.parse(init.body));
    return { ok: true };
  });
  await fixture.form.submit({ preventDefault() {} });
  // The reset fixture deliberately retains values to exercise identical content after success.
  await fixture.form.submit({ preventDefault() {} });
  assert.deepEqual(payloads.map(payload => payload.submissionId), submissionIds.slice(0, 2));
  assert.equal(fixture.form.resetCount, 2);
});

test('pending duplicate submits do not change the ID and edits apply to the next attempt', async () => {
  const payloads = [];
  const responses = [];
  const fixture = formWith((_url, init) => {
    payloads.push(JSON.parse(init.body));
    return new Promise(resolve => { responses.push(resolve); });
  });
  const first = fixture.form.submit({ preventDefault() {} });
  fixture.form.fields.message = 'Edited while waiting';
  fixture.form.fields['cf-turnstile-response'] = 'replacement-token';
  await fixture.form.submit({ preventDefault() {} });
  assert.equal(payloads.length, 1);
  assert.equal(payloads[0].message, 'A comment');
  assert.equal(fixture.generated(), 1);
  responses[0]({ ok: false });
  await first;
  const next = fixture.form.submit({ preventDefault() {} });
  assert.equal(payloads[1].message, 'Edited while waiting');
  assert.equal(payloads[1].submissionId, submissionIds[1]);
  responses[1]({ ok: false });
  await next;
  const retry = fixture.form.submit({ preventDefault() {} });
  assert.equal(payloads[2].submissionId, submissionIds[1]);
  responses[2]({ ok: false });
  await retry;
  assert.equal(fixture.generated(), 2);
  assert.equal(fixture.button.disabled, false);
});

test('edits without a security token do not replace an existing attempt', async () => {
  const payloads = [];
  const fixture = formWith(async (_url, init) => {
    payloads.push(JSON.parse(init.body));
    return { ok: false };
  });
  await fixture.form.submit({ preventDefault() {} });
  fixture.form.fields.message = 'Unsent edit';
  fixture.form.fields['cf-turnstile-response'] = '';
  await fixture.form.submit({ preventDefault() {} });
  fixture.form.fields.message = 'A comment';
  fixture.form.fields['cf-turnstile-response'] = 'replacement-token';
  await fixture.form.submit({ preventDefault() {} });
  assert.deepEqual(payloads.map(payload => payload.submissionId), [submissionIds[0], submissionIds[0]]);
  assert.equal(fixture.generated(), 1);
});

test('unavailable or failing secure randomness fails closed and preserves input', async () => {
  for (const crypto of [undefined, {}, { randomUUID() { throw new Error('randomness unavailable'); } }]) {
    let calls = 0;
    const fixture = formWith(() => { calls++; }, { crypto });
    const original = { ...fixture.form.fields };
    await fixture.form.submit({ preventDefault() {} });
    assert.equal(calls, 0);
    assert.deepEqual(fixture.form.fields, original);
    assert.equal(fixture.form.resetCount, 0);
    assert.equal(fixture.resets(), 0);
    assert.equal(fixture.button.disabled, false);
    assert.equal(fixture.notice.hidden, false);
    assert.match(fixture.notice.textContent, /currently unavailable/i);
  }
});

test('randomness failure on edited content cannot send the previous content ID', async () => {
  let attempts = 0;
  const crypto = { randomUUID() {
    if (attempts++ === 1) throw new Error('randomness unavailable');
    return submissionIds[attempts === 1 ? 0 : 1];
  } };
  const payloads = [];
  const fixture = formWith(async (_url, init) => {
    payloads.push(JSON.parse(init.body));
    return { ok: false };
  }, { crypto });
  await fixture.form.submit({ preventDefault() {} });
  fixture.form.fields.message = 'Changed comment';
  await fixture.form.submit({ preventDefault() {} });
  assert.equal(payloads.length, 1);
  assert.equal(fixture.form.fields.message, 'Changed comment');
  await fixture.form.submit({ preventDefault() {} });
  assert.equal(payloads[1].submissionId, submissionIds[1]);
  assert.equal(payloads[1].message, 'Changed comment');
});

test('separate form documents do not share submission identity', async () => {
  let generated = 0;
  const crypto = { randomUUID: () => submissionIds[generated++] };
  const payloads = [];
  const fetch = async (_url, init) => { payloads.push(JSON.parse(init.body)); return { ok: false }; };
  const first = formWith(fetch, { crypto });
  const second = formWith(fetch, { crypto });
  await first.form.submit({ preventDefault() {} });
  await second.form.submit({ preventDefault() {} });
  await first.form.submit({ preventDefault() {} });
  assert.deepEqual(payloads.map(payload => payload.submissionId), [submissionIds[0], submissionIds[1], submissionIds[0]]);
});
