// ─── RESULTS AND MOVE LOG ───────────────────────────────────────────────────
// Two things are saved during a run: the result of each round (mkOutcome) and every move the player
// makes (tx). The server uses the move log to check the score.
//
// ─── ROUND RESULTS ──────────────────────────────────────────────────────────
// Every game saves a finished round as {slot, delta, result, ...details}. `delta` is the change in
// chips and is the only part used for the score. The details are for display.
//
// The details allowed for each game. Anything else is probably a typo, and throws in dev mode and
// tests. 'pk' is 5 Card Poker, 'r' is roulette and 'lad' is the Ladder.
const ROUND_DETAIL_KEYS = {
  bj:  ['bet', 'player', 'dealer'],
  uth: ['ante', 'blind', 'play', 'playMult', 'anteDelta', 'blindDelta', 'playDelta', 'playerBest', 'dealerBest', 'dealerQualifies', 'hole'],
  pk:  ['bet', 'pts'],
  r:   ['bets', 'skipped'],
  lad: ['rung', 'free'],
};
// Only check for typos in dev mode and tests. A real player's game should never crash over one.
const _strictRounds = () => !!DEV_OVERRIDE || !!(typeof window !== 'undefined' && window.__GAMBDLE_TEST__);
function _validateRound(slot, detail){
  const allowed = ROUND_DETAIL_KEYS[slot];
  if(!allowed) throw new Error(`mkOutcome: unknown slot '${slot}'`);
  for(const k of Object.keys(detail)) if(!allowed.includes(k))
    throw new Error(`mkOutcome: '${slot}' detail has unexpected key '${k}'. Typo? Expected one of: ${allowed.join(', ')}`);
}
function mkOutcome(slot, delta, result, detail = {}){
  if(_strictRounds()){
    // `delta` (the only field score derivation reads) and `result` are essential: a non-finite
    // delta or a missing result would silently corrupt the score or the replay.
    if(!Number.isFinite(delta)) throw new Error(`mkOutcome: '${slot}' delta must be a finite number, got ${delta}`);
    if(result == null) throw new Error(`mkOutcome: '${slot}' missing result`);
    _validateRound(slot, detail);
  }
  return { slot, delta, result, ...detail };
}

// A game's finished hands. Roulette and the Ladder save a single result and not a list, so they
// give an empty one.
function gameHistory(g){ return S[GAMES[g]?.historyKey] || []; }
// Non-finite deltas (undefined, NaN) are skipped rather than poisoning the whole sum.
function gameNet(g){ return gameHistory(g).reduce((a,h)=>a+(Number.isFinite(h.delta)?h.delta:0),0); }
// Every finished round today, from all games, as one list.
function settledOutcomes(){ return [...gameHistory(GAME1), ...gameHistory(GAME2), ...(S.rResult ? [S.rResult] : []), ...(S.ladResult ? [S.ladResult] : [])]; }
// Adds up the score from the saved results, so an edited or old save can't raise it. Returns NaN if
// the history is damaged, and callers then keep the saved total.
// Yesterday's loan is taken off (S.debtApplied) and today's loan is added. Declining a loan also
// sets borrowUsed, but leaves borrowAmount at 0, so nothing is added. The Safety Net payout is added too.
function recalcChips(){ return START_CHIPS - (S.debtApplied || 0) + (S.borrowUsed ? S.borrowAmount : 0) + (S.safetyNet?.amt || 0) + settledOutcomes().reduce((a,r)=>a+(Number.isFinite(r.delta)?r.delta:0),0); }
// Updates saves from before v1.42 to the current format. Scores don't change. Safe to run twice.
function _normalizeRounds(){
  [['bj', S.bjHistory], ['uth', S.uthHistory], ['pk', S.pkHistory]].forEach(([g, arr]) => {
    if (Array.isArray(arr)) arr.forEach(r => { if (r && r.slot == null) r.slot = g; });
  });
  const r = S.rResult;
  if (r && r.slot == null) { r.slot = 'r'; if (r.result == null) r.result = r.skipped ? 'skipped' : r.delta > 0 ? 'win' : r.delta < 0 ? 'lose' : 'push'; }
  const l = S.ladResult;
  if (l && l.slot == null) { l.slot = 'lad'; if (l.result == null) l.result = l.outcome; }
}

// ─── MOVE LOG ───────────────────────────────────────────────────────────────
// Every choice that affects the score: bets, moves, the loan, the Player's Choice pick, Time Travel
// and roulette bets. It's sent with the score. Peeking at the dealer's card isn't logged because it
// changes nothing.
// Write to it with tx(). See .claude/LEADERBOARD-INTEGRITY.md.
//
// The moves allowed in each game and the values each must include. Mistakes throw in dev mode and
// tests. `g` and `a` are always needed, and `h` is added automatically.
const TX_SHAPE = {
  bj:  { skip:[], deal:['bet'], pick:['s'], hit:[], stand:[], double:[], split:[] },
  uth: { skip:[], deal:['ante'], timetravel:['st'], raise:['mult'], check:[], fold:[] },
  pk:  { skip:[], deal:['bet'], draw:['held'] },
  lad: { stake:['v'], hi:[], lo:[], cash:[] },
  r:   { skip:[], spin:['bets'], keep:[] },
  sys: { borrow:['amt'], pick:['mod'], debt:['amt'] },
};
function _validateTx(e){
  if(!e || typeof e !== 'object') throw new Error(`txLog: event must be an object, got ${e}`);
  const actions = TX_SHAPE[e.g];
  if(!actions) throw new Error(`txLog: unknown game '${e.g}'`);
  const required = actions[e.a];
  if(!required) throw new Error(`txLog: unknown '${e.g}' action '${e.a}'. Expected one of: ${Object.keys(actions).join(', ')}`);
  for(const k of required) if(e[k] === undefined) throw new Error(`txLog: '${e.g}' ${e.a} missing required field '${k}'`);
}
// Mistakes only throw in dev mode and tests, never for a real player.
function txLog(e){
  if(_strictRounds()) _validateTx(e);
  if(Array.isArray(S.tx)) S.tx.push(e);
}

// Where each game keeps its hand number. Roulette and the Ladder don't have hands, so tx() leaves
// `h` out for them.
const _TX_HAND_KEY = { bj:'bjHand', uth:'uthHand', pk:'pkHand' };
// Adds a move to the log, e.g. tx('bj', 'deal', {bet: 100}). `g` is the game and `a` is the action.
// The hand number is filled in for you.
function tx(g, a, extra){
  const e = { g, a };
  const hk = _TX_HAND_KEY[g];
  if(hk) e.h = S[hk];
  if(extra) Object.assign(e, extra);
  txLog(e);
}
