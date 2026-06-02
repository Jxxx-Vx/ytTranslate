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
    chrome.runtime.sendMessage({ type: 'STATE', on: enabled })?.catch(() => {});
  } catch (e) {
    // Service worker may be asleep or context invalidated; badge update is best-effort.
  }
}

chrome.runtime.onMessage.addListener((msg) => {
  if (msg && msg.type === 'TOGGLE') toggle();
});

// YouTube is a SPA; this fires on every in-app navigation, including video switches.
window.addEventListener('yt-navigate-finish', resetForNavigation);
