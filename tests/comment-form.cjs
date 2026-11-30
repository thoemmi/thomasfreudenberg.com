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
    valid: options.valid !== false,
    reportValidity() { return this.valid; },
    querySelector: () => button,
    addEventListener(type, handler) { assert.equal(type, 'submit'); this.submit = handler; },
    reset() { this.resetCount++; }
  };
  const widget = options.configured === false ? null : { dataset: { sitekey: 'test-sitekey' } };
  let removals = 0;
  const challenges = [], scripts = [], timers = new Map();
  let nextTimer = 0;
  const turnstile = {
    render(container, settings) {
      assert.equal(container, widget);
      assert.equal(settings.sitekey, 'test-sitekey');
      assert.equal(settings.retry, 'never');
      assert.equal(settings['refresh-expired'], 'never');
      assert.equal(settings['refresh-timeout'], 'never');
      assert.equal(settings['response-field'], false);
      if (options.challenge === 'throws') throw new Error('render failed');
      challenges.push(settings);
      if (options.challenge !== 'manual') queueMicrotask(() => settings.callback(form.fields['cf-turnstile-response']));
      return `widget-${challenges.length}`;
    },
    remove(id) { assert.match(id, /^widget-\d+$/); removals++; }
  };
  const window = { ...(options.script ? {} : { turnstile }) };
  const document = {
    getElementById: id => id === 'comment-worker-form' ? form : id === 'comment-turnstile' ? widget : notice,
    createElement(tag) { assert.equal(tag, 'script'); return { remove() { this.removed = true; } }; },
    head: { appendChild(script) {
      scripts.push(script);
      if (options.script === 'pending') return;
      queueMicrotask(() => {
        if (options.script === 'error') script.onerror();
        else { window.turnstile = turnstile; script.onload(); }
      });
    } }
  };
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
  vm.runInNewContext(readFileSync('_site/assets/js/comment-form.js', 'utf8'), {
    document, window, FormData, fetch, crypto,
    setTimeout(callback, delay) { const id = ++nextTimer; timers.set(id, { callback, delay }); return id; },
    clearTimeout(id) { timers.delete(id); }
  });
  return { form, notice, button, challenges, scripts, timers, removals: () => removals, generated: () => generated };
}

async function settleVerification() {
  for (let i = 0; i < 8; i++) await Promise.resolve();
}

test('page load, draft editing and invalid or unconfigured forms do not start Turnstile', async () => {
  for (const options of [{ script: 'load', valid: false }, { script: 'load', configured: false }]) {
    const fixture = formWith(() => { throw new Error('must not submit'); }, options);
    fixture.form.fields.message = 'An abandoned draft';
    assert.equal(fixture.scripts.length, 0);
    assert.equal(fixture.challenges.length, 0);
    await fixture.form.submit({ preventDefault() {} });
    assert.equal(fixture.scripts.length, 0);
    assert.equal(fixture.challenges.length, 0);
    assert.equal(fixture.generated(), 0);
    assert.equal(fixture.button.disabled, false);
  }
});

