// Offline Pulumi declarations only. No CLI, stack, credentials or provider requests.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const { parse } = require('yaml');
const { runtime, isSecret } = require('@pulumi/pulumi');
require('ts-node').register({ project: 'infra/tsconfig.json', transpileOnly: true });
const { hostingStage } = require('../infra/hosting.ts');
const { verifyLegacyRoutes } = require('../infra/legacy-routes.ts');
const { declareWebsiteHosts } = require('../infra/website-dns.ts');
const { declareWebsiteRules } = require('../infra/website-rules.ts');

const apex = 'example.com';
const www = 'www.' + apex;
const zoneId = 'c'.repeat(32);
const service = 'site';
const productionWidget = { name: 'site-prod-comments-apex', mode: 'managed', domains: [apex] };
const record = (name, n) => ({
  id: (name === www ? 'a' : 'b').repeat(29) + n, type: 'A', name,
  content: `185.199.${n}.153`, ttl: 1, proxied: true
});
const pages = [record(www, 109), ...[108, 109, 110, 111].map(n => record(apex, n))];
const placeholder = { ...pages[0], content: '192.0.2.1' };
const redirected = [placeholder, ...pages.slice(1)];
const entrypoint = { id: 'd'.repeat(32), kind: 'zone', phase: 'http_request_dynamic_redirect' };
const domain = hostname => ({ hostname, zoneId, service, enabled: true, previewsEnabled: false });
const legacyRoutes = [apex, '*.' + apex].map((host, i) => ({
  id: String(i + 1).repeat(32), pattern: host + '/blog/*', script: 'redirects'
}));

async function plan(stage, { dns = pages, routes = legacyRoutes, domains = [], scripts = [{ id: service, hasAssets: true }],
  widgets = [productionWidget], rulesets = [entrypoint], rules = [] } = {}) {
  const hosting = hostingStage(stage);
  const resources = {};
  await runtime.setMocks({
    call({ token, inputs }) {
      switch (token.split(':').pop()) {
        case 'getWorkersRoutes': return { results: routes };
        case 'getRulesets': return { rulesets };
        case 'getRuleset':
          assert.deepEqual(inputs, { zoneId, id: entrypoint.id });
          return { rules };
        case 'getDnsRecords': return { results: dns.filter(r => r.name === inputs.name.exact) };
        case 'getWorkersCustomDomains': return { results: domains };
        case 'getWorkersScripts': return { results: scripts };
        case 'getTurnstileWidgets': return { results: widgets };
        default: throw new Error('Unexpected lookup: ' + token);
      }
    },
    newResource: ({ name, inputs }) => ({ id: name, state: inputs })
  });
  let rejected;
  await runtime.runInPulumiStack(async () => {
    runtime.registerStackTransformation(({ name, props, opts }) => {
      const inputs = Object.fromEntries(Object.entries(props).filter(([, value]) => value !== undefined));
      resources[name] = { props: inputs, protect: opts.protect, id: opts.import };
    });
    const settings = { hosting, domainName: apex, accountId: 'account', service, zoneId, productionWidgetName: productionWidget.name,
      adopt: stage === 'adopt' || stage === 'github-pages' };
    // Let Pulumi finish its stack outputs before propagating expected guard failures.
    try {
      await verifyLegacyRoutes(settings);
      await declareWebsiteHosts(settings);
    } catch (error) {
      rejected = error;
      return;
    }
    declareWebsiteRules(settings);
  });
  if (rejected) {
    assert.deepEqual(resources, {});
    throw rejected;
  }
  return resources;
}

const wwwRecord = 'website-www';
const apexRecords = [108, 109, 110, 111].map(n => 'website-apex-' + n);
const wwwDomain = 'website-www-domain';
const apexDomain = 'website-apex-domain';
const redirects = 'website-canonical-redirect';
const limit = 'comment-edge-rate-limit';

