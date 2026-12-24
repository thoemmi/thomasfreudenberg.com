const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');
const { parse } = require('yaml');

const deployment = parse(readFileSync('.github/workflows/deploy.yml', 'utf8'));
const validation = parse(readFileSync('.github/workflows/validate.yml', 'utf8'));
const publish = deployment.jobs.deploy.steps.at(-1);

test('only the final protected publish step references a deployment secret', () => {
  assert.equal(deployment.jobs.build.environment, undefined);
  assert.equal(deployment.jobs.deploy.environment.name, 'production');
  assert.equal(publish.env.CLOUDFLARE_API_TOKEN, '${{ secrets.CLOUDFLARE_API_TOKEN }}');
  assert.equal(publish.env.CLOUDFLARE_ACCOUNT_ID, '${{ vars.CLOUDFLARE_ACCOUNT_ID }}');
  assert.equal(publish.env.WRANGLER_LOG_SANITIZE, 'true');
  const withoutPublishSecret = structuredClone(deployment);
  delete withoutPublishSecret.jobs.deploy.steps.at(-1).env.CLOUDFLARE_API_TOKEN;
  for (const workflow of [validation, withoutPublishSecret]) {
    assert.doesNotMatch(JSON.stringify(workflow), /\$\{\{[^}]*\bsecrets\b|"secrets"\s*:/i);
    assert.deepEqual(workflow.permissions, { contents: 'read' });
  }
});

test('the credential-free build archives only the checked website and bundled Worker', () => {
  const steps = deployment.jobs.build.steps;
  const packageStep = steps.find(step => step.run?.startsWith('tar '));
  assert.equal(packageStep.run,
    'tar --create --gzip --file "$RUNNER_TEMP/website.tar.gz" _site .wrangler/production/index.js .wrangler/production/index.js.map');
  const artifactStep = steps.find(step => step.id === 'artifact');
  assert.equal(artifactStep.with.path, '${{ runner.temp }}/website.tar.gz');
  const buildStep = steps.find(step => step.uses?.startsWith('devcontainers/ci@'));
  assert.equal(buildStep.with.inheritEnv, false);
  assert.equal(buildStep.with.push, 'never');
  assert.match(buildStep.with.runCmd, /npm test && node tests\/hosting\.cjs local && npx --no-install wrangler deploy --config wrangler\.production\.jsonc --dry-run/);
  assert.ok(steps.indexOf(buildStep) < steps.indexOf(packageStep));
});

test('only the deployment build forwards the public Turnstile key and requires it inside the container', t => {
  const build = deployment.jobs.build.steps.find(step => step.uses?.startsWith('devcontainers/ci@'));
  assert.deepEqual(build.env, { TURNSTILE_SITE_KEY: '${{ vars.TURNSTILE_SITE_KEY }}' });
  assert.equal(build.with.env, 'TURNSTILE_SITE_KEY');
  assert.doesNotMatch(JSON.stringify([validation, deployment.jobs.deploy]), /TURNSTILE_SITE_KEY/);
  assert.doesNotMatch(JSON.stringify([validation, deployment]), /TURNSTILE_SECRET_KEY/);

  const bin = mkdtempSync(join(tmpdir(), 'website-build-test-'));
  t.after(() => rmSync(bin, { recursive: true, force: true }));
  writeFileSync(join(bin, 'npm'), '#!/bin/sh\n[ "$1" = test ] && [ -n "$TURNSTILE_SITE_KEY" ] && exit 42\nexit 1\n', { mode: 0o700 });
  for (const key of [undefined, '', '0x' + 'a'.repeat(22)]) {
    const result = spawnSync('/bin/sh', ['-c', build.with.runCmd], {
      env: { PATH: bin, TURNSTILE_SITE_KEY: key }, encoding: 'utf8'
    });
    if (key) assert.equal(result.status, 42, 'the npm test stub must receive the key');
    else {
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /TURNSTILE_SITE_KEY/);
    }
  }
});

test('the actual publish shell passes its token only through the environment and rejects missing configuration', t => {
  const directory = mkdtempSync(join(tmpdir(), 'website-workflow-test-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const bin = join(directory, 'bin');
  mkdirSync(bin);
  const token = `dummy-workflow-token-${randomUUID()}`;
  const account = '0'.repeat(32);
  const argumentsOnly = ['--no-install', 'wrangler', 'deploy', '.wrangler/production/index.js', '--config', 'wrangler.production.jsonc', '--no-bundle'];
  writeFileSync(join(bin, 'npx'), `#!${process.execPath}
    const assert = require('node:assert/strict');
    assert.deepEqual(process.argv.slice(2), ${JSON.stringify(argumentsOnly)});
    assert.equal(process.env.CLOUDFLARE_API_TOKEN, ${JSON.stringify(token)});
    assert.equal(process.env.WRANGLER_LOG_SANITIZE, 'true');
    console.log('publish-stub-only');
  `, { mode: 0o700 });
  for (const [credential, accountId, expectedStatus] of [
    [token, account, 0],
    ['', account, 1],
    [token, '', 1],
    [token, 'invalid-account', 1]
  ]) {
    const result = spawnSync('/bin/bash', ['--noprofile', '--norc', '-e', '-o', 'pipefail', '-c', publish.run], {
      cwd: directory,
      encoding: 'utf8',
      timeout: 5000,
      env: { ...publish.env, PATH: bin, HOME: directory, CLOUDFLARE_API_TOKEN: credential, CLOUDFLARE_ACCOUNT_ID: accountId }
    });
    assert.equal(result.status, expectedStatus);
    assert.equal(result.stderr, '');
    assert.ok(!result.stdout.includes(token));
    if (expectedStatus === 0) assert.equal(result.stdout, 'publish-stub-only\n');
    else {
      assert.doesNotMatch(result.stdout, /publish-stub-only/);
      assert.match(result.stdout, /^::error::Configure the production Cloudflare credential and account before enabling deployment\.\n$/);
    }
  }
});