test('valid submission loads the script once and waits for a fresh callback token on every attempt', async () => {
  const payloads = [];
  const fixture = formWith(async (_url, init) => {
    payloads.push(JSON.parse(init.body));
    return { ok: false, status: 503 };
  }, { script: 'load', challenge: 'manual' });
  assert.equal(fixture.scripts.length, 0);
  for (const token of ['first-token', 'retry-token']) {
    const attempt = fixture.form.submit({ preventDefault() {} });
    await settleVerification();
    assert.equal(fixture.scripts.length, 1);
    assert.equal(fixture.scripts[0].src, 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit');
    assert.equal(fixture.scripts[0].async, true);
    assert.equal(fixture.button.disabled, true);
    assert.match(fixture.notice.textContent, /checking your submission/i);
    assert.equal(fixture.notice.hidden, false);
    assert.equal(payloads.length, fixture.challenges.length - 1);
    fixture.challenges.at(-1).callback(token);
    await attempt;
    assert.equal(fixture.button.disabled, false);
    assert.equal(fixture.timers.size, 0);
  }
  assert.deepEqual(payloads.map(p => p.turnstileToken), ['first-token', 'retry-token']);
  assert.deepEqual(payloads.map(p => p.submissionId), [submissionIds[0], submissionIds[0]]);
  assert.equal(fixture.removals(), 2);
  assert.equal(fixture.challenges.length, 2, 'Cleanup must not start another check');
  assert.equal(fixture.form.resetCount, 0);
});

test('script errors and load deadlines preserve the draft and allow another submission', async () => {
  for (const mode of ['error', 'pending']) {
    const options = { script: mode };
    const payloads = [];
    const fixture = formWith(async (_url, init) => { payloads.push(JSON.parse(init.body)); return { ok: false }; }, options);
    const attempt = fixture.form.submit({ preventDefault() {} });
    await settleVerification();
    if (mode === 'pending') {
      const timer = [...fixture.timers.values()].find(t => t.delay === 15000);
      assert.ok(timer);
      timer.callback();
    }
    await attempt;
    assert.equal(payloads.length, 0);
    assert.equal(fixture.generated(), 0);
    assert.equal(fixture.button.disabled, false);
    assert.equal(fixture.scripts[0].removed, true);
    assert.equal(fixture.timers.size, 0);
    assert.equal(fixture.form.fields.message, 'A comment');
    assert.equal(fixture.form.resetCount, 0);
    assert.match(fixture.notice.textContent, /security check could not be completed/i);
    options.script = 'load';
    await fixture.form.submit({ preventDefault() {} });
    assert.equal(payloads.length, 1);
    assert.equal(fixture.scripts.length, 2);
  }
});

test('challenge failure, expiry, timeout and render errors fail closed without a stuck button', async () => {
  for (const failure of ['error-callback', 'expired-callback', 'timeout-callback', 'deadline', 'throws']) {
    const fixture = formWith(() => { throw new Error('must not submit'); }, { challenge: failure === 'throws' ? 'throws' : 'manual' });
    const attempt = fixture.form.submit({ preventDefault() {} });
    await settleVerification();
    if (failure === 'deadline') {
      const timer = [...fixture.timers.values()].find(t => t.delay === 120000);
      assert.ok(timer);
      timer.callback();
    } else if (failure !== 'throws') fixture.challenges[0][failure]();
    await attempt;
    assert.equal(fixture.button.disabled, false);
    assert.equal(fixture.generated(), 0);
    assert.equal(fixture.timers.size, 0);
    assert.equal(fixture.removals(), failure === 'throws' ? 0 : 1);
    assert.equal(fixture.form.resetCount, 0);
    assert.match(fixture.notice.textContent, /security check could not be completed/i);
  }
});

test('duplicates during verification do not submit and current valid fields are read after verification', async () => {
  const payloads = [];
  const fixture = formWith(async (_url, init) => { payloads.push(JSON.parse(init.body)); return { ok: false }; }, { challenge: 'manual' });
  const attempt = fixture.form.submit({ preventDefault() {} });
  await settleVerification();
  fixture.form.fields.message = 'Edited while the security check runs';
  await fixture.form.submit({ preventDefault() {} });
  assert.equal(fixture.challenges.length, 1);
  assert.equal(fixture.generated(), 0);
  assert.equal(payloads.length, 0);
  fixture.challenges[0].callback('fresh-token');
  await attempt;
  assert.equal(payloads.length, 1);
  assert.equal(payloads[0].message, fixture.form.fields.message);
});

test('fields becoming invalid during verification are not submitted or erased', async () => {
  const fixture = formWith(() => { throw new Error('must not submit'); }, { challenge: 'manual' });
  const attempt = fixture.form.submit({ preventDefault() {} });
  await settleVerification();
  fixture.form.valid = false;
  fixture.challenges[0].callback('fresh-token');
  await attempt;
  assert.equal(fixture.generated(), 0);
  assert.equal(fixture.form.resetCount, 0);
  assert.equal(fixture.removals(), 1);
  assert.equal(fixture.button.disabled, false);
  assert.match(fixture.notice.textContent, /check the comment fields/i);
});

test('a late callback from a timed-out check cannot submit or replace the next check token', async () => {
  const payloads = [];
  const fixture = formWith(async (_url, init) => { payloads.push(JSON.parse(init.body)); return { ok: false }; }, { challenge: 'manual' });
  const first = fixture.form.submit({ preventDefault() {} });
  await settleVerification();
  [...fixture.timers.values()].find(t => t.delay === 120000).callback();
  await first;
  const retry = fixture.form.submit({ preventDefault() {} });
  await settleVerification();
  fixture.challenges[0].callback('late-token');
  await settleVerification();
  assert.equal(payloads.length, 0);
  fixture.challenges[1].callback('fresh-token');
  await retry;
  assert.deepEqual(payloads.map(p => p.turnstileToken), ['fresh-token']);
  assert.equal(fixture.removals(), 2);
});

test('real 503 response preserves entered values and reports unavailability', async () => {
  let call;
  const { form, notice, button, removals } = formWith((url, init) => {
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
  assert.equal(removals(), 1);
});

test('empty verification token does not submit, generate an ID, or erase the form', async () => {
  const { form, notice, button, removals, generated } = formWith(() => { throw new Error('must not submit'); });
  form.fields['cf-turnstile-response'] = '';
  await form.submit({ preventDefault() {} });
  assert.match(notice.textContent, /security check could not be completed/i);
  assert.equal(form.resetCount, 0);
  assert.equal(button.disabled, false);
  assert.equal(removals(), 1);
  assert.equal(generated(), 0);
});

test('rate rejection preserves content and the retry ID and gives a specific notice', async () => {
  const payloads = [];
  const { form, notice, removals, generated } = formWith(async (_url, init) => {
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
  assert.equal(removals(), 2);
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
  await settleVerification();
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
  assert.equal(fixture.removals(), 4);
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
  await settleVerification();
  fixture.form.fields.message = 'Edited while waiting';
  fixture.form.fields['cf-turnstile-response'] = 'replacement-token';
  await fixture.form.submit({ preventDefault() {} });
  assert.equal(payloads.length, 1);
  assert.equal(payloads[0].message, 'A comment');
  assert.equal(fixture.generated(), 1);
  responses[0]({ ok: false });
  await first;
  const next = fixture.form.submit({ preventDefault() {} });
  await settleVerification();
  assert.equal(payloads[1].message, 'Edited while waiting');
  assert.equal(payloads[1].submissionId, submissionIds[1]);
  responses[1]({ ok: false });
  await next;
  const retry = fixture.form.submit({ preventDefault() {} });
  await settleVerification();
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
    assert.equal(fixture.removals(), 1);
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
