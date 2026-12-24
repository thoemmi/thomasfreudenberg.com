const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { test } = require('node:test');

async function helpers() {
  return import('../worker/comment-storage.ts');
}

function readYaml(yaml) {
  const script = 'require "yaml"; require "json"; puts JSON.generate(YAML.safe_load(STDIN.read))';
  return JSON.parse(execFileSync('bundle', ['exec', 'ruby', '-e', script], { input: yaml, encoding: 'utf8' }));
}

test('normalization, SHA-256 and YAML serialization keep private values out of stored records', async () => {
  const { normalizeComment, prepareComment, serializeComment } = await helpers();
  const input = {
    slug: 'article', name: '  Jane Doe  ', message: '  First\r\nsecond\rthird  ',
    email: ' MyEmailAddress@example.com ', url: ' https://example.com/ '
  };
  const normalized = normalizeComment(input);
  assert.deepEqual(normalized, {
    slug: 'article', name: 'Jane Doe', message: '  First\nsecond\nthird  ',
    email: 'myemailaddress@example.com', url: 'https://example.com/'
  });
  const record = await prepareComment(normalized, { id: 'test-id', date: '2026-10-28T20:00:00.000Z' });
  assert.equal(record.email, '84059b07d4be67b806386c0aad8070a23f18836bbaae342275dc0a83414c32ee');
  const yaml = serializeComment({ ...record, rawEmail: input.email, turnstileToken: 'do-not-store' });
  assert.deepEqual(readYaml(yaml), record);
  assert.ok(!yaml.includes('example.com '));
  assert.ok(!yaml.includes('myemailaddress'));
  assert.ok(!yaml.includes('do-not-store'));
  assert.throws(() => serializeComment({ ...record, email: input.email }), /Invalid email hash/);
  assert.throws(() => serializeComment({ ...record, email: record.email + '\n' }), /Invalid email hash/);
});

test('new YAML uses plain keys and double-quoted string values, including ambiguous text', async () => {
  const { serializeComment } = await helpers();
  const comment = { id: 'test-id', message: '12:45', name: 'No', email: '', url: '', date: '2026-12-13T20:24:37.412Z' };
  const yaml = serializeComment(comment);
  assert.equal(yaml, `id: "test-id"
message: "12:45"
name: "No"
email: ""
url: ""
date: "2026-12-13T20:24:37.412Z"
`);
  assert.deepEqual(readYaml(yaml), comment);
});

test('empty email stays empty and YAML preserves hostile and Unicode text as strings', async () => {
  const { normalizeComment, prepareComment, serializeComment } = await helpers();
  const input = {
    slug: 'article', name: ' "\nformat: hacked',
    message: 'first\nformat: hacked\n---\n!!ruby/object:Foo\n\u0085\u2028\u2029😀', email: '', url: ''
  };
  const record = await prepareComment(normalizeComment(input), { id: 'test-id', date: '2026-10-28T20:00:00.000Z' });
  const parsed = readYaml(serializeComment(record));
  assert.deepEqual(parsed, record);
  assert.equal(Object.hasOwn(parsed, 'format'), false);
  assert.equal(parsed.email, '');
});

test('server-generated identity and timestamp have the expected format', async () => {
  const { normalizeComment, prepareComment } = await helpers();
  const record = await prepareComment(normalizeComment({ slug: 'article', name: 'Name', message: 'Text' }));
  assert.match(record.id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(new Date(record.date).toISOString(), record.date);
});