test('default stack isolates the two protected widgets and their public and secret outputs', async () => {
  const { config } = parse(readFileSync('infra/Pulumi.yaml', 'utf8'));
  const preview = config.commentHostname.default;
  assert.equal(config.websiteHosting.default, 'turnstile');
  const accountId = 'a'.repeat(32);
  const declarations = {};
  await runtime.setMocks({
    call({ token }) {
      switch (token.split(':').pop()) {
        case 'getZones': return { results: [{ id: zoneId, name: apex, account: { id: accountId } }] };
        case 'getWebAnalyticsSites': return { results: [{ siteTag: 'b'.repeat(32), ruleset: { zoneTag: zoneId } }] };
        case 'getWorkersRoutes': return { results: legacyRoutes };
        default: throw new Error('Unexpected lookup: ' + token);
      }
    },
    newResource({ name, inputs }) {
      const state = { ...inputs };
      if (inputs.domains) Object.assign(state, { sitekey: name + '-public', secret: name + '-private' });
      return { id: name, state };
    }
  }, service, 'prod');
  runtime.setAllConfig({
    'site:domainName': apex, 'site:commentHostname': preview, 'site:websiteHosting': config.websiteHosting.default,
    'cloudflare:apiToken': 'mock'
  });
  await runtime.runInPulumiStack(async () => {
    runtime.registerStackTransformation(({ name, props, opts }) => {
      declarations[name] = { protect: opts.protect, ignoreChanges: opts.ignoreChanges, domains: props.domains, name: props.name };
    });
    const outputs = require('../infra/index.ts');
    assert.equal(outputs.turnstileHostname, preview);
    assert.equal(outputs.productionTurnstileHostname, apex);
    for (const [prefix, id] of [['turnstile', 'comment-turnstile'], ['productionTurnstile', 'production-comment-turnstile']]) {
      const key = outputs[prefix + 'SiteKey'];
      const secret = outputs[prefix + 'SecretKey'];
      assert.equal(await key.promise(), id + '-public');
      assert.equal(await secret.promise(), id + '-private');
      assert.equal(await isSecret(key), false);
      assert.equal(await isSecret(secret), true);
    }
  });
  assert.deepEqual(Object.keys(declarations).sort(), ['cloudflare', 'comment-turnstile', 'production-comment-turnstile', 'website-analytics']);
  assert.deepEqual(declarations['website-analytics'].ignoreChanges, ['enabled']);
  assert.ok(declarations['comment-turnstile'].protect && declarations['production-comment-turnstile'].protect);
  assert.equal(declarations['comment-turnstile'].name, 'site-prod-comments');
  assert.deepEqual(declarations['comment-turnstile'].domains, [preview]);
  assert.equal(declarations['production-comment-turnstile'].name, productionWidget.name);
  assert.deepEqual(declarations['production-comment-turnstile'].domains, [apex]);
});

test('only the five protected Pages addresses are import candidates in either preview', async () => {
  await assert.rejects(plan('adopt', { widgets: [] }), /Turnstile/);
  const adopted = await plan('adopt');
  assert.equal(Object.keys(adopted).length, 5);
  const baseline = await plan('github-pages');
  assert.deepEqual(Object.keys(baseline).sort(), [wwwRecord, ...apexRecords, redirects].sort());
  for (const [i, name] of [wwwRecord, ...apexRecords].entries()) {
    const { id, ...dns } = pages[i];
    assert.deepEqual(adopted[name], { props: { ...dns, zoneId }, protect: true, id: zoneId + '/' + id });
    assert.deepEqual(baseline[name], adopted[name]);
  }
});

test('read-only route checks reject missing, duplicate, retargeted or truncated inventories', async () => {
  const [root, wildcard] = legacyRoutes;
  for (const routes of [[root], [wildcard], [...legacyRoutes, root], [root, { ...wildcard, script: 'other' }]]) {
    await assert.rejects(plan('adopt', { routes }), /Expected one existing route/);
  }
  await assert.rejects(plan('pages', { routes: Array(1000).fill(root) }), /incomplete inventory/);
});

