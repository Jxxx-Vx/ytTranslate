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
