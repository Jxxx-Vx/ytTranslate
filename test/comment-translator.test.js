const { test } = require('node:test');
const assert = require('node:assert');
const { JSDOM } = require('jsdom');
const core = require('../content-core.js');

function rootFrom(html) {
  return new JSDOM(`<body>${html}</body>`).window.document.body;
}

// A comment whose translate control YouTube is offering: visible + state="untoggled".
function offered() {
  return `
    <ytd-comment-view-model>
      <ytd-tri-state-button-view-model class="translate-button" state="untoggled">
        <tp-yt-paper-button role="button"></tp-yt-paper-button>
      </ytd-tri-state-button-view-model>
    </ytd-comment-view-model>`;
}

test('finds the clickable inside an offered translate control', () => {
  const root = rootFrom(offered());
  const found = core.findTranslateButtons(root, new WeakSet());
  assert.strictEqual(found.length, 1);
  assert.strictEqual(found[0].tagName.toLowerCase(), 'tp-yt-paper-button');
});

test('skips a hidden translate control (no translation needed)', () => {
  const root = rootFrom(`
    <ytd-comment-view-model>
      <ytd-tri-state-button-view-model class="translate-button" state="untoggled" hidden>
        <tp-yt-paper-button role="button"></tp-yt-paper-button>
      </ytd-tri-state-button-view-model>
    </ytd-comment-view-model>`);
  assert.strictEqual(core.findTranslateButtons(root, new WeakSet()).length, 0);
});

test('skips an already-translated control (state="toggled")', () => {
  const root = rootFrom(`
    <ytd-comment-view-model>
      <ytd-tri-state-button-view-model class="translate-button" state="toggled">
        <tp-yt-paper-button role="button"></tp-yt-paper-button>
      </ytd-tri-state-button-view-model>
    </ytd-comment-view-model>`);
  assert.strictEqual(core.findTranslateButtons(root, new WeakSet()).length, 0);
});

test('skips a button already in the clicked set', () => {
  const root = rootFrom(offered());
  const clicked = new WeakSet();
  const first = core.findTranslateButtons(root, clicked);
  clicked.add(first[0]);
  const second = core.findTranslateButtons(root, clicked);
  assert.strictEqual(second.length, 0);
});

test('finds offered controls across multiple comments', () => {
  const root = rootFrom(offered() + offered());
  assert.strictEqual(core.findTranslateButtons(root, new WeakSet()).length, 2);
});

test('returns nothing when there are no comments', () => {
  const root = rootFrom(`<div>no comments here</div>`);
  assert.strictEqual(core.findTranslateButtons(root, new WeakSet()).length, 0);
});

test('translateAll clicks each offered button and records it', () => {
  const root = rootFrom(offered() + offered());
  let clicks = 0;
  for (const b of root.querySelectorAll('tp-yt-paper-button')) {
    b.addEventListener('click', () => { clicks++; });
  }
  const clicked = new WeakSet();
  const count = core.translateAll(root, clicked);
  assert.strictEqual(count, 2);
  assert.strictEqual(clicks, 2);
});

test('translateAll is idempotent — second call clicks nothing new', () => {
  const root = rootFrom(offered());
  let clicks = 0;
  root.querySelector('tp-yt-paper-button').addEventListener('click', () => { clicks++; });
  const clicked = new WeakSet();
  core.translateAll(root, clicked);
  const second = core.translateAll(root, clicked);
  assert.strictEqual(second, 0);
  assert.strictEqual(clicks, 1);
});

test('debounce calls the function once after rapid calls', async () => {
  let calls = 0;
  const fn = core.debounce(() => { calls++; }, 20);
  fn(); fn(); fn();
  assert.strictEqual(calls, 0);
  await new Promise((r) => setTimeout(r, 40));
  assert.strictEqual(calls, 1);
});

test('isWatchPage detects /watch paths', () => {
  assert.strictEqual(core.isWatchPage('/watch'), true);
  assert.strictEqual(core.isWatchPage('/watch?v=abc'.split('?')[0]), true);
  assert.strictEqual(core.isWatchPage('/'), false);
  assert.strictEqual(core.isWatchPage('/feed/subscriptions'), false);
});
