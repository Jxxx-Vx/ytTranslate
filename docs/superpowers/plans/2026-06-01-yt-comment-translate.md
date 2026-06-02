# ytTranslate Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A local, unpacked Chrome (Manifest V3) extension that, when toggled on for a YouTube video, automatically clicks YouTube's own "Translate" links on comments — including comments that load later while scrolling.

**Architecture:** A content script runs on YouTube pages. Pure, side-effect-free DOM logic (finding/clicking translate links, dedup) lives in `content-core.js` and is unit-tested with jsdom. The stateful wiring (toggle state, MutationObserver, SPA-navigation reset, messaging) lives in `content.js`. A thin service worker (`background.js`) relays toolbar-icon clicks to the content script and updates the badge. No external APIs, no translation engine — YouTube does the translating.

**Tech Stack:** Vanilla JavaScript (no build step for the shipped extension), Chrome Manifest V3, Node's built-in test runner (`node --test`) + jsdom for dev-only unit tests.

> **Note on git:** This folder is not yet a git repository. The user will run `git init` themselves. If git is not initialized when you reach a commit step, either initialize it first or skip the commit steps — they do not affect the working extension.

> **Note on labels (v1 limitation):** YouTube renders the link text in the *viewer's* UI language. This plan hardcodes English labels ("Translate" / "Show original") as constants in one place so they are easy to change later. Non-English UIs are out of scope for v1.

---

## File Structure

- `manifest.json` — MV3 config: matches all YouTube pages, registers the two content scripts, the service worker, and a toolbar action.
- `content-core.js` — Pure logic, no side effects at load. Exported for Node tests via a `module.exports` guard. Injected first so its top-level function declarations are available to `content.js` in the shared content-script scope.
- `content.js` — Stateful wiring: toggle state, MutationObserver, SPA-navigation reset, message handling. Uses functions from `content-core.js`.
- `background.js` — Service worker: relays toolbar clicks to the content script, sets the per-tab badge.
- `package.json` — Dev-only: declares the `test` script and the `jsdom` devDependency. Not shipped logic.
- `test/comment-translator.test.js` — Unit tests for `content-core.js`.
- `.gitignore` — Ignores `node_modules`.

---

## Task 1: Project scaffold and test harness

**Files:**
- Create: `package.json`
- Create: `.gitignore`
- Create: `test/scaffold.test.js`

- [ ] **Step 1: Write `package.json`**

```json
{
  "name": "yttranslate",
  "version": "0.1.0",
  "private": true,
  "description": "Chrome extension that auto-clicks YouTube's Translate links on comments.",
  "scripts": {
    "test": "node --test"
  },
  "devDependencies": {
    "jsdom": "^24.0.0"
  }
}
```

- [ ] **Step 2: Write `.gitignore`**

```
node_modules/
```

- [ ] **Step 3: Install the dev dependency**

Run: `npm install`
Expected: `node_modules/` is created and contains `jsdom`. No errors.

- [ ] **Step 4: Write a smoke test to confirm the harness runs**

Create `test/scaffold.test.js`:

```js
const { test } = require('node:test');
const assert = require('node:assert');
const { JSDOM } = require('jsdom');

test('jsdom is available and parses HTML', () => {
  const dom = new JSDOM('<div id="x">hi</div>');
  assert.strictEqual(dom.window.document.querySelector('#x').textContent, 'hi');
});
```

- [ ] **Step 5: Run the smoke test**

Run: `npm test`
Expected: PASS — 1 test passing.

- [ ] **Step 6: Commit**

```bash
git add package.json .gitignore test/scaffold.test.js
git commit -m "chore: scaffold extension project and jsdom test harness"
```

---

## Task 2: `findTranslateButtons` — locate translatable comment links

`content-core.js` will hold pure helpers. This task creates the file and the function that, given a DOM root and a set of already-clicked elements, returns the clickable translate elements that should be clicked. It must skip elements already clicked and elements currently showing "Show original".

**Files:**
- Create: `content-core.js`
- Create: `test/comment-translator.test.js`

- [ ] **Step 1: Write failing tests**

Create `test/comment-translator.test.js`:

