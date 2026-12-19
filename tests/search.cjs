const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { test } = require('node:test');

test('generated search responds to input and renders representative results', () => {
  const handlers = {};
  let query = '';
  let html = '';
  const input = {
    on(event, handler) { handlers[event] = handler; },
    val() { return query; }
  };
  const results = {
    empty() { html = ''; },
    prepend(value) { html = value + html; },
    append(value) { html += value; }
  };
  const document = {};
  const context = vm.createContext({
    document,
    $(target) {
      if (target === document) return { ready: callback => callback() };
      if (target === 'input#search' || target === input) return input;
      if (target === '#results') return results;
      throw new Error(`Unexpected selector: ${target}`);
    }
  });
  for (const file of ['lunr.min.js', 'lunr-store.js', 'lunr-en.js']) {
    vm.runInContext(fs.readFileSync(`_site/assets/js/lunr/${file}`, 'utf8'), context);
  }
  assert.equal(typeof handlers.input, 'function');
  for (const [term, title] of [
    ['async', 'Async/await in Desktop Applications'],
    ['ASYNC', 'Async/await in Desktop Applications'],
    ['NuGet', 'Cleaning NuGet'],
    ['Graphviz', 'Generating workflow diagrams for TFS work items']
  ]) {
    query = term;
    handlers.input.call(input);
    assert.ok(html.includes(title), `Missing result for ${term}`);
  }
  for (const term of ['zzzznonexistentzzzz', '']) {
    query = term;
    handlers.input.call(input);
    assert.match(html, /0 Result\(s\) found/);
    assert.ok(!html.includes('archive__item-title'));
  }
});
