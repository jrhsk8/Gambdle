// ─── CONTENTS (search for these names; line numbers change) ─────────────────
//   Version, storage and device ID
//   Random numbers, seeds and day math: mkRng, getDailySeed, getActiveSeed, getRngSeed, getDayNum
//   Streaks and stats: computeStreak, UNLOCKS, profileStats
//   Games: GAMES, GAME1/GAME2, NEXT_SCREEN, next()
//   Supabase address and key, dev mode (DEV_OVERRIDE)
//   Modifiers: getMod, resolveDayMod, pendingPlayersChoice
//   Cards: buildDeck, shuffle, hVal, isBJ
//   Game state (S), loans and going bust, winMult
//   Chips: credit, debit, applyLedger, payout entries
//   Saving: mutate, saveState, loadState
// The day's cards are in deal.js. Results and the move log are in record.js.
// ───────────────────────────────────────────────────────────────────────────

// Set browser tab title
document.title = "♠️ Gambdle";

const GAME_VERSION = 'v1.108';

// Storage wrapper: tries localStorage, falls back to sessionStorage (private browsing).
// State survives tab refreshes in either case; sessionStorage clears when the tab closes.
const _ls = (() => {
  try { localStorage.setItem('_g','1'); localStorage.removeItem('_g'); return localStorage; }
  catch { return sessionStorage; }
})();

// Persistent anonymous device ID stored in localStorage, used to fingerprint submissions.
// Generates a UUID once on first visit; the same device keeps the same ID across days.
function getDeviceId() {
  const KEY = 'gambdle_device_id';
  let id = _ls.getItem(KEY);
  if (!id) {
    id = crypto.randomUUID ? crypto.randomUUID()
      : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
          const r = Math.random() * 16 | 0;
          return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
        });
    _ls.setItem(KEY, id);
  }
  return id;
}

// SplitMix32-style seeded PRNG: returns a function that yields floats in [0, 1).
// The magic constant (0x6d2b79f5), Math.imul (32-bit integer multiply), and >>>0
// (coerce to unsigned 32-bit) are all required to mix the bits well.
function mkRng(seed) {
  let s = (seed ^ 0x6d2b79f5) >>> 0;
  return () => {
    s = Math.imul(s ^ (s >>> 15), s | 1);
    s ^= s + Math.imul(s ^ (s >>> 7), s | 61);
    return ((s ^ (s >>> 14)) >>> 0) / 0x100000000; // 0x100000000 = 2^32, normalizes to [0,1)
  };
}
// The date right now in Arizona, as YYYYMMDD. A new day starts at midnight there for everyone.
const _PHOENIX_OFFSET_MS = 7 * 60 * 60 * 1000;
const liveSeed = () => { const d=new Date(Date.now()-_PHOENIX_OFFSET_MS); return d.getUTCFullYear()*10000+(d.getUTCMonth()+1)*100+d.getUTCDate(); };
// The day this page is playing, fixed when it loads. A run that goes past midnight still belongs to
// the day it started: same cards, same save, same leaderboard. flow.js reloads the page for the new day.
const _pageSeed = liveSeed();
const getDailySeed = () => _pageSeed;
// Returns the seed (YYYYMMDD) for the next Phoenix-time calendar day.
const _nextDailySeed = () => { const s=getDailySeed(), d=new Date(Date.UTC(Math.floor(s/10000),Math.floor((s%10000)/100)-1,s%100+1)); return d.getUTCFullYear()*10000+(d.getUTCMonth()+1)*100+d.getUTCDate(); };
let _backlogSeed = (() => { const v=parseInt(_ls.getItem('gambdle_backlog_seed')||'0'); return v||null; })();
// Today's rank as "top X%", e.g. 12. Filled in once the leaderboard answers, and null until then or
// when too few people have played. buildShareText() uses it for the "Top X%" line.
let _lbTopPct = null;
const getActiveSeed = () => _backlogSeed || getDailySeed();
// Test-only setter: lets dev-advanced.test.js override _backlogSeed without a page reload.
function _setBacklogSeedForTest(v) { _backlogSeed = v; }
// The test seed only counts in dev mode or under the test harness, so a leftover flag in
// localStorage can't affect a real player. DEV_OVERRIDE is defined further down, so this must stay
// a function.
const _testActive = () => (!!DEV_OVERRIDE || !!(typeof window!=='undefined'&&window.__GAMBDLE_TEST__)) && !!_ls.getItem('gambdle_use_test_seed');
function getRngSeed() { return _testActive()?1:(DAILY_SEED_OVERRIDES[getActiveSeed()]||getActiveSeed()); }
function getStateKey() { return _testActive()?'gambdle_test_state':STORAGE_KEY+getActiveSeed(); }

// Start of the daily Gambdle run (May 5th, 2026), used as the baseline for day numbering.
const START_DATE_UTC = Date.UTC(2026, 4, 5);