```js
const { test } = require('node:test');
const assert = require('node:assert');
const { JSDOM } = require('jsdom');
const core = require('../content-core.js');

function rootFrom(html) {
  return new JSDOM(`<body>${html}</body>`).window.document.body;
}

test('finds the clickable inside a #translate-button container', () => {
  const root = rootFrom(`
    <ytd-comment-view-model>
      <div id="translate-button"><button>Translate</button></div>
    </ytd-comment-view-model>`);
  const found = core.findTranslateButtons(root, new WeakSet());
  assert.strictEqual(found.length, 1);
  assert.strictEqual(found[0].tagName, 'BUTTON');
});

test('skips a button that already shows "Show original"', () => {
  const root = rootFrom(`
    <ytd-comment-view-model>
      <div id="translate-button"><button>Show original</button></div>
    </ytd-comment-view-model>`);
  const found = core.findTranslateButtons(root, new WeakSet());
  assert.strictEqual(found.length, 0);
});

test('skips a button already in the clicked set', () => {
  const root = rootFrom(`
    <ytd-comment-view-model>
      <div id="translate-button"><button>Translate</button></div>
    </ytd-comment-view-model>`);
  const clicked = new WeakSet();
  const first = core.findTranslateButtons(root, clicked);
  clicked.add(first[0]);
  const second = core.findTranslateButtons(root, clicked);
  assert.strictEqual(second.length, 0);
});

test('falls back to text match when no #translate-button id exists', () => {
  const root = rootFrom(`
    <ytd-comment-renderer>
      <tp-yt-paper-button>Translate</tp-yt-paper-button>
    </ytd-comment-renderer>`);
  const found = core.findTranslateButtons(root, new WeakSet());
  assert.strictEqual(found.length, 1);
  assert.strictEqual(found[0].tagName.toLowerCase(), 'tp-yt-paper-button');
});

test('returns nothing when there are no comments', () => {
  const root = rootFrom(`<div>no comments here</div>`);
  assert.strictEqual(core.findTranslateButtons(root, new WeakSet()).length, 0);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — `Cannot find module '../content-core.js'` (file does not exist yet).

- [ ] **Step 3: Write the minimal implementation**

Create `content-core.js`:

```js
// English UI labels. YouTube renders these in the viewer's language; v1 assumes English.
const LABELS = { translate: 'translate', original: 'show original' };

// Comment containers and the per-comment translate-button container, in priority order.
const COMMENT_SELECTORS = 'ytd-comment-view-model, ytd-comment-renderer';
const TRANSLATE_CONTAINER_SELECTOR = '#translate-button';
const CLICKABLE_SELECTOR = 'button, a, tp-yt-paper-button, yt-button-shape';

function buttonText(el) {
  return (el.textContent || '').trim().toLowerCase();
}

function isShowOriginal(el) {
  return buttonText(el).includes(LABELS.original);
}

// Resolve the actual clickable element within a translate-button container.
function clickableWithin(container) {
  return container.querySelector(CLICKABLE_SELECTOR) || container;
}

// Returns clickable translate elements in `root` that are not already clicked
// and not currently showing "Show original".
function findTranslateButtons(root, clicked) {
  const results = [];
  const seen = new Set();

  function consider(el) {
    if (!el || seen.has(el)) return;
    seen.add(el);
    if (clicked && clicked.has(el)) return;
    if (isShowOriginal(el)) return;
    results.push(el);
  }

  // Primary path: explicit translate-button containers (ids may repeat across comments).
  const containers = root.querySelectorAll(TRANSLATE_CONTAINER_SELECTOR);
  for (const container of containers) {
    consider(clickableWithin(container));
  }

  // Fallback path: scan comment renderers for a clickable whose text is the translate label.
  if (results.length === 0) {
    const comments = root.querySelectorAll(COMMENT_SELECTORS);
    for (const comment of comments) {
      const clickables = comment.querySelectorAll(CLICKABLE_SELECTOR);
      for (const el of clickables) {
        if (buttonText(el) === LABELS.translate) consider(el);
      }
    }
  }

  return results;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { LABELS, buttonText, isShowOriginal, clickableWithin, findTranslateButtons };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: PASS — all tests in `test/comment-translator.test.js` and the scaffold test pass.

- [ ] **Step 5: Commit**

```bash
git add content-core.js test/comment-translator.test.js
git commit -m "feat: add findTranslateButtons with id and text-fallback strategies"
```

---

## Task 3: `translateAll` — click and record buttons

Adds the function that clicks every found translate button and records it in the clicked set so it is never clicked again (which would otherwise revert the translation).

**Files:**
- Modify: `content-core.js`
- Modify: `test/comment-translator.test.js`

- [ ] **Step 1: Write failing tests**

Append to `test/comment-translator.test.js`:

```js
test('translateAll clicks each translate button and records it', () => {
  const root = rootFrom(`
    <ytd-comment-view-model>
      <div id="translate-button"><button>Translate</button></div>
    </ytd-comment-view-model>
    <ytd-comment-view-model>
      <div id="translate-button"><button>Translate</button></div>
    </ytd-comment-view-model>`);
  let clicks = 0;
  for (const b of root.querySelectorAll('button')) {
    b.addEventListener('click', () => { clicks++; });
  }
  const clicked = new WeakSet();
  const count = core.translateAll(root, clicked);
  assert.strictEqual(count, 2);
  assert.strictEqual(clicks, 2);
});

test('translateAll is idempotent — second call clicks nothing new', () => {
  const root = rootFrom(`
    <ytd-comment-view-model>
      <div id="translate-button"><button>Translate</button></div>
    </ytd-comment-view-model>`);
  let clicks = 0;
  root.querySelector('button').addEventListener('click', () => { clicks++; });
  const clicked = new WeakSet();
  core.translateAll(root, clicked);
  const second = core.translateAll(root, clicked);
  assert.strictEqual(second, 0);
  assert.strictEqual(clicks, 1);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — `core.translateAll is not a function`.

- [ ] **Step 3: Add the implementation**

In `content-core.js`, add this function immediately before the `module.exports` guard:

```js
// Clicks every translate button found in `root`, recording each in `clicked`.
// Returns the number of buttons clicked.
function translateAll(root, clicked) {
  const buttons = findTranslateButtons(root, clicked);
  for (const button of buttons) {
    button.click();
    clicked.add(button);
  }
  return buttons.length;
}
```

Update the export line to include it:

```js
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { LABELS, buttonText, isShowOriginal, clickableWithin, findTranslateButtons, translateAll };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: PASS — all tests pass.

- [ ] **Step 5: Commit**

```bash
git add content-core.js test/comment-translator.test.js
git commit -m "feat: add translateAll to click and dedup translate buttons"
```

---

## Task 4: `debounce` and `isWatchPage` helpers

The MutationObserver fires rapidly during scroll; we debounce it. We also gate all behavior to watch pages. Both helpers are pure and testable.

**Files:**
- Modify: `content-core.js`
- Modify: `test/comment-translator.test.js`

- [ ] **Step 1: Write failing tests**

Append to `test/comment-translator.test.js`:

```js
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — `core.debounce is not a function`.

- [ ] **Step 3: Add the implementations**

In `content-core.js`, add before the `module.exports` guard:

```js
// Returns a debounced wrapper that runs `fn` only after `wait` ms of quiet.
function debounce(fn, wait) {
  let timer = null;
  return function (...args) {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { timer = null; fn(...args); }, wait);
  };
}

