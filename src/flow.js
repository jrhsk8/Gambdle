// ─── GAME FLOW ──────────────────────────────────────────────────────────────
// Draws screens, moves between them, and sends the small analytics and save requests that go with
// that.

// ─── APP SHELL ───────────────────────────────────────────────────────────

let _noAnim=false;

// ─── STATUS BAR ──────────────────────────────────────────────────────────
// Hint copy (STATUS_HINT) lives in src/gametext.js with the rest of the editable text.

function statusBar(){
  const now = new Date();
  const h = now.getHours(), m = now.getMinutes();
  const ampm = h>=12 ? 'PM' : 'AM';
  const hh = (h%12) || 12;
  const tm = `${hh}:${String(m).padStart(2,'0')} ${ampm}`;
  const _isFuture = _backlogSeed && _backlogSeed > getDailySeed();
  const _modeLabel = _backlogSeed ? (_isFuture ? 'Preview' : 'Archive') : 'Gambdle';
  const _g = GAMES[S.screen];
  let hint = (_g && STATUS_PHASE_HINT[`${S.screen}.${S[_g.phaseKey]}`]) || STATUS_HINT[S.screen] || 'Ready.';
  if (_backlogSeed && S.screen === 'results') hint = `<span class="sb-prefix">${_modeLabel} · </span>Day #${S.day} complete`;
  return `<div class="status-bar">
    <span>${DEV_OVERRIDE ? `${GAME_VERSION} · ` : ''}${hint}</span>
    <span><span id="sb-mute-icon" onclick="togglePref('mute');event.stopPropagation()" style="cursor:pointer;font-size:1.1em" title="${getPref('mute')?'Unmute':'Mute'}">${icon(getPref('mute')?'speaker-simple-x':'speaker-simple-high')}</span>${_modeLabel} #${S.day}  ·  ${tm}</span>
  </div>`;
}

// ─── RENDER ──────────────────────────────────────────────────────────────

// Shrinks the modifier banner's text until the description fits on one line. The banner has to stay
// one line tall so the rest of the screen fits. On desktop the title shrinks first.
function _fitModBanner(){
  const r = document.querySelector('.panel .mod-banner-r');
  const t = document.querySelector('.panel .mod-banner-title');
  if (!r || !t) return;
  r.style.fontSize = t.style.fontSize = ''; // start from full size each time
  r.style.whiteSpace = 'nowrap';
  const shrink = (el, step, min) => {
    let px = parseFloat(getComputedStyle(el).fontSize);
    while (r.scrollWidth > r.clientWidth && px > min) { px -= step; el.style.fontSize = px + 'px'; }
  };
  if (window.innerWidth <= 480) { shrink(r, 0.5, 11); return; }
  shrink(t, 1, 22);
  shrink(r, 0.5, 15);
}
// The first draw can happen before the game's font arrives, and the stand-in font is wider. Fit the
// text again once the real one is there.
if (typeof document !== 'undefined' && document.fonts?.addEventListener) {
  document.fonts.addEventListener('loadingdone', _fitModBanner);
}

// Full re-render: replaces all of #app. Use surgical DOM updates mid-hand to avoid flash.
function render(){
  // Games draw their own screen (set in GAMES). The other screens are listed here.
  const scr={intro:screenIntro,choice:screenChoice,borrow:screenBorrow,results:screenResults,devstats:screenDevStats,retention:screenRetention,devices:screenDevices,seedcheck:screenSeedCheck};
  const inner = (GAMES[S.screen]?.screen||scr[S.screen]||screenIntro)();
  document.getElementById('app').innerHTML=`<div class="app">
    <div class="window">
      ${inner}
      ${statusBar()}
    </div>
  </div>`;
  const _panel = document.querySelector('.panel');
  // The Seed Checker scans FUTURE days, so today's modifier banner would be misleading there: suppress it.
  const _mod = S.screen === 'seedcheck' ? '' : modBannerHTML(S.screen === 'results');
  // Inject the modifier banner at the top of the panel after the screen HTML is in place.
  if (_panel && _mod) {
    _panel.insertAdjacentHTML('afterbegin', _mod);
    _fitModBanner();
  }
  _reapplyDragPos();
  _updateBalloonPosition();
  if(_noAnim){
    _noAnim=false;
    document.querySelectorAll('.panel').forEach(el=>{el.style.animation='none';el.style.opacity='1';el.style.transform='none';});
  }
  saveState();
  if (S.screen === 'results') fetchScoreDistribution(submitAndFetchLeaderboard());
  if (S.screen === 'devstats') fetchDevStats();
  if (S.screen === 'retention') fetchRetention();
  if (S.screen === 'devices') fetchDevices();
  _runTutorial();
  _drawLayoutDebug();
}

