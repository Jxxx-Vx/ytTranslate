# ytTranslate — Design

**Date:** 2026-06-01
**Status:** Approved

## Summary

A local, unpacked Chrome extension (Manifest V3) that automates YouTube's own
"Translate" links in the comment section. It performs no external API calls and
contains no translation engine — it simply clicks the "Translate" links that
YouTube already renders. Translation quality is identical to YouTube's because
the translating is done entirely by YouTube.

## Goal

Remove the need to manually click "Translate" under every individual comment.
The user toggles the extension on once per video and translatable comments are
clicked automatically, including comments that load later while scrolling.

## Non-Goals (YAGNI)

- No external translation API (Google Cloud Translate, DeepL, etc.).
- No custom translation engine or on-device model.
- No options page or persisted settings.
- No "expand all collapsed comments/replies" behavior.
- No support for browsers other than Chrome, or sites other than YouTube.
- No cross-video persistence (state is intentionally per-video — see below).

## Core Behavior

- Active only on YouTube watch pages (`https://www.youtube.com/watch*`).
- The user toggles the extension **on** for the current video via the toolbar
  action.
- While on, the extension finds every comment showing a **"Translate"** link
  and clicks it.
- The extension keeps watching the comment area, so comments that load while
  scrolling (and replies that get expanded) are also translated automatically.
  This is the "set and forget" behavior.
- State is **per-video**: navigating to a different video resets the toggle to
  off. YouTube is a single-page app, so the extension detects video changes and
  resets its in-memory state.

## Success Signal

When YouTube translates a comment, the comment text switches to the user's
language and the visible link flips from "Translate" to "Show original".

## Verified DOM details (2026)

The earlier draft assumed an element id `#translate-button` and matched the
visible "Translate"/"Show original" text. Inspecting the live comment DOM showed
both assumptions were wrong. The real control is:

```html
<ytd-tri-state-button-view-model class="translate-button" state="untoggled" hidden="">
  <tp-yt-paper-button role="button">…</tp-yt-paper-button>
</ytd-tri-state-button-view-model>
```

The extension therefore keys off **attributes**, which are locale-independent
(the visible text isn't even rendered while the control is `hidden`):

- **Offered for translation:** the control is present but NOT `hidden`. (YouTube
  always renders the control; it sets `hidden` when the comment doesn't need
  translating.)
- **Already translated / skip marker:** `state="toggled"` (vs `state="untoggled"`
  before translating). This is what stops the extension double-clicking and
  reverting a comment.
- **Click target:** the inner `tp-yt-paper-button`. Verified live that clicking
  it flips `state` from `untoggled` to `toggled`.

Note: YouTube only offers comment translation in a normal signed-in browser
session; a signed-out/automated session leaves every control `hidden`, so the
feature cannot be exercised there.

## Components

### 1. `manifest.json`
Manifest V3 configuration:
- Content script registered for `https://www.youtube.com/watch*`.
- A toolbar `action` (icon click toggles state; badge reflects on/off).
- Minimal permissions — only the YouTube host match. No `tabs` or `storage`
  permission is required because state is per-video and held in memory.

### 2. Content script (`content.js`)
The entire engine:
- **Toggle state** held in memory for the current video; reset on navigation.
- **`translateVisible()`** — queries the comment DOM for "Translate" links that
  have not yet been handled (i.e. not already showing "Show original") and
  clicks them.
- **`MutationObserver`** (debounced) — re-runs `translateVisible()` whenever new
  comment nodes are added to the DOM (lazy scroll loading, expanded replies).
- **SPA navigation detection** — listens for YouTube's `yt-navigate-finish`
  event (or equivalent) to reset state and disconnect/reconnect observers when
  the user switches videos.

### 3. Toolbar action
Clicking the extension icon toggles on/off for the current tab's video. The
icon/badge reflects the current state (e.g. an "ON" badge when active). When
toggled on, it triggers an immediate `translateVisible()` pass and starts the
observer; toggling off stops the observer.

## Robustness

YouTube's comment DOM is undocumented and can change. The content script will:
- Use defensive selectors and tolerate missing elements without throwing.
- Identify translate links by their role/text rather than brittle internal IDs
  where practical.
- Debounce observer callbacks to avoid excessive work during rapid DOM updates.
- No-op gracefully if no translate links are found.

## Testing

This is DOM automation against a live third-party site, so testing is primarily
manual:
1. Load the extension unpacked via `chrome://extensions` → "Load unpacked".
2. Open a YouTube video with foreign-language comments.
3. Toggle the extension on; confirm translatable comments switch to the user's
   language and show "Show original".
4. Scroll to load more comments; confirm new translatable comments translate
   automatically.
5. Navigate to a different video; confirm the toggle resets to off.
6. Confirm already-translated comments are not re-clicked.

## Dev Loop

Load unpacked in Chrome, reload the extension from `chrome://extensions` after
changes, and refresh the YouTube tab. No store submission or signing needed.