// True when the given pathname is a YouTube watch page.
function isWatchPage(pathname) {
  return pathname === '/watch';
}
```

Update the export line:

```js
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { LABELS, buttonText, isShowOriginal, clickableWithin, findTranslateButtons, translateAll, debounce, isWatchPage };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: PASS — all tests pass.

- [ ] **Step 5: Commit**

```bash
git add content-core.js test/comment-translator.test.js
git commit -m "feat: add debounce and isWatchPage helpers"
```

---

## Task 5: `content.js` — stateful wiring

Wires the pure helpers into a live extension: per-video toggle state, an immediate translate pass plus a MutationObserver on enable, reset on SPA navigation, and message handling for the toolbar toggle. This file uses browser APIs and is verified manually in Task 7.

**Files:**
- Create: `content.js`

- [ ] **Step 1: Write `content.js`**

```js
// Functions from content-core.js (translateAll, debounce, isWatchPage) are in scope
// because content-core.js is injected first as a content script.

let enabled = false;
let clicked = new WeakSet();
let observer = null;

const runTranslate = debounce(() => {
  if (enabled && isWatchPage(location.pathname)) {
    translateAll(document, clicked);
  }
}, 300);

function start() {
  if (!isWatchPage(location.pathname)) return;
  enabled = true;
  translateAll(document, clicked);
  if (!observer) {
    observer = new MutationObserver(runTranslate);
    observer.observe(document.body, { childList: true, subtree: true });
  }
  sendState();
}

function stop() {
  enabled = false;
  if (observer) {
    observer.disconnect();
    observer = null;
  }
  sendState();
}

function toggle() {
  if (enabled) stop();
  else start();
}

// New video = fresh start: turn off and forget which buttons were clicked.
function resetForNavigation() {
  if (observer) {
    observer.disconnect();
    observer = null;
  }
  enabled = false;
  clicked = new WeakSet();
  sendState();
}

function sendState() {
  try {
    chrome.runtime.sendMessage({ type: 'STATE', on: enabled });
  } catch (e) {
    // Service worker may be asleep or context invalidated; badge update is best-effort.
  }
}

chrome.runtime.onMessage.addListener((msg) => {
  if (msg && msg.type === 'TOGGLE') toggle();
});

// YouTube is a SPA; this fires on every in-app navigation, including video switches.
window.addEventListener('yt-navigate-finish', resetForNavigation);
```

- [ ] **Step 2: Sanity-check the file parses**

Run: `node --check content.js`
Expected: No output, exit code 0 (syntax is valid). Note: this only checks syntax — `chrome.*` and `window` are not defined under Node, but `--check` does not execute the file.

- [ ] **Step 3: Commit**

```bash
git add content.js
git commit -m "feat: add content.js toggle/observer/navigation wiring"
```

---