// Derives the day number from getDailySeed so both are always in sync.
const getDayNum = () => { const s=getDailySeed(); const y=Math.floor(s/10000),m=Math.floor((s%10000)/100)-1,d=s%100; return Math.floor((Date.UTC(y,m,d)-START_DATE_UTC)/86400000)+1; };
const getActiveDayNum = () => { const s=getActiveSeed(); const y=Math.floor(s/10000),m=Math.floor((s%10000)/100)-1,d=s%100; return Math.floor((Date.UTC(y,m,d)-START_DATE_UTC)/86400000)+1; };

// Absolute day index (days since START_DATE) for a YYYYMMDD seed. Lets us tell whether
// two played days are calendar-adjacent regardless of month boundaries.
const _seedDayIndex = s => { const y=Math.floor(s/10000),m=Math.floor((s%10000)/100)-1,d=s%100; return Math.floor((Date.UTC(y,m,d)-START_DATE_UTC)/86400000); };

// Works out the daily streak from saved history (gambdle_history). A missed day breaks it.
//   current: days in a row ending at endSeed. includeEnd counts endSeed even if it isn't saved yet,
//   because the results screen draws before today is saved.
//   best: the longest run ever.
function computeStreak(endSeed = getDailySeed(), includeEnd = false) {
  let hist = {};
  try { hist = JSON.parse(_ls.getItem('gambdle_history') || '{}'); } catch (_e) {}
  const days = new Set(Object.keys(hist).map(s => _seedDayIndex(parseInt(s))));
  if (includeEnd) days.add(_seedDayIndex(endSeed));
  let current = 0, i = _seedDayIndex(endSeed);
  while (days.has(i)) { current++; i--; }
  const sorted = [...days].sort((a, b) => a - b);
  let best = sorted.length ? 1 : 0, run = 1;
  for (let k = 1; k < sorted.length; k++) { run = sorted[k] === sorted[k-1] + 1 ? run + 1 : 1; if (run > best) best = run; }
  return { current, best };
}

// Things players unlock by reaching a score. prefKey is the setting that remembers the unlock. The
// thresholds are also written out in the hints in PICKER_ITEMS (menus.js).
const UNLOCKS = [
  { prefKey: 'orange_back_unlocked', icon: '🟠', label: 'Orange Back', threshold: 1500 },
  { prefKey: 'green_theme_unlocked', icon: '🌿', label: 'Green Theme', threshold: 2000 },
  { prefKey: 'maroon_felt_unlocked', icon: '🟥', label: 'Maroon Felt', threshold: 2500 },
  { prefKey: 'deck_emoji_unlocked',  icon: '😀', label: 'Emoji Deck',  threshold: 3500 },
  { prefKey: 'whale_back_unlocked',  icon: '🐋', label: 'Whale Back',  threshold: 5000 },
  { prefKey: 'golden_back_unlocked', icon: '✨', label: 'Golden Back', threshold: 10000 },
];

// Lifetime stats for the Player Profile window. New players and unreadable history give all zeros.
//   streak: counts back from today, or from yesterday if today isn't finished yet.
//   calendar: the last 28 days, oldest first. 'profit' is 1000 or more, 'loss' is 1 to 999, 'bust'
//   is 0, 'miss' is a day not played.
function profileStats() {
  let hist = {};
  try { hist = JSON.parse(_ls.getItem('gambdle_history') || '{}'); } catch (_e) {}
  const byIndex = {};
  for (const [seed, sc] of Object.entries(hist)) {
    const n = Number(sc);
    if (Number.isFinite(n)) byIndex[_seedDayIndex(parseInt(seed))] = n;
  }
  const scores = Object.values(byIndex);
  const daysPlayed = scores.length;
  const high = parseInt(_ls.getItem('gambdle_highscore') || '0') || 0;
  const best = Math.max(high, ...scores, 0);
  const avg = daysPlayed ? Math.round(scores.reduce((a, b) => a + b, 0) / daysPlayed) : 0;
  const net = scores.reduce((a, b) => a + (b - START_CHIPS), 0);
  const busts = scores.filter(s => s === 0).length;
  const today = _seedDayIndex(getDailySeed());
  let streak = 0;
  for (let i = byIndex[today] !== undefined ? today : today - 1; byIndex[i] !== undefined; i--) streak++;
  const longest = computeStreak().best;
  const calendar = [];
  for (let i = today - 27; i <= today; i++) {
    const sc = byIndex[i];
    calendar.push(sc === undefined ? 'miss' : sc === 0 ? 'bust' : sc >= START_CHIPS ? 'profit' : 'loss');
  }
  const calDates = _calLabels(getDailySeed());
  return { daysPlayed, streak, longest, best, avg, net, busts, calendar, calDates };
}