test('each step changes only the intended resources; reverse the actual sequence back to Pages', async () => {
  let previous = await plan('pages');
  const initial = previous;
  async function step(stage, ...changed) {
    // Feed the previous declarations back as the live inventory.
    const props = Object.values(previous).map(r => r.props);
    const dns = props.filter(p => p.type === 'A').map(p =>
      [...pages, placeholder].find(r => r.name === p.name && r.content === p.content));
    const domains = props.filter(p => p.hostname);
    const next = await plan(stage, { dns, domains, rules: previous[redirects]?.props.rules });
    assert.equal(next[wwwRecord].protect, true);
    assert.equal(next[wwwDomain], undefined);
    const untouched = obj => Object.fromEntries(Object.entries(obj).filter(([name]) => !changed.includes(name)));
    assert.deepEqual(untouched(next), untouched(previous), stage);
    for (const name of changed) {
      assert.notDeepEqual(next[name], previous[name], stage + ': ' + name);
      if (!next[name]) assert.equal(previous[name].protect, false, 'protected deletion at ' + stage);
      if (!previous[name]) assert.equal(next[name].protect, true, 'unprotected creation at ' + stage);
    }
    for (const r of Object.values(next)) assert.equal(r.id, undefined, 'unexpected import at ' + stage);
    previous = next;
  }
  await step('redirects', redirects);
  assert.deepEqual(previous[redirects].props.rules.map(r => r.ref), ['legacy_rss_to_feed', 'www_to_apex']);
  const [rss, canonical] = previous[redirects].props.rules;
  assert.deepEqual(rss.actionParameters.fromValue, {
    statusCode: 301, preserveQueryString: false, targetUrl: { value: 'https://example.com/feed.xml' }
  });
  assert.equal(canonical.expression, 'http.host eq "www.example.com"');
  assert.deepEqual(canonical.actionParameters.fromValue, {
    statusCode: 308, preserveQueryString: true,
    targetUrl: { expression: 'concat("https://example.com", raw.http.request.uri.path)' }
  });
  await step('www-redirect', wwwRecord);
  assert.deepEqual(previous[wwwRecord].props, { ...initial[wwwRecord].props, content: '192.0.2.1' });
  await step('rate-limit', limit);
  await step('release-apex-dns', ...apexRecords);
  await step('detach-apex', ...apexRecords);
  await step('workers', apexDomain);
  assert.deepEqual(Object.keys(previous).sort(), [wwwRecord, apexDomain, redirects, limit].sort());
  assert.equal(previous[apexDomain].props.hostname, apex);
  await step('release-apex-domain', apexDomain);
  await step('detach-apex', apexDomain);
  await step('restore-apex', ...apexRecords);
  await step('release-rate-limit', limit);
  await step('www-redirect', limit);
  await step('restore-www', wwwRecord);
  assert.deepEqual(previous[wwwRecord], initial[wwwRecord]);
  await step('release-redirects', redirects);
  await step('pages', redirects);
  assert.deepEqual(previous, initial);
});

test('check both redirects before changing www and allow idempotent retries and recovery', async () => {
  const rules = (await plan('redirects'))[redirects].props.rules;
  for (const rulesets of [[], [entrypoint, entrypoint], [{ ...entrypoint, id: '' }], [{ ...entrypoint, kind: 'custom' }],
    [entrypoint, ...Array(999).fill({ phase: 'other' })]]) {
    await assert.rejects(plan('www-redirect', { rulesets, rules }), /redirect entrypoint/);
  }
  for (const mutate of [
    r => r.pop(), r => r.reverse(), r => { r[0].expression = 'true'; },
    r => { r[0].actionParameters.fromValue.targetUrl.value = 'https://www.example.com/feed.xml'; },
    r => { r[1].enabled = false; }, r => { r[1].expression = 'false'; },
    r => { r[1].actionParameters.fromValue.statusCode = 302; },
    r => { r[1].actionParameters.fromValue.preserveQueryString = false; },
    r => { r[1].actionParameters.fromValue.targetUrl.expression = 'http.host'; }
  ]) {
    const changed = structuredClone(rules);
    mutate(changed);
    await assert.rejects(plan('www-redirect', { rules: changed }), /live www redirect/);
  }
  const switched = await plan('www-redirect', { rules });
  assert.deepEqual(await plan('www-redirect', { dns: redirected, rules }), switched);
  // A broken redirect must not block putting the Pages address back.
  const restored = await plan('restore-www', { dns: redirected, rulesets: [] });
  assert.deepEqual(restored, await plan('restore-www'));
  assert.deepEqual(restored, await plan('redirects'));
});