## Task 6: `background.js` and `manifest.json`

The service worker relays toolbar-icon clicks to the active tab's content script and reflects on/off in the badge. The manifest ties everything together. Matching all of `youtube.com` (not just `/watch`) ensures the content script is present even when arriving at a video via SPA navigation from the homepage; the code itself gates behavior to watch pages.

**Files:**
- Create: `background.js`
- Create: `manifest.json`

- [ ] **Step 1: Write `background.js`**

```js
// Toolbar icon clicked: tell that tab's content script to toggle.
chrome.action.onClicked.addListener((tab) => {
  if (tab && tab.id != null) {
    chrome.tabs.sendMessage(tab.id, { type: 'TOGGLE' }).catch(() => {
      // No content script in this tab (e.g. not a YouTube page) — ignore.
    });
  }
});

// Content script reports its on/off state: update that tab's badge.
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg && msg.type === 'STATE' && sender.tab && sender.tab.id != null) {
    chrome.action.setBadgeText({
      tabId: sender.tab.id,
      text: msg.on ? 'ON' : ''
    });
  }
});
```

- [ ] **Step 2: Sanity-check the file parses**

Run: `node --check background.js`
Expected: No output, exit code 0.

- [ ] **Step 3: Write `manifest.json`**

```json
{
  "manifest_version": 3,
  "name": "ytTranslate",
  "version": "0.1.0",
  "description": "One toggle to auto-click YouTube's Translate links on comments.",
  "host_permissions": ["https://www.youtube.com/*"],
  "background": {
    "service_worker": "background.js"
  },
  "action": {
    "default_title": "Toggle comment translation"
  },
  "content_scripts": [
    {
      "matches": ["https://www.youtube.com/*"],
      "js": ["content-core.js", "content.js"],
      "run_at": "document_idle"
    }
  ]
}
```

- [ ] **Step 4: Verify the manifest is valid JSON**

Run: `node -e "JSON.parse(require('fs').readFileSync('manifest.json','utf8')); console.log('valid')"`
Expected: prints `valid`.

- [ ] **Step 5: Commit**

```bash
git add background.js manifest.json
git commit -m "feat: add service worker relay and MV3 manifest"
```

---

## Task 7: Manual end-to-end verification

There are no automated browser tests; this task verifies the assembled extension in Chrome. Record the outcome of each check.

**Files:** none (manual verification)

- [ ] **Step 1: Load the extension**

1. Open `chrome://extensions`.
2. Enable "Developer mode" (top-right).
3. Click "Load unpacked" and select the project folder (`c:\Users\John\Desktop\projects\ytTranslate`).
Expected: "ytTranslate" appears with no errors. If there is an "Errors" button, open it and fix what it reports.

- [ ] **Step 2: Translate currently-loaded comments**

1. Open a YouTube video that has foreign-language comments (and whose Chrome UI language is English).
2. Scroll to the comments so several load.
3. Click the ytTranslate toolbar icon.
Expected: Translatable comments switch to English and now show a "Show original" link. The toolbar badge reads "ON".

- [ ] **Step 3: Set-and-forget on scroll**

1. With the toggle still on, scroll further to load more comments.
Expected: Newly loaded translatable comments translate automatically without another click.

- [ ] **Step 4: No re-clicking / no reverting**

1. Observe comments already translated while more load.
Expected: Already-translated comments stay translated (they are not re-clicked back to the original).

- [ ] **Step 5: Toggle off**

1. Click the toolbar icon again.
Expected: Badge clears. Newly loaded comments are no longer auto-translated. (Already-translated comments stay as they are.)

- [ ] **Step 6: Per-video reset**

1. Navigate to a different video (click a recommendation — an in-app SPA navigation).
Expected: The toggle is off (badge empty); comments are not auto-translated until you click the icon again.

- [ ] **Step 7: Record results and commit any fixes**

If any check failed and required code changes, commit them:

```bash
git add -A
git commit -m "fix: address issues found in manual verification"
```

If all checks passed with no changes, there is nothing to commit for this task.

---

## Self-Review Notes

- **Spec coverage:** watch-page-only behavior (Tasks 4–6), per-video toggle via toolbar (Tasks 5–6), immediate pass + MutationObserver for scroll/replies (Task 5), SPA reset via `yt-navigate-finish` (Task 5), "Show original" as success signal and dedup marker (Tasks 2–3), no external APIs (entire design), defensive/graceful selectors (Task 2 fallback + try/catch in Task 5), manual testing (Task 7) — all covered.
- **Type/name consistency:** `findTranslateButtons`, `translateAll`, `debounce`, `isWatchPage`, `LABELS`, `clicked` (WeakSet), message types `TOGGLE`/`STATE` are used consistently across `content-core.js`, `content.js`, and `background.js`.
- **No placeholders:** every code and command step contains complete content.
