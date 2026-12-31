const assert = require('node:assert/strict');
const { before, test } = require('node:test');
const { createRequire } = require('node:module');

const linterRequire = createRequire(require.resolve('markdownlint'));
const mathRequire = createRequire(linterRequire.resolve('micromark-extension-math'));
const document = '# Math\n\nInline $x^2$.\n\n$$\n\\frac{1}{2}\n$$\n';
let lint, micromark, math, mathHtml, katex;

before(async () => {
  ({ lint } = await import('markdownlint/promise'));
  ({ micromark } = await import(linterRequire.resolve('micromark')));
  ({ math, mathHtml } = await import(linterRequire.resolve('micromark-extension-math')));
  katex = mathRequire('katex');
});

test('updated Markdown lint tooling accepts inline and display math', async () => {
  const result = await lint({ strings: { math: document }, config: { default: true } });
  assert.deepEqual(result.math, []);
});

test('the scoped KaTeX override remains compatible with micromark math rendering', () => {
  const html = micromark(document, { extensions: [math()], htmlExtensions: [mathHtml()] });
  assert.match(html, /<math\b/);
  assert.match(html, /<msup>/);
  assert.match(html, /<mfrac>/);
});

test('KaTeX does not treat inherited trust as explicit permission for unsafe links', () => {
  const expression = '\\href{javascript:alert(1)}{unsafe}';
  const options = Object.create({ trust: true });
  options.throwOnError = false;
  const html = katex.renderToString(expression, options);
  assert.doesNotMatch(html, /<a\b|href\s*=\s*["']javascript:/i);
  assert.match(katex.renderToString(expression, { trust: true }), /<a\b/);
});
