// Runs once when the page loads: restore the save, draw the screen, and pick up any animation that
// a refresh cut off.
// ─── BOOT ───────────────────────────────────────────────────────────────────

// Picks up a mid-hand animation after a refresh. Each game decides for itself whether there is
// anything to do.
function _resumeAfterRefresh() {
  GAMES[S.screen]?.resume();   // does nothing on screens that aren't games
}

// Shows the welcome popup on the very first visit. Turned on or off with POPUP_ENABLED.
function _maybeShowWelcomePopup() {
  if (!POPUP_ENABLED) return;
  if (_ls.getItem('gambdle_popup_welcome_seen')) return;
  _ls.setItem('gambdle_popup_welcome_seen', '1');
  setTimeout(() => showPopup('welcome'), 1200);
}

loadState();
_unstickBetPhase(); // repairs a save stranded on a bet phase its stack can't legally bet in (flow.js)
applyPrefs();
render();
initWindowDrag();
_resumeAfterRefresh();
_maybeShowWelcomePopup();
if (!(typeof window !== 'undefined' && window.__GAMBDLE_TEST__)) openInviteLink();
// Send device info, except in tests, which must not touch the real server.
if (!(typeof window !== 'undefined' && window.__GAMBDLE_TEST__)) _submitClient();
// Refills a wiped local streak history from this device's submitted scores (flow.js). Same test gate.
if (!(typeof window !== 'undefined' && window.__GAMBDLE_TEST__)) restoreHistory();
// Moves an old tab on to the new day or a newer version (flow.js). Same test gate.
if (!(typeof window !== 'undefined' && window.__GAMBDLE_TEST__)) watchForUpdates();
