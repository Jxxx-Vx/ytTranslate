# ytTranslate

A small Chrome extension that translates every YouTube comment with one click.

YouTube puts a **Translate** link under each comment that isn't in your language, and you have to click them one at a time. ytTranslate clicks them for you. Turn it on and every comment on the page gets translated, including new ones that load as you scroll or open replies.

The translation itself is YouTube's own. The extension only clicks YouTube's buttons, so it sends nothing to any other service.

<!--
Screenshots: save the images to docs/screenshots/ with these names, then delete this comment's opening and closing lines.

| Off | On |
| --- | --- |
| ![Comments before turning ytTranslate on, each with its own Translate link](docs/screenshots/before.png) | ![The same comments after turning ytTranslate on, all translated](docs/screenshots/after.png) |

![The ytTranslate toolbar icon showing the ON badge](docs/screenshots/toolbar-on.png)
-->

## Install

ytTranslate isn't on the Chrome Web Store, so you load it unpacked:

1. Clone or download this repository.
2. Open `chrome://extensions` in Chrome.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and select the project folder (the one with `manifest.json`).
5. Optional: pin ytTranslate from the puzzle-piece menu so its icon stays on the toolbar.

It should also work in other Chromium browsers (Edge, Brave and so on) that support Manifest V3.

## Usage

1. Open a YouTube video (a `youtube.com/watch` page).
2. Click the ytTranslate toolbar icon. The icon shows an **ON** badge.
3. Scroll through the comments. Untranslated comments are translated as they appear.
4. Click the icon again to turn it off. Comments that are already translated stay translated.

Things to know:

- **It's per tab and per video.** When you go to another video, the extension turns off. Click the icon again on the new video.
- **Only regular watch pages.** It doesn't run on Shorts, the home page or search results. Clicking the icon there does nothing.
- **It works in any interface language.** The extension finds the Translate control from YouTube's page markup, not the word "Translate", so it doesn't depend on the language YouTube is shown in.

## How it works

| File | Role |
| --- | --- |
| [manifest.json](manifest.json) | Manifest V3 config. Runs only on `https://www.youtube.com/*` and requests no other permissions. |
| [background.js](background.js) | Service worker. Sends a toggle message to the tab when you click the icon, and sets the **ON** badge. |
| [content-core.js](content-core.js) | The core logic: finds translate controls that YouTube is showing and that haven't been clicked yet, then clicks them. Also has a debounce helper. Kept free of browser-extension APIs so it can be tested in Node. |
| [content.js](content.js) | Wiring on the page. On toggle, it translates everything already loaded, then uses a `MutationObserver` (debounced to 300 ms) to catch comments loaded later. It listens for YouTube's `yt-navigate-finish` event to reset when you change videos. |

A comment counts as translatable when its `ytd-tri-state-button-view-model.translate-button` element isn't `hidden` and has `state="untoggled"`. Each button that gets clicked goes into a `WeakSet`, so nothing is clicked twice.

If YouTube changes its comment markup, `TRANSLATE_BUTTON_SELECTOR` in [content-core.js](content-core.js) is the line to update.

## Development

You need Node.js 18 or later (the tests use the built-in `node --test` runner).

```sh
npm install   # installs jsdom for the tests
npm test
```

The tests in [test/](test/) run the logic from `content-core.js` against a jsdom page.

After changing the code, click the reload icon on the ytTranslate card in `chrome://extensions`, then refresh the YouTube tab.

The original design and implementation plan are in [docs/superpowers/](docs/superpowers/).
