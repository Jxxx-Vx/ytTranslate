const { test } = require('node:test');
const assert = require('node:assert');
const { JSDOM } = require('jsdom');

test('jsdom is available and parses HTML', () => {
  const dom = new JSDOM('<div id="x">hi</div>');
  assert.strictEqual(dom.window.document.querySelector('#x').textContent, 'hi');
});