// Same as render(), but fades between screens. Falls back to a plain render() when the browser
// can't do it, the player prefers reduced motion, or tests are running. During a hand, call
// render() directly.
function navRender(){
  if(typeof document==='undefined'
     || typeof document.startViewTransition!=='function'
     || (typeof window!=='undefined' && window.__GAMBDLE_TEST__)
     || (typeof window!=='undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)){
    render(); return;
  }
  document.startViewTransition(()=>render());
}

function updateChipDisplay() {
  const el = document.getElementById(DOM.chipBadge);
  if (el) {
    el.innerHTML = `${icon('chip')} ${cfmt(S.chips)}`;
  }
}

// ─── NAVIGATION & ACTIONS ────────────────────────────────────────────────

function goTo(s){S.screen=s;navRender();} // crossfade screen changes (advanceTo → goTo, borrow, menu nav)
// Skips a hand on All In or Skip days: records it, then moves to the next hand or the next game.
function _skipHand(screen, entry) {
  const g = GAMES[screen];
  gameHistory(screen).push(entry);
  S[g.handKey]++;
  if (S[g.handKey] >= 3) { advanceTo(NEXT_SCREEN[screen]); return; }
  g.reset('hand-advance'); // still within the same Round: see the reset(reason) rules in core.js
  navRender();
}

// True when the player has chips but not enough to bet in this game. Hold'em only allows 2/3 of the
// stack as a bet, so this can happen on days with a minimum bet. Check it before entering a game,
// or the player gets stuck on a screen with every button disabled.
function _noLegalBet(screen) { return !!GAMES[screen] && !canBetOn(screen); }

// Skips past any game the player can't bet in. Busted players are left alone, since they go to the
// borrow screen instead.
function _skipUnbettable(s) {
  if (isChipBusted()) return s;
  while (_noLegalBet(s)) s = NEXT_SCREEN[s] || 'results';
  return s;
}

// Rescues old saves stuck on a bet screen with no possible bet. Runs once at page load, and only on
// a bet screen, because chips are already committed during a hand.
function _unstickBetPhase() {
  const g = GAMES[S.screen];
  if (!g || S[g.phaseKey] !== 'bet') return;
  S.screen = _skipUnbettable(S.screen);
}

// Shared "next hand" flow: sound → reset → re-render (or go to results/borrow if busted).
function _nextHand(resetFn) {
  sndAdvance();
  resetFn('hand-advance'); // see the reset(reason) rules in core.js
  if (isChipBusted()) {
    if (_canShowBorrow()) {
      S.borrowReturnScreen = _borrowReturnScreen();
      S.screen = 'borrow';
    } else {
      S.screen = 'results';
    }
    navRender();
    return;
  }
  // Not busted, but this slot's cap leaves no legal bet for the hands it has left: hand the run on
  // to the next screen rather than re-rendering a dead bet phase.
  if (_noLegalBet(S.screen)) { advanceTo(NEXT_SCREEN[S.screen] || 'results'); return; }
  navRender();
}

// Goes to the next hand. Used by the button on every card game's result screen.
function advanceHand(){ GAMES[S.screen].nextHand(); }

// Starts the first game. The dev menu can change which game that is.
function _enterFirstSlot(){ S.screen=GAME1; S[GAMES[GAME1].phaseKey]='bet'; }

// Small notes beside the chip change, saying what today's modifier added. Empty on other days.
//   suitNote  Lucky suit days, on a winning hand. `cards` is the player's hand.
//   netNote   Safety Net day, on the hand where it paid out
function suitNote(delta, cards){
  const boost=suitBoostFor(getMod, cards);
  return delta>0 && boost>1 ? ` <span class="result-note">${getMod('suit_bonus')}︎ +${Math.round((boost-1)*100)}%</span>` : '';
}
function netNote(slot, hand){
  const n=S.safetyNet;
  return n && n.slot===slot && n.hand===hand ? ` <span class="result-note">Safety Net ${csign(n.amt)}</span>` : '';
}

// The result screen shared by the card games: headline, chip change with any `noteHTML`,
// `detailHTML`, then the new total and the button to continue.
function _resultPanel(dotsHTML, delta, headlineHTML, noteHTML, detailHTML, btnAction, btnText, panelCls='') {
  return `<div class="panel ${panelCls}" style="text-align:center">
    ${dotsHTML}
    <div class="divider"></div>
    <div class="result-head">
      <div class="result-hl" style="color:${colFelt(delta)}">${headlineHTML}</div>
      <div class="result-sub" style="color:${colFelt(delta)}">${csign(delta)} chips${noteHTML}</div>
    </div>
    ${detailHTML}
    ${gameControls(betInlay('Your chips', cfmt(S.chips)), `<button class="btn-gold" onclick="${btnAction}">${btnText}</button>`)}
  </div>`;
}

// The label and action for the continue button on a card game's result screen: Game Over if busted,
// Next Hand if there are hands left, otherwise the next game.
function resultAdvanceBtn(isLast, nextScreen) {
  if (isChipBusted()) return { text: `Game Over ${icon('skull',{fill:true})}`, action: "advanceTo('results')" };
  // Hands left, but nothing legal to bet on them (see _noLegalBet): label the button for where the
  // run actually goes next instead of promising a hand the player can't play.
  if (!isLast && !_noLegalBet(S.screen)) return { text: 'Next Hand →',  action: 'advanceHand()' };
  // Use the short name ("Hold'em") so the button text fits on one line.
  const text = nextScreen === 'roulette' ? 'Final Round: Roulette →' : `Round 2: ${GAME_META[nextScreen].short} →`;
  return { text, action: `advanceTo('${nextScreen}')` };
}

// Plays a transition sound scaled to how well the player is doing.
function sndAdvance(){if(S.chips>=2000)sndBigWin();else if(S.chips>=700)playMp3('assets/sounds/mediumbet.mp3');else playMp3('assets/sounds/smallbet.mp3');}
// Moves to another screen. Busted players go to the borrow screen if they can still take a loan,
// and to the results if not.
function advanceTo(s){
  // Walk past any slot whose cap leaves the player no legal bet (see _noLegalBet) before the
  // routing below reads `s`, so a skipped slot still gets the ladder detour / results recalc it
  // would have got from its own successor.
  s = _skipUnbettable(s);
  // On Ladder days, finishing the run goes to the bonus round first. It only happens once roulette
  // is done, and not for a player who went bust without borrowing or who borrowed and recovered.
  if(s==='results')s=next(s,{ladderFree:ladderMode().detourToday,ladPlayed:!!S.ladResult,rResolved:S.rResult!==null,busted:isChipBusted(),borrowUsed:S.borrowUsed});
  if(isChipBusted()&&_canShowBorrow()){
    if(s!=='results'){
      // Mid-game transition bust (e.g., would have gone to UTH/Roulette but broke).
      S.borrowReturnScreen=s;
    }else{
      // Explicit "Game Over" bust from a result phase: determine where to return if they borrow.
      const ret=_borrowReturnScreen();
      // Start a fresh hand, ready for when the player comes back with a loan.
      GAMES[ret]?.reset('borrow-prep');   // `ret` might not be a game
      S.borrowReturnScreen=ret;
    }
    sndAdvance();goTo('borrow');return;
  }
  // Busted players are normally forced to results, but the free ladder entry is house
  // money: a busted player still gets (and may need) the bonus round.
  if(s!=='results'&&!(s==='ladder'&&ladderMode().detourToday)&&isChipBusted())s='results';
  if(s==='results'&&!DEV_OVERRIDE){
    const _calc=recalcChips();
    // Keep the saved total if the history is unreadable. Never go below 0.
    S.chips=Number.isFinite(_calc)?Math.max(0,_calc):S.chips;
  }
  if(PROGRESS_STAGES.has(s))_submitProgress(s);
  sndAdvance();goTo(s);
}

// Where to go after a loan: back to this game if it has hands left, otherwise the next one.
function _borrowReturnScreen(){
  const hk=GAMES[S.screen]?.handKey;          // the 3-hand card games carry one; single-run games don't
  const hand=hk ? S[hk] : undefined;
  return hand===undefined ? S.screen : next(S.screen,{handsLeft:hand<3});
}
function startGame(){
  if(startNewDayIfNeeded(true))return; // the tab was left open overnight
  sndChip('allin');
  // Player's Choice day: divert to the picker before the first game. The pick screen commits
  // S.pcPick, then routes into GAME1 (see pickModifier). On a normal day, go straight to Blackjack.
  if(pendingPlayersChoice()){S.screen='choice';navRender();_submitStart();return;}
  _enterFirstSlot();navRender();_submitStart();
}

// ─── NEW DAY AND NEW VERSION ──────────────────────────────────────────────────
// Phones keep tabs open for days. When the player comes back, reload if it's a new day or if a newer
// version of the game is out. Never in the middle of a run.

// PURE: should an open page move on to the new day?
//   daysOld    how many days ago the page's day was
//   screen     the current screen
//   submitted  whether the finished run's score has reached the server
// A run from yesterday can be finished, because the server still accepts it. Anything older can't be
// submitted, so there's no point carrying on.
function _shouldStartNewDay(daysOld, screen, submitted){
  if(daysOld<1) return false;
  if(daysOld>1) return true;
  return screen==='intro' || (screen==='results' && submitted);
}
const _scoreSubmitted = () => !!_ls.getItem(`gambdle_submitted_${getDailySeed()}`);
// Dev, test and archive pages stay put, and so does a page with a dialog open (someone may be typing).
const _staysPut = () => !!(DEV_OVERRIDE || _testActive() || _backlogSeed);
const _dialogOpen = () => !!document.querySelector('.info-modal');

// Reloads for the new day if it's time to. Returns true if it did. `force` ignores open dialogs.
function startNewDayIfNeeded(force){
  if(_staysPut() || (!force && _dialogOpen())) return false;
  const daysOld=_seedDayIndex(liveSeed())-_seedDayIndex(getDailySeed());
  if(!_shouldStartNewDay(daysOld,S.screen,_scoreSubmitted())) return false;
  _doReload();
  return true;
}

// Compares this page with version.txt on the site. If they differ, downloads every file again and
// reloads. Browsers can bring back an old tab with old files, which would deal the wrong cards. Tries
// at most every 15 minutes, in case the site itself is still updating.
let _versionCheckedAt=0;
async function reloadIfOutdated(){
  const idle=()=>!_staysPut() && !_dialogOpen() && (S.screen==='intro' || (S.screen==='results' && _scoreSubmitted()));
  if(!idle() || location.protocol==='file:' || Date.now()-_versionCheckedAt<15*60000) return;
  _versionCheckedAt=Date.now();
  try{
    const res=await fetch(`version.txt?t=${Date.now()}`,{cache:'no-store'});
    const latest=res.ok?(await res.text()).trim():'';
    if(!/^v\d+\.\d+$/.test(latest) || latest===GAME_VERSION) return;
    if(Date.now()-(+sessionStorage.getItem('gambdle_update_tried')||0)<15*60000) return;
    sessionStorage.setItem('gambdle_update_tried',Date.now());
    const files=[location.pathname+location.search,...[...document.querySelectorAll('script[src],link[href*="styles.css"]')].map(el=>el.src||el.href)];
    const got=await Promise.all(files.map(f=>fetch(f,{cache:'reload'})));
    if(got.every(r=>r.ok) && idle()) _doReload(); // the player may have started while this was loading
  }catch(_e){} // offline: keep playing what we have
}

// Runs at page load and each time the player comes back to the tab.
async function _onReturn(){
  if(document.hidden) return;
  // A finished run whose score didn't get through: send it before moving on.
  if(S.screen==='results' && liveSeed()!==getDailySeed() && !_staysPut() && !_scoreSubmitted()) await submitAndFetchLeaderboard();
  if(!startNewDayIfNeeded()) reloadIfOutdated();
}
function watchForUpdates(){
  _onReturn();
  document.addEventListener('visibilitychange',_onReturn);
  window.addEventListener('pageshow',e=>{ if(e.persisted) _onReturn(); });
}

// Fire-and-forget: records that this device started today's game.
// Skipped in dev/test/backlog modes; deduplicated per device per day via localStorage.
// Requires a `starts` table in Supabase; see .claude/VERSIONS.md for setup SQL.
async function _submitStart() {
  const seed = getActiveSeed();
  const key = `gambdle_started_${seed}`;
  if (_ls.getItem(key) || DEV_OVERRIDE || _testActive() || _backlogSeed) return;
  const res = await sbFetch('/rest/v1/starts', {
    method: 'POST',
    headers: { 'Prefer': 'return=minimal' },
    body: { seed, fingerprint: getDeviceId() },
  });
  if (res && res.ok) _ls.setItem(key, '1');
}

// Tells the server this device took the loan today. Sent once per day, and never from dev, test or
// archive runs. Declining the loan doesn't send it.
async function _submitBorrow() {
  const seed = getActiveSeed();
  const key = `gambdle_borrowed_${seed}`;
  if (_ls.getItem(key) || DEV_OVERRIDE || _testActive() || _backlogSeed) return;
  const res = await sbFetch('/rest/v1/borrows', {
    method: 'POST',
    headers: { 'Prefer': 'return=minimal' },
    body: { seed, fingerprint: getDeviceId() },
  });
  if (res && res.ok) _ls.setItem(key, '1');
}

// Tells the server which game this device has reached, so dev stats can show where people stop.
// Sent once per game per day, and never from dev, test or archive runs.
async function _submitProgress(stage) {
  const seed = getActiveSeed();
  const key = `gambdle_progress_${seed}_${stage}`;
  if (_ls.getItem(key) || DEV_OVERRIDE || _testActive() || _backlogSeed) return;
  const res = await sbFetch('/rest/v1/progress', {
    method: 'POST',
    headers: { 'Prefer': 'return=minimal' },
    body: { seed, fingerprint: getDeviceId(), stage },
  });
  if (res && res.ok) _ls.setItem(key, '1');
}

// ─── HISTORY RESTORE ────────────────────────────────────────────────────────
// Streaks are counted from history saved on the device. If that gets wiped, this fills the missing
// days back in from the scores the server has, once a day at page load. It also restores the high
// score and any unlocks that go with it.

// PURE: adds the days missing from `local`. Days already there are never changed, and future days
// or bad values are skipped. Returns the new history, how many days were added, and the best score.
function _mergeHistory(local, rows, today) {
  const hist = { ...local };
  let added = 0;
  for (const r of rows || []) {
    if (!r || r.seed == null || r.chips == null) continue;
    const seed = Number(r.seed), chips = Number(r.chips);
    if (!Number.isInteger(seed) || seed < 20000101 || seed > today || !Number.isFinite(chips)) continue;
    if (hist[seed] === undefined) { hist[seed] = chips; added++; }
  }
  const best = Math.max(0, ...Object.values(hist).map(Number).filter(Number.isFinite));
  return { hist, added, best };
}

async function restoreHistory() {
  if (DEV_OVERRIDE || _testActive() || _backlogSeed) return;
  const today = getDailySeed();
  const key = 'gambdle_history_synced';
  if (_ls.getItem(key) === String(today)) return;
  const rows = await sbJson('/rest/v1/rpc/get_device_history', {
    method: 'POST', body: { p_fingerprint: getDeviceId() }, timeout: 8000,
  });
  if (!Array.isArray(rows)) return;
  let local = {};
  try { local = JSON.parse(_ls.getItem('gambdle_history') || '{}') || {}; } catch (_e) {}
  const { hist, added, best } = _mergeHistory(local, rows, today);
  if (added) _ls.setItem('gambdle_history', JSON.stringify(hist));
  const high = parseInt(_ls.getItem('gambdle_highscore') || '0') || 0;
  if (best > high) {
    _ls.setItem('gambdle_highscore', String(best));
    for (const u of UNLOCKS) if (best >= u.threshold && !getPref(u.prefKey)) setPref(u.prefKey, true);
  }
  _ls.setItem(key, String(today));
  // Don't redraw during a hand. The streak will show on the next screen.
  if ((added || best > high) && !GAMES[S.screen]) render();
}

// The screens that count as progress. Starting game 1 and finishing the run are tracked separately.
const PROGRESS_STAGES = new Set([GAME2, 'roulette', 'ladder']);

// ─── DEVICE INFO ────────────────────────────────────────────────────────────
// Sends one row per device per day with screen size, browser and where the visit came from, for the
// dev Devices page. Never sent from dev, test or archive runs. This is an insert and not an update,
// because updating would mean letting the public read the table.

// Turns a browser's user-agent text into short names. The order matters: Edge, Opera and Samsung
// also say "Chrome", and Chrome also says "Safari".
function _parseUA(ua){
  const s = (ua || '').toLowerCase();
  const browser = /edg\//.test(s) ? 'edge'
    : /opr\/|opera/.test(s) ? 'opera'
    : /samsungbrowser/.test(s) ? 'samsung'
    : /firefox|fxios/.test(s) ? 'firefox'
    : /chrome|crios|chromium/.test(s) ? 'chrome'
    : /safari/.test(s) ? 'safari'
    : 'other';
  const os = /iphone|ipad|ipod/.test(s) ? 'ios'
    : /android/.test(s) ? 'android'
    : /windows/.test(s) ? 'windows'
    : /mac os x|macintosh/.test(s) ? 'macos'
    : /linux/.test(s) ? 'linux'
    : 'other';
  return { browser, os };
}

// Traffic source token: an explicit ?utm_source/?src/?ref param wins; else the referrer's host
// (www-stripped); same-origin referrers and no referrer collapse to 'direct'. Best-effort.
function _srcToken(){
  try {
    const p = new URLSearchParams(location.search);
    const tag = p.get('utm_source') || p.get('src') || p.get('ref');
    if (tag) return tag.slice(0, 40).toLowerCase();
    const ref = document.referrer;
    if (!ref) return 'direct';
    const host = new URL(ref).hostname.replace(/^www\./, '');
    return (!host || host === location.hostname) ? 'direct' : host.slice(0, 60).toLowerCase();
  } catch { return 'direct'; }
}

// Device settings. tz is minutes behind UTC. `private` means localStorage was blocked, which
// usually means private browsing and explains some devices that look new every day.
function _clientPrefs(){
  const mm = (q) => { try { return matchMedia(q).matches; } catch { return false; } };
  return {
    tz: new Date().getTimezoneOffset(),
    reduced_motion: mm('(prefers-reduced-motion: reduce)'),
    color_scheme: mm('(prefers-color-scheme: dark)') ? 'dark' : 'light',
    lang: (navigator.language || '').slice(0, 10),
    private: _ls === sessionStorage,
  };
}

async function _submitClient() {
  const seed = getActiveSeed();
  const key = `gambdle_client_${seed}`;
  if (_ls.getItem(key) || DEV_OVERRIDE || _testActive() || _backlogSeed) return;
  // Skip speculative prerenders (bot/Chrome-prefetch noise); real visible/backgrounded loads still fire.
  if (typeof document !== 'undefined' && document.visibilityState === 'prerender') return;
  const { browser, os } = _parseUA(navigator.userAgent || '');
  const prefs = _clientPrefs();
  const res = await sbFetch('/rest/v1/clients', {
    method: 'POST',
    headers: { 'Prefer': 'return=minimal' },
    body: {
      seed, fingerprint: getDeviceId(),
      w: innerWidth, h: innerHeight, dpr: Math.round((devicePixelRatio || 1) * 100) / 100,
      browser, os, ua: (navigator.userAgent || '').slice(0, 180), src: _srcToken(),
      tz: prefs.tz, reduced_motion: prefs.reduced_motion, color_scheme: prefs.color_scheme,
      lang: prefs.lang, private: prefs.private,
    },
  });
  if (res && res.ok) _ls.setItem(key, '1');
}

// Records where the player was each time the tab is hidden or closed: screen, phase, hand and
// chips. The last one of the day wins, so it shows where they quit. Used by the dev Retention page.
// It goes through the submit_quit database function because players can't read or write the table.
// keepalive lets the request finish while the page is closing.
let _lastQuitSnap = '';
function _submitQuit() {
  if (DEV_OVERRIDE || _testActive() || _backlogSeed) return;
  const g = GAMES[S.screen] || {};
  const phase = g.phaseKey ? (S[g.phaseKey] ?? null) : null;
  const hand  = g.handKey  ? (S[g.handKey]  ?? null) : null;
  const snap = { seed: getActiveSeed(), fingerprint: getDeviceId(), screen: S.screen, phase, hand, chips: S.chips };
  const sig = JSON.stringify([snap.screen, snap.phase, snap.hand, snap.chips]);
  if (sig === _lastQuitSnap) return;
  _lastQuitSnap = sig;
  // Fire-and-forget on an unloading page: not awaited, keepalive so the request survives, no timeout
  // (an AbortController during teardown is pointless). sbFetch swallows any error internally.
  sbFetch('/rest/v1/rpc/submit_quit', {
    method: 'POST',
    keepalive: true,
    body: Object.fromEntries(Object.entries(snap).map(([k, v]) => ['p_' + k, v])),
  });
}

// On phones, "hidden" is the only reliable sign that someone is leaving. pagehide covers desktop.
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => { if (document.hidden) _submitQuit(); });
  window.addEventListener('pagehide', _submitQuit);
}