// Date labels like "12/21" for the 28 calendar days, oldest first. todaySeed is YYYYMMDD.
function _calLabels(todaySeed) {
  const y = Math.floor(todaySeed / 10000);
  const mo = Math.floor((todaySeed % 10000) / 100);
  const d = todaySeed % 100;
  const cur = new Date(Date.UTC(y, mo - 1, d));
  const labels = [];
  for (let i = 27; i >= 0; i--) {
    labels[i] = `${cur.getUTCMonth() + 1}/${cur.getUTCDate()}`;
    cur.setUTCDate(cur.getUTCDate() - 1);
  }
  return labels;
}

// Creates a card object. s accepts shorthand ('s','h','d','c') or a direct suit symbol.
function card(r,s){return{r,s:{s:'♠',h:'♥',d:'♦',c:'♣'}[s]||s};}

// Dev overrides (set by devSetGame); fall back to configured defaults.
const GAME1 = _ls.getItem('gambdle_dev_game1') || 'bj';
const GAME2 = _ls.getItem('gambdle_dev_game2') || 'uth';

// Every game, keyed by screen name. Shared code reads this table instead of checking which game is
// running, so a new game starts here.
//   meta      name, icons and description. Roulette has none because it is always the finale.
//   phaseKey  the S field for the game's phase
//   betKey    the S field for the current bet
//   handKey   the S field for the hand number (3-hand games only)
//   historyKey  the S field listing finished hands
//   txKey     the game's short name in the move log that gets sent to the server
// meta.icon is HTML. meta.shareIcon has to be plain text because it goes in the copied share text.
const GAMES = {
  bj:      { meta: { icon: icon('cards'),  shareIcon: '🃏', name: 'Blackjack',             short: 'Blackjack',    desc: '3 hands · Hit, Stand, Double, Split' }, phaseKey: 'bjPhase',  betKey: 'bjBet',   handKey: 'bjHand', historyKey: 'bjHistory', txKey: 'bj' },
  uth:     { meta: { icon: icon('spade'),  shareIcon: '♠',  name: "Ultimate Texas Hold'em", short: "Hold'em",      desc: '3 hands · Ante, Blind & Play' },        phaseKey: 'uthPhase', betKey: 'uthAnte', handKey: 'uthHand', historyKey: 'uthHistory', txKey: 'uth' },
  poker:   { meta: { icon: icon('spade'),  shareIcon: '♠',  name: '5 Card Poker',           short: '5 Card Poker', desc: '3 hands · Jacks or Better' },           phaseKey: 'pkPhase',  betKey: 'pkBet',   handKey: 'pkHand', historyKey: 'pkHistory', txKey: 'pk' },
  ladder:  { meta: { icon: icon('ladder'), shareIcon: '🪜', name: 'The Ladder',             short: 'The Ladder',   desc: '1 run · Higher or lower, ties lose' },  phaseKey: 'ladPhase', betKey: 'ladBet', txKey: 'lad' },
  roulette:{ phaseKey: 'rPhase', betKey: 'rBet', txKey: 'r' },
};
// txKey also names the total that the server's score check adds up for each game.

// reset(reason) puts a game back to a fresh bet screen. The reason is only a label for readers:
//   'hand-advance'  moving to the next hand
//   'borrow-prep'   the player went bust and may come back after a loan
//   'dev-jump'      the dev menu jumped straight into the Ladder
// Reset clears the current hand only. The hand count and finished hands are left alone.


// Each game's own file replaces the functions it needs. The rest do nothing, so callers never have
// to check whether one exists.
//   screen    returns the screen's HTML (every game must set this)
//   reset     back to a fresh bet screen
//   nextHand  go to the next hand
//   resume    pick an animation back up after a page refresh
//   patchBet  update game-specific parts of the bet screen
// engine.js adds a `replay` function to each game for the server's score check. Blackjack and
// Hold'em also add `rulesFor`, which turns today's modifier into a small set of rules.
for (const _g of Object.values(GAMES)) {
  _g.reset    = _g.reset    || (() => {});
  _g.nextHand = _g.nextHand || (() => {});
  _g.resume   = _g.resume   || (() => {});
  _g.patchBet = _g.patchBet || (() => {});
}

// Display metadata for every slot game (the entries of GAMES that carry `meta`). Read by the
// dev menu (GAME1_OPTIONS) and the share text (buildShareText).
const GAME_META = Object.fromEntries(Object.entries(GAMES).filter(([, g]) => g.meta).map(([k, g]) => [k, g.meta]));

// All games can occupy either slot; dev menu filters out the conflicting selection.
const GAME1_OPTIONS = Object.entries(GAME_META).map(([value, m]) => ({ value, label: m.short }));
const GAME2_OPTIONS = GAME1_OPTIONS;

// Navigation sequence: after each game advance to the next; roulette is always last.
const NEXT_SCREEN = { [GAME1]: GAME2, [GAME2]: 'roulette' };