test('www stays protected at the expected address and never has a Worker binding', async () => {
  for (const stage of ['release-www-dns', 'detach-www', 'www-worker', 'release-www-domain']) {
    await assert.rejects(plan(stage), /Invalid websiteHosting/);
  }
  for (const stage of ['adopt', 'pages', 'redirects', 'release-redirects']) {
    await assert.rejects(plan(stage, { dns: redirected }), /DNS/);
  }
  for (const stage of ['rate-limit', 'release-apex-dns', 'workers']) {
    await assert.rejects(plan(stage), /DNS/);
  }
  for (const dns of [pages.slice(1), [...pages, pages[0]], [...pages, placeholder]]) {
    await assert.rejects(plan('restore-www', { dns }), /DNS/);
  }
  await assert.rejects(plan('www-redirect', { domains: [domain(www)] }), /Custom Domain/);
  await assert.rejects(plan('workers', { dns: [placeholder], domains: [domain(www)] }), /Custom Domain/);
});

test('a partially removed apex can be restored without touching www or reimporting survivors', async () => {
  const restored = await plan('restore-apex', { dns: [placeholder, ...pages.slice(2, 4)] });
  const healthy = await plan('rate-limit', { dns: redirected });
  assert.deepEqual(restored, healthy);
  assert.equal(restored[wwwRecord].protect, true);
  for (const name of apexRecords) {
    assert.equal(restored[name].id, undefined);
    assert.equal(restored[name].protect, true);
  }
  await assert.rejects(plan('rate-limit', { dns: [placeholder, ...pages.slice(2)] }), /Missing Pages/);
  await assert.rejects(plan('restore-apex', { dns: [placeholder], domains: [domain(apex)] }), /Detach/);
});

test('stop before taking over a nonempty apex or releasing DNS without a production target', async () => {
  await assert.rejects(plan('unknown'), /Invalid websiteHosting/);
  await assert.rejects(plan('workers', { dns: redirected }), /empty hostname/);
  for (const widgets of [[], [productionWidget, productionWidget],
    [{ ...productionWidget, domains: ['preview.example.com'] }],
    [{ ...productionWidget, domains: [apex, www] }]]) {
    await assert.rejects(plan('release-apex-dns', { dns: redirected, widgets }), /Turnstile/);
  }
  await assert.rejects(plan('detach-apex', { dns: redirected, scripts: [] }), /production Worker/);
  await assert.rejects(plan('workers', {
    dns: [placeholder], scripts: [{ id: service, hasAssets: false }]
  }), /production Worker/);
  await assert.rejects(plan('detach-apex', {
    dns: [placeholder], domains: [{ ...domain(apex), service: 'foreign' }]
  }), /owner/);
  for (const settings of [{ enabled: false }, { previewsEnabled: true }]) {
    await assert.rejects(plan('workers', {
      dns: [placeholder], domains: [{ ...domain(apex), ...settings }]
    }), /routing settings/);
  }
});

test('refuse unexpected DNS addresses, changed settings and truncated inventories even in recovery', async () => {
  for (const extra of [
    { ...pages[0], type: 'CNAME' }, { ...pages[0], type: 'AAAA' },
    { ...pages[0], proxied: false }, { ...pages[0], ttl: 300 },
    { ...pages[0], content: '192.0.2.2' }
  ]) {
    await assert.rejects(plan('restore-www', { dns: [extra, ...pages.slice(1)] }), /DNS/);
  }
  await assert.rejects(plan('detach-apex', { dns: [...redirected, pages[1]] }), /Duplicate/);
  await assert.rejects(plan('adopt', { dns: [...pages, ...Array(1000).fill(pages[1])] }), /Incomplete/);
});
