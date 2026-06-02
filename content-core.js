// Selector for YouTube's per-comment translate control. Verified against the live
// comment DOM (2026): an <ytd-tri-state-button-view-model class="translate-button"
// state="untoggled|toggled" [hidden]>. The control is always present in the markup;
// YouTube toggles `hidden` based on whether the comment needs translating.
const TRANSLATE_BUTTON_SELECTOR = 'ytd-tri-state-button-view-model.translate-button';
// The actual interactive element inside that control.
const CLICKABLE_SELECTOR = 'tp-yt-paper-button, button, a, [role="button"]';

// A translate control should be clicked only when YouTube is offering a translation
// (not `hidden`) and it has not been translated yet (`state="untoggled"`).
// These attributes are locale-independent, unlike the visible "Translate" text.
function isTranslatable(container) {
  return !container.hasAttribute('hidden') && container.getAttribute('state') === 'untoggled';
}

// Resolve the actual clickable element within a translate-button container.
function clickableWithin(container) {
  return container.querySelector(CLICKABLE_SELECTOR) || container;
}

// Returns the clickable translate elements in `root` that YouTube is offering
// (visible + untranslated) and that are not already in `clicked` (a WeakSet, required).
function findTranslateButtons(root, clicked) {
  const results = [];
  const containers = root.querySelectorAll(TRANSLATE_BUTTON_SELECTOR);
  for (const container of containers) {
    if (!isTranslatable(container)) continue;
    const el = clickableWithin(container);
    if (clicked.has(el)) continue;
    results.push(el);
  }
  return results;
}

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

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { isTranslatable, clickableWithin, findTranslateButtons, translateAll, debounce, isWatchPage };
}