// Which screen comes after `cur`? Everything it needs is passed in through `f`:
//   handsLeft   still hands to play, so stay here
//   ladderFree  today has the free Ladder bonus round
//   ladPlayed   that bonus round is already done
//   rResolved   roulette is finished
//   busted, borrowUsed   the bonus round only happens when these two match
// Normal order is game 1, game 2, roulette, results, with the bonus round just before results.
function next(cur, f = {}){
  if(f.handsLeft) return cur;
  let s = NEXT_SCREEN[cur] || 'results';
  if(s==='results' && f.ladderFree && !f.ladPlayed && f.rResolved && f.busted===f.borrowUsed) s='ladder';
  return s;
}

const STORAGE_KEY = 'gambdle_state_';
const ANIM_NONE = 99; // sentinel: suppress card animation on this hand

// ─── SUPABASE CONFIG ──────────────────────────────────
const SUPABASE_URL = 'https://kxbteesmfozqzoxzktzv.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imt4YnRlZXNtZm96cXpveHprdHp2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzgyMDk3OTEsImV4cCI6MjA5Mzc4NTc5MX0.oiDpuibLU5zZWKjm5LEoXRJGyOLBWieSO5FhPl4I3UU';
// Headers for every Supabase request. The key is meant to be public. The database's own rules
// decide what it can do.
const SUPABASE_HEADERS = { 'Content-Type': 'application/json', 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${SUPABASE_ANON_KEY}` };

// DEV_OVERRIDE turns on via ?dev=true in the URL.
const urlParams = new URLSearchParams(window.location.search);
let DEV_OVERRIDE = urlParams.get('dev') === 'true' ? {} : null;
if(DEV_OVERRIDE) {
  document.body.classList.add('dev-mode');
  // Dev mode plays a fixed practice deck under its own save. That way it can't reveal today's or a
  // future day's cards, and dev chips never reach the real save. Past days are exempt because their
  // leaderboards are closed. The flag is set or cleared on every load so it always matches the
  // chosen day.
  const _pastArchiveDay = _backlogSeed && _backlogSeed < getDailySeed();
  if (_pastArchiveDay) _ls.removeItem('gambdle_use_test_seed');
  else _ls.setItem('gambdle_use_test_seed', '1');
}

// ─── MODIFIER RESOLUTION ────────────────────────────────────────────────────
// Today's modifier is the first of these that exists: a dev-menu override, a date entry in
// DAILY_MODIFIERS, then the repeating CYCLE_ORDER list. On a Player's Choice day the player's pick
// then replaces it.
//
// This is split in two because the picker screen needs the day's choices before a pick is made. The
// game and the server's score check both use these functions, so they always agree on the day's
// rules.

// A modifier reference is either a PRESET_MODIFIERS key (string) or an inline preset object. This
// turns either into the preset object (or null), so live play and the server replay normalize a
// day's modifier reference the same way.
function normalizeModRef(ref) {
  if (!ref) return null;
  return typeof ref === 'string' ? PRESET_MODIFIERS[ref] : ref;
}

// On a Player's Choice day, swaps in the player's pick. On any other day, or before a pick, returns
// `mod` unchanged.
function applyPlayersChoice(mod, pick) {
  return (mod && mod.choices && pick) ? (PRESET_MODIFIERS[pick] || mod) : mod;
}

// Finds the day's modifier, before any Player's Choice pick. Returns the preset, or null.
//   seed       the date (YYYYMMDD)
//   dayNum     the day number, used to find the slot in CYCLE_ORDER
//   forcedMod  dev menu only
function resolveDayMod(seed, dayNum, forcedMod) {
  return normalizeModRef(forcedMod || DAILY_MODIFIERS[seed] || cycledModKey(dayNum));
}

// Resolves today's active modifier preset object (forced > date override > cycle), before the
// player's choice is applied. See `resolveDayMod` above for why it stops there.
function _activeMod() {
  return resolveDayMod(getActiveSeed(), getActiveDayNum(), S.forcedMod);
}

function getMod(key) {
  // Once the player commits a Player's Choice pick, the active modifier IS their chosen preset,
  // so every getMod() call (game rules, banner title/desc, results recalc) reads through it.
  const mod = applyPlayersChoice(_activeMod(), S.pcPick);
  return (mod && mod[key] !== undefined) ? mod[key] : null;
}

// Returns the three offered choice presets ({key, ...preset}) when today is a Player's Choice day
// and the player hasn't committed yet: otherwise null. Drives the picker screen and start routing.
function pendingPlayersChoice() {
  const mod = _activeMod();
  if (mod && mod.choices && !S.pcPick) {
    return mod.choices.map(k => ({ key: k, ...PRESET_MODIFIERS[k] }));
  }
  return null;
}

// ─── CARD UTILITIES ───────────────────────────────────────────
const SUITS=['♠','♥','♦','♣'], RANKS=['2','3','4','5','6','7','8','9','10','J','Q','K','A'];
const RED_S=new Set(['♥','♦']);
const buildDeck=()=>SUITS.flatMap(s=>RANKS.map(r=>({s,r})));
// Fisher-Yates shuffle: returns a new shuffled array, leaves the original unchanged.
function shuffle(d,rng){const a=[...d];for(let i=a.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
// Suited Up: a fresh deck where the player's two cards are a suited pair in sequence, 7-8 up to
// K-A. Dealer and community cards come from what's left. The game and the server's score check both
// use this.
const UTH_CONN_LOWS=['7','8','9','10','J','Q','K'], UTH_CONN_NEXT={'7':'8','8':'9','9':'10','10':'J','J':'Q','Q':'K','K':'A'};
function suitedConnectorDeal(hr){
  const d=shuffle(buildDeck(),hr);
  const lo=UTH_CONN_LOWS[Math.floor(hr()*UTH_CONN_LOWS.length)], hi=UTH_CONN_NEXT[lo];
  const suit=SUITS[Math.floor(hr()*SUITS.length)];
  const rest=d.filter(c=>!(c.s===suit&&(c.r===lo||c.r===hi)));
  return {hole:[{s:suit,r:lo},{s:suit,r:hi}], dealer:[rest[0],rest[1]], comm:rest.slice(2,7)};
}
function cVal(r){return 'JQK'.includes(r)?10:r==='A'?11:+r;}
// Totals a hand; aces start as 11 and are downgraded to 1 one-at-a-time to avoid bust.
function hVal(cs){let v=0,a=0;for(const c of cs){v+=cVal(c.r);if(c.r==='A')a++;}while(v>21&&a-- >0)v-=10;return v;}
// Like hVal, but also says whether an ace is still counting as 11 (a "soft" hand). Used by
// seedcheck.js.
function hValSoft(cs){let v=0,a=0;for(const c of cs){v+=cVal(c.r);if(c.r==='A')a++;}while(v>21&&a>0){v-=10;a--;}return{total:v,soft:a>0};}
// Returns "8 / 18" for soft hands (ace still counted as 11), or a plain number string.
function hValDisplay(cs){
  let v=0,aces=0;
  for(const c of cs){v+=cVal(c.r);if(c.r==='A')aces++;}
  let red=0;while(v>21&&red<aces){v-=10;red++;}
  if(aces-red>0&&v<=21){const hard=v-10*(aces-red);return`${hard} / ${v}`;}
  return String(v);
}
// True only for a two-card 21 (the deal); hitting to 21 does not count as blackjack.
const isBJ=cs=>cs.length===2&&hVal(cs)===21;


// ─── GLOBAL STATE ───────────────────────────────────────────
const START_CHIPS=1000;
const BORROW_AMOUNT=50; // chips loaned to a busted player; deducted from next day's starting stack
// `icon` is for the results screen, and `emoji` for the text that gets shared.
const CHIP_TIERS=[
  {min:2500,emoji:'🐋',icon:'whale',  label:'Whale'},
  {min:1500,emoji:'💎',icon:'diamond',label:'High Roller'},
  {min:1000,emoji:'🎓',icon:'cap',    label:'Apprentice'},
  {min:1,   emoji:'😢',icon:'sad',    label:'Survivor'},
  {min:0,   emoji:'🤡',icon:'clown',  label:'Bozo'},
];
// Always returns a tier: fallback to the last entry so NaN/negative chips never return undefined.
function getTier(chips){return CHIP_TIERS.find(t=>chips>=t.min)||CHIP_TIERS[CHIP_TIERS.length-1];}

// Titles for the Player Profile, based on chips won or lost over all days. Kept apart from
// CHIP_TIERS because these totals get much bigger and can be negative.
const NET_TIERS=[
  {min:250000,   emoji:'👑', label:'House Legend'},
  {min:100000,   emoji:'💰', label:'Mogul'},
  {min:50000,    emoji:'🏦', label:'The House'},
  {min:25000,    emoji:'🎩', label:'Pit Boss'},
  {min:10000,    emoji:'🦈', label:'Card Shark'},
  {min:2500,     emoji:'💵', label:'Grinder'},
  {min:0,        emoji:'👶', label:'Novice'},
  {min:-4999,    emoji:'📉', label:'In the Red'},
  {min:-Infinity,emoji:'🕳️', label:'Down the Hole'},
];
// Always returns a tier: the -Infinity floor catches any loss, and NaN falls back to the last entry.
function getNetTier(net){return NET_TIERS.find(t=>net>=t.min)||NET_TIERS[NET_TIERS.length-1];}
let S={
  screen:'intro', chips:START_CHIPS, day:getActiveDayNum(),
  bjHand:0, bjPhase:'bet', bjBet:0,
  bjPlayer:[], bjDealer:[], bjResult:null,
  bjHistory:[], bjIdx:0,
  bjDeck2:null, bjDeck2Idx:0, bjCandidates:null,  // Double Vision: this hand's own deck, the next card's position, and the two hands to choose from
  bjSplit:false, bjSplitHands:[], bjSplitActive:0, bjSplitBets:[], bjSplitResults:[], bjSplitDone:[], bjDoubled:false, bjSplitDoubled:[],
  bjAnimFrom:0, bjDealerAnimFrom:0, bjSplitAnimFrom:[], bjDealerReveal:false, bjCelebrating:false,
  bjActed:false,    // the player stood or doubled, so a refresh goes to the dealer's turn

  pkHand:0, pkPhase:'bet', pkBet:0,
  pkCards:[], pkHeld:new Set(), pkFinal:[], pkHistory:[], pkRevealStep:0,
  uthHand:0, uthPhase:'bet', uthAnte:0, uthRaise:0, uthRaiseMult:0,
  uthRaised:false, uthFolded:false,
  uthHole:[], uthDealer:[], uthComm:[],
  uthPrivate:null,  // Sixth Sense: the player's private card, shown from the turn
  uthRevealComm:0, uthPrevRevealComm:0, uthHistory:[],
  ladPhase:'bet',   // The Ladder: 'bet' | 'climb' | 'done'
  ladBet:0, ladFree:false,
  ladIdx:0,         // index of the current (face-up) card in DEAL.ladderCards
  ladRung:0,        // rungs climbed (0..7)
  ladResult:null,   // {delta, rung, outcome:'cash'|'crash'|'top', free} once the run ends
  rPhase:'bet', rBets:[], rBet:0, rPick:null, rResult:null,
  rSpin:null,       // the winning number (set at spin time, null until first spin)
  rSpin2:null,      // second winning number for the Double Ball modifier (r_double_ball)
  rReSpun:false,    // true once the player uses their free re-spin (r_respin modifier)
  rSpinAcq:null,    // this spin's random numbers and whether they came from the server; null until they arrive
  rUnverified:false,// spin fell back to a local draw (server unreachable): derived from rSpinAcq.verified; submission carries the flag
  tx:[],            // append-only transcript of replay-relevant decisions (see txLog)
  timeTravelUsed:false, // whether the one-time daily UTH re-deal (uth_time_travel) has been used
  uthRedealPtr:27,  // next index into DEAL.uthDeck's unused tail (cards 27+) for Time Travel re-deals
  forcedMod: null,  // dev override: set by devApplyMod(), cleared on next loadState()
  peeksUsed: 0,     // count of daily dealer peeks consumed (limit = the peek modifier's value)
  peekAt: null,     // {game, hand} of the last peek, so only that hand shows the card
  borrowUsed: false,        // true once the daily borrow option has been taken or declined
  borrowAmount: 0,          // actual chips borrowed (may exceed BORROW_AMOUNT under min_chips modifier)
  borrowReturnScreen: null, // screen to navigate to after borrowing chips
  debtApplied: 0,           // yesterday's loan, taken off today's starting chips
  safetyNet: null,          // Safety Net day: {amt, slot, hand} once it has paid out
  pcPick: null,             // Player's Choice: the chosen modifier key once committed (null until picked)
};

// True when the daily borrow option can still be shown: not yet used, and roulette not yet spun.
function _canShowBorrow() {
  return !S.borrowUsed && S.rResult === null;
}

// How much to lend a busted player: at least BORROW_AMOUNT, and enough to bet in every game still
// ahead. Hold'em only allows 2/3 of the stack as a bet, so on a day with a 100 minimum the loan is
// 150.
function _effectiveBorrowAmount() {
  const minC = getMod('min_chips') || 0;
  const perSlot = [GAME1, GAME2, 'roulette'].map(g => minStakeFor(g, minC));
  return Math.max(BORROW_AMOUNT, ...perSlot);
}

// True when the player can no longer place a valid bet (< 10 chips, or below the min_chips modifier floor).
function isChipBusted() {
  if (S.chips < 10) return true;
  const minC = getMod('min_chips') || 0;
  return minC > 0 && S.chips < minC;
}

// The win multiplier: 2 on All In or Skip days, 2 on Comeback days while under 1000 chips,
// otherwise 1. `mod` looks up a modifier value. The game and the server's score check both use
// this.
function winMultFor(mod, chips){
  if(mod('all_in_or_skip'))return 2;
  if(mod('comeback')&&chips<1000)return 2;
  return 1;
}
// Live win multiplier: winMultFor read through getMod against the live S.chips.
function winMult(){ return winMultFor(getMod, S.chips); }

// Lucky suit days: a win pays 25% more for each card of the day's suit in `cards`. Returns 1 on any
// other day. Blackjack counts the whole hand, Hold'em only the player's own two cards.
function suitBoostFor(mod, cards){
  const suit=mod('suit_bonus');
  return suit ? 1+0.25*cards.filter(c=>c.s===suit).length : 1;
}

// Safety Net day: the chips to give back after a hand that left the player bust, or 0. Only works
// once. The game and the server's score check both use this.
function safetyNetPay(mod, chips, used){ return !used && chips<10 ? (mod('safety_net')||0) : 0; }
// Pays it out in the game. Remembers which hand it was, so that hand's result screen can say so.
function catchBust(slot, hand){
  const amt=safetyNetPay(getMod, S.chips, !!S.safetyNet);
  if(amt){ credit(amt,'safety-net'); S.safetyNet={amt,slot,hand}; }
}

// ─── CHIP ACCOUNTING ────────────────────────────────────────────────────────
// Every change to the player's chips goes through credit() or debit(). They round to whole chips
// and never go below 0. `reason` only shows up in the dev-mode console log.
function credit(n, reason){
  S.chips += Math.round(n);
  if(DEV_OVERRIDE) console.log(`[chips] +${Math.round(n)} (${reason||'?'}) → ${S.chips}`);
}
function debit(n, reason){
  S.chips = Math.max(0, S.chips - Math.round(n));
  if(DEV_OVERRIDE) console.log(`[chips] -${Math.round(n)} (${reason||'?'}) → ${S.chips}`);
}

// A payout can be applied to the real game (liveAcct below) or to the server's score check
// (_engAcct in engine.js). Both offer { chips, credit, debit }, and both must round the same way or
// the scores won't match.

// Applies payouts to the player's real chips.
function liveAcct(){
  return {
    get chips(){ return S.chips; },
    credit(n, reason){ credit(n, reason); },
    debit(n, reason){ debit(n, reason); },
  };
}

// Applies a list of payouts in order. Each game returns its payouts as a list of {op, n, reason},
// so the real game and the server's score check pay out identically. Don't merge entries: each one
// is rounded separately.
function applyLedger(acct, ledger){
  for(const e of ledger){
    if(e.op==='debit') acct.debit(e.n, e.reason);
    else acct.credit(e.n, e.reason);
  }
}

// ─── PAYOUT ENTRIES ─────────────────────────────────────────────────────────
// Mistakes in a payout entry throw an error in dev mode and tests only, never for players.
// record.js has the same check, but it can't be shared because record.js isn't part of the server
// bundle.
const _ledgerStrict = () => !!DEV_OVERRIDE || !!(typeof window !== 'undefined' && window.__GAMBDLE_TEST__);
// Every reason a payout may use. Add new ones here first, or ledgerEntry throws in dev mode.
const LEDGER_REASONS = new Set([
  'bj-blackjack', 'bj-win', 'bj-push', 'bj-split-win', 'bj-split-push',
  'uth-play', 'uth-ante', 'uth-ante-push', 'uth-blind', 'uth-push',
  'roulette', 'ladder',
]);
// Builds one payout entry, checking it for typos in dev mode and tests.
function ledgerEntry(op, n, reason){
  if(_ledgerStrict()){
    if(op!=='credit' && op!=='debit') throw new Error(`ledgerEntry: op must be 'credit'|'debit', got '${op}'`);
    if(!Number.isFinite(n) || n<0) throw new Error(`ledgerEntry: n must be a finite number >= 0, got ${n}`);
    if(!LEDGER_REASONS.has(reason)) throw new Error(`ledgerEntry: unknown reason '${reason}'. Add it to LEDGER_REASONS (core.js) if new.`);
  }
  return {op, n, reason};
}
// Shorthand for building payout entries. Unlike credit() and debit(), these don't change any chips.
const mkCredit = (n, reason) => ledgerEntry('credit', n, reason);
const mkDebit  = (n, reason) => ledgerEntry('debit', n, reason);

// Changes S and then saves, even if `fn` returns early or throws. Use this for every change to S so
// the save can't be forgotten. It doesn't redraw the screen. For async work, await first and then
// call mutate().
//   mutate(s => { s.bjPhase = 'play'; });
function mutate(fn){
  try { return fn(S); }
  finally { saveState(); }
}


// Writes the current run state to _ls for persistence.
function saveState() {
  const toSave = { ...S, pkHeld: [...S.pkHeld] };
  _ls.setItem(getStateKey(), JSON.stringify(toSave));
  if (S.screen === 'results' && !_testActive() && !_backlogSeed) {
    const high = parseInt(_ls.getItem('gambdle_highscore') || '0');
    if (S.chips > high) {
      _ls.setItem('gambdle_highscore', S.chips.toString());
      let unlockMsg = null;
      for (const [min, key, txt] of [
        [1500,  'orange_back_unlocked',  '🟠 Orange Card Back unlocked! Check Preferences.'],
        [2000,  'green_theme_unlocked',  '🌿 Luna Green theme unlocked! Check Preferences → Theme.'],
        [2500,  'maroon_felt_unlocked',  '🎱 Maroon Felt unlocked! Check Preferences.'],
        [3500,  'deck_emoji_unlocked',   '🌱 Emoji Deck unlocked! Check Preferences.'],
        [5000,  'whale_back_unlocked',   '🐋 Whale Card Back unlocked! Check Preferences.'],
        [10000, 'golden_back_unlocked',  '🏆 Golden Card Back unlocked! Check Preferences.'],
      ]) if (S.chips >= min && !getPref(key)) { setPref(key, true); unlockMsg = txt; }
      if (unlockMsg) setTimeout(()=>toast(unlockMsg), 1200);
    }
    // Only start a new history if the saved one can't be read. If saving fails, e.g. storage is
    // full, keep the old one. Overwriting it with just today is what used to wipe long streaks.
    let history;
    try { history = JSON.parse(_ls.getItem('gambdle_history') || '{}') || {}; } catch (_e) { history = {}; }
    history[getDailySeed()] = S.chips;
    try { _ls.setItem('gambdle_history', JSON.stringify(history)); } catch (_e) {}
  }
}

// Loads any existing saved progress for the current day.
function loadState() {
  const saved = _ls.getItem(getStateKey());
  let parsed = null;
  if (saved) {
    // If the save is damaged, start the day fresh. Otherwise the error would leave a blank page.
    try { parsed = JSON.parse(saved); } catch (e) { parsed = null; }
  }
  if (parsed) {
    if (Array.isArray(parsed.pkHeld)) parsed.pkHeld = new Set(parsed.pkHeld);
    S = { ...S, ...parsed, day: getActiveDayNum() };
    _normalizeRounds(); // upgrade any pre-v1.42 settled records to the canonical shape before anything reads them

    // Migrate: old saves used 'poker' as a generic game-2 screen key; now it means 5-card poker specifically.
    if (S.screen === 'poker' && GAME2 !== 'poker') S.screen = GAME2;
    // Guard: if no game has been started at all, chips must equal the day's starting stack
    // (START_CHIPS minus any applied borrow debt) regardless of saved value.
    const _noProg = !S.bjHistory.length && !S.uthHistory.length && !S.pkHistory.length
                 && S.rResult === null && S.bjBet === 0 && S.uthAnte === 0 && S.pkBet === 0 && !S.rBets.length;
    if (_noProg) S.chips = Math.max(0, START_CHIPS - (S.debtApplied || 0));
    // On a finished run, work the chips out again from the recorded results so an old or edited
    // save can't show a wrong score. Skipped in dev mode, where chips can be added by hand.
    if (S.screen === 'results' && !DEV_OVERRIDE) {
      const _calc = recalcChips();
      // Clamp at 0: a chip balance can never be negative (debit() floors at 0), so a sub-zero recalc
      // means a corrupted/edited save · never let it be displayed, shared, or submitted to the board.
      S.chips = Number.isFinite(_calc) ? Math.max(0, _calc) : S.chips;
    }
  } else {
    // No saved state for today: apply borrow debt only if it targets today's exact seed.
    // If the player skipped the target day, the debt expires without applying.
    // Skip in test/backlog modes so practice runs don't consume or create debt.
    if (!_testActive() && !_backlogSeed) {
      try {
        const raw = _ls.getItem('gambdle_borrow_debt');
        if (raw) {
          const debt = JSON.parse(raw);
          if (typeof debt.targetSeed !== 'number' || typeof debt.amount !== 'number') {
            // Malformed entry: clear immediately rather than leaving it stuck forever.
            _ls.removeItem('gambdle_borrow_debt');
          } else {
            if (debt.targetSeed === getDailySeed()) {
              // Clamp at 0 so a corrupted/oversized debt can't seed the day with a negative balance.
              S.chips = Math.max(0, START_CHIPS - debt.amount);
              // Remember that the loan was taken off. The score is worked out again from 1000 chips
              // at the end, so without this the player would get the loan back.
              S.debtApplied = debt.amount;
              tx('sys', 'debt', { amt: debt.amount });
            }
            // Clear once the target day has arrived or passed (expired or consumed).
            if (getDailySeed() >= debt.targetSeed) {
              _ls.removeItem('gambdle_borrow_debt');
            }
            // The debt key is consumed above; persist immediately, or a reload before the first
            // in-game save would restart the day at the full START_CHIPS with the debt gone.
            if (S.debtApplied) saveState();
          }
        }
      } catch {
        _ls.removeItem('gambdle_borrow_debt');
      }
    }
  }
  const forced = _ls.getItem('gambdle_forced_mod');
  if (forced) {
    S.forcedMod = forced;
    _ls.removeItem('gambdle_forced_mod');
    saveState();
  }
}
