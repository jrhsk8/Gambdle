// The Ladder: guess whether the next card is higher or lower. Each right guess climbs a step and
// raises the prize. A wrong guess or a tie ends the run. The player can cash out after the first
// step.
// Everyone gets the same 8 cards each day. On free days, losing costs nothing and cashing out keeps
// the whole prize.

// ─── THE LADDER LOGIC ─────────────────────────────────────────

const LADDER_MULTS = [1.5, 2.2, 3.2, 5, 8, 13, 21];

// The day's 8 cards. Use this and not DEAL directly.
function _ladCards(){ return DEAL.ladderCards; }

// Rank order for hi-lo: RANKS is already ordered 2..A, so the index is the value (A high).
function ladRankVal(r){ return RANKS.indexOf(r); }

// True when the call wins. Equal ranks lose regardless of direction (ties lose).
function ladCallCorrect(cur, next, dir){
  const c = ladRankVal(cur.r), n = ladRankVal(next.r);
  if (n === c) return false;
  return dir === 'hi' ? n > c : n < c;
}

// Pot after `rung` correct calls. Always rounded from the original stake so
// multipliers never compound rounding error.
function ladPotAt(stake, rung){ return rung === 0 ? stake : Math.round(stake * LADDER_MULTS[rung - 1]); }

// The most you can bet: 25% of your chips, but at least 25. The rule is in bet.js.
function ladMaxStake(){ return ladderMaxStake(S.chips); }

// ─── FREE ENTRY ─────────────────────────────────────────────────────────────
// There are two ways to ask "is this free?":
//   getMod('ladder_free')  is today a free Ladder day? Use this before a run starts.
//   S.ladFree              did this run start free? Set once at the start and never changed.
function ladderMode(){
  const modFree = getMod('ladder_free');
  // Before commit, "free" previews today's mod; after commit it's the latched S.ladFree.
  const free = S.ladPhase === 'bet' ? !!modFree : S.ladFree;
  // The bet limit for the Ladder. On free days the bet is fixed, so the screen shows "FREE" and the
  // amount in place of the limit.
  const guard = betGuard('ladder', S.chips, {});
  return {
    free,
    // The stake this run is (or will be) playing for.
    stake: free ? (S.ladPhase === 'bet' ? modFree : S.ladBet) : S.ladBet,
    // Cap/lock on the bet-phase stake control: free days lock to the mod value; standalone
    // days cap at the 25%-of-stack rule.
    maxStake: free ? modFree : guard.max,
    // The bet-phase cap label (standalone days only).
    label: guard.label,
    // Free entry locks the stake (no chip picker); standalone lets the player choose.
    canEditBet: !free,
    // What a crash costs: nothing on a free run, the whole bet on a paid one.
    crashDelta: free ? 0 : -S.ladBet,
    // Whether today runs a free bonus round at all, independent of whether a Round
    // has started (used by flow.js routing and the roulette advance prompt).
    detourToday: !!modFree,
  };
}

// Places the bet and starts the climb. On free days the bet is fixed by the modifier. Otherwise it
// must be between 25 and ladMaxStake().
function ladStakeCommit(){
  if (S.ladPhase !== 'bet') return;
  const mode = ladderMode();
  if (mode.free) { S.ladBet = mode.stake; S.ladFree = true; }
  if (!S.ladFree && (S.ladBet < 25 || S.ladBet > ladMaxStake())) return;
  tx('lad', 'stake', {v:S.ladBet});
  mutate(s => { s.ladPhase = 'climb'; s.ladIdx = 0; s.ladRung = 0; });
  _ladAfterAction('chips');
}

// One higher/lower call against the next card in the shared sequence.
function ladCall(dir){
  if (S.ladPhase !== 'climb') return;
  const cards = _ladCards();
  const cur = cards[S.ladIdx], next = cards[S.ladIdx + 1];
  tx('lad', dir);
  if (ladCallCorrect(cur, next, dir)) {
    mutate(s => { s.ladRung++; s.ladIdx++; });
    if (S.ladRung >= LADDER_MULTS.length) { _ladSettle('top'); return; }
    _ladAfterAction('card');
  } else {
    S.ladIdx++; // advance so the killer card is the one on display
    _ladSettle('crash');
  }
}

function ladCashOut(){
  if (S.ladPhase !== 'climb' || S.ladRung < 1) return;
  tx('lad', 'cash');
  _ladSettle('cash');
}

// PURE: works out the result of a finished run. On a free run, a loss costs nothing and a win keeps
// the whole prize. On a paid run, a loss costs the bet and a win is the prize minus the bet.
function resolveLadder(outcome, bet, rung, free){
  const pot = ladPotAt(bet, rung);
  const delta = outcome === 'crash' ? (free ? 0 : -bet)
                                    : (free ? pot : pot - bet);
  return { delta, result: outcome };
}

// Turns the result into a payout. The Ladder is the only game that can take chips here, because its
// bet isn't taken at the start.
function ladderAward(delta){ return delta>0 ? [mkCredit(delta, 'ladder')] : delta<0 ? [mkDebit(-delta, 'ladder')] : []; }

// Ends the run: applies the chip delta and records ladResult for recalcChips,
// the results screen, and the share text. Free entry: crash costs nothing,
// cash out keeps the full pot.
function _ladSettle(outcome){
  const free = ladderMode().free;
  const { delta } = resolveLadder(outcome, S.ladBet, S.ladRung, free);
  applyLedger(liveAcct(), ladderAward(delta));
  mutate(s => {
    s.ladResult = mkOutcome('lad', delta, outcome, { rung: s.ladRung, free });
    s.ladPhase = 'done';
  });
  // Cash out is a money event (chips); crash/top reveal a card (card sound).
  _ladAfterAction(outcome === 'cash' ? 'chips' : 'card');
}

// Updates the screen after a move. Does nothing if the screen isn't showing, which happens in some
// tests. `snd` is 'chips' for betting and cashing out, or 'card' for a new card.
function _ladAfterAction(snd){
  if (typeof document === 'undefined' || S.screen !== 'ladder' || typeof render !== 'function') return;
  if (snd === 'card' && typeof sndCard === 'function') sndCard(120);
  else if (snd === 'chips' && typeof sndChip === 'function') sndChip();
  // Updates the six parts of the screen, or redraws everything if one is missing.
  const zones = { [DOM.ladHead]:_ladHeadHTML, [DOM.ladStrip]:_ladStripHTML, [DOM.ladRead]:_ladReadoutHTML,
                  [DOM.ladCards]:_ladCardsHTML, [DOM.ladMsg]:_ladMsgHTML, [DOM.ladAct]:_ladActionsHTML };
  if (patchZones(zones, { noAnim: true })) updateChipDisplay();
}

// Starts the Ladder over. Only the dev menu uses this, since it's played once a day.
function resetLadderRun(reason){
  S.ladPhase = 'bet'; S.ladBet = 0; S.ladFree = false;
  S.ladIdx = 0; S.ladRung = 0; S.ladResult = null;
}

// ─── DRAWING THE LADDER ─────────────────────────────────────────────────────
// The screen has six parts with fixed heights, so nothing moves when the content changes. See
// .lad-* in styles.css.

GAMES.ladder.screen = screenLadder;
// No GAMES.ladder.rulesFor: Ladder has no per-game rule bundle. It reads
// getMod('ladder_free') directly (see ladderMode() above).
function screenLadder(){
  const mode = ladderMode();
  // Free-entry days lock the displayed stake to the house's entry.
  if (mode.free && S.ladPhase === 'bet') { S.ladBet = mode.stake; }
  return `${hdr('The Ladder')}
  <div class="panel" style="text-align:center">
    <div id="${DOM.ladHead}" class="lad-head">${_ladHeadHTML()}</div>
    <div id="${DOM.ladStrip}" class="lad-strip">${_ladStripHTML()}</div>
    <div id="${DOM.ladRead}" class="lad-read">${_ladReadoutHTML()}</div>
    <div id="${DOM.ladCards}" class="lad-cards">${_ladCardsHTML()}</div>
    <div id="${DOM.ladMsg}" class="lad-msg">${_ladMsgHTML()}</div>
    <div id="${DOM.ladAct}" class="lad-act">${_ladActionsHTML()}</div>
  </div>`;
}

// ─── WHAT EACH PHASE SHOWS ──────────────────────────────────────────────────
// One row per phase (bet, climb, done), with a function for each part of the screen.
const _LAD_PHASE = {
  bet: {
    head: () => `<span class="lad-hl">The Ladder</span>`,
    strip: () => _ladStripCells(null),
    readout: (mode) => {
      const box = _ladBox;
      return mode.free
        ? box(`Stack: <b>${fmt(S.chips)}</b>`, `Entry: <b class="lad-gold">FREE ${fmt(mode.stake)}</b>`)
        : box(`Stack: <b>${fmt(S.chips)}</b>`, mode.label); // mode.label = betGuard's "Max bet: <b>N</b>"
    },
    cards: () => _ladCardPair(_ladCards(), S.ladIdx, false),
    msg: () => `Higher or lower? Cash out any time. <b class="lad-bad">Ties lose.</b>`,
    actions: (mode) => {
      if (mode.free) {
        return `<div class="lad-chips-locked">${chipSel(mode.stake, mode.stake)}</div>
        <button id="${DOM.dealBtn}" class="btn-gold lad-btn-big" onclick="ladStakeCommit()">Free Entry · ${fmt(mode.stake)} →</button>`;
      }
      const valid = S.ladBet >= 25 && S.ladBet <= mode.maxStake;
      return `${chipSel(maxBet(), S.ladBet)}
      <button id="${DOM.dealBtn}" class="btn-gold lad-btn-big" onclick="ladStakeCommit()" ${valid?'':'disabled'}>Climb →</button>`;
    },
  },
  climb: {
    head: () => `<span class="lad-hl">The Ladder</span>`,
    strip: () => _ladStripCells(null),
    readout: () => {
      const next = ladPotAt(S.ladBet, S.ladRung + 1);
      return _ladBox(`Pot: <b>${fmt(ladPotAt(S.ladBet, S.ladRung))}</b>`, `Next rung: <b>${fmt(next)}</b>`);
    },
    cards: () => _ladCardPair(_ladCards(), S.ladIdx, false),
    msg: () => `Rung ${S.ladRung + 1} of ${LADDER_MULTS.length + 1} · <b class="lad-bad">Ties lose.</b>`,
    actions: () => {
      const pot = ladPotAt(S.ladBet, S.ladRung);
      return `<div class="lad-call-row">
        <button class="btn-gold lad-call" onclick="ladCall('hi')">▲ Higher</button>
        <button class="btn-gold lad-call" onclick="ladCall('lo')">▼ Lower</button>
      </div>
      <button class="btn-gold lad-btn-big" onclick="ladCashOut()" ${S.ladRung<1?'disabled':''}>Cash Out · ${fmt(pot)}</button>`;
    },
  },
  done: {
    head: () => ({ crash: `<span class="lad-hl lad-hl-bad">${icon('x-circle',{fill:true})} Crashed!</span>`,
                    cash:  `<span class="lad-hl lad-hl-good">${icon('coins',{fill:true})} Cashed out!</span>`,
                    top:   `<span class="lad-hl lad-hl-good">${icon('crown',{fill:true})} Top of the ladder!</span>` }[S.ladResult.result]),
    strip: () => _ladStripCells(S.ladResult.result === 'crash'),
    readout: () => {
      const r = S.ladResult, box = _ladBox;
      if (r.result === 'crash') {
        return r.free ? box(`Free entry`, `<b>+0 chips</b>`)
                      : box(`Bet lost`, `<b class="lad-bad">${sign(r.delta)} chips</b>`);
      }
      return box(`Pot: <b>${fmt(ladPotAt(S.ladBet, r.rung))}</b>`, `<b class="lad-good">${sign(r.delta)} chips</b>`);
    },
    cards: () => _ladCardPair(_ladCards(), S.ladIdx, S.ladResult.result === 'crash'),
    msg: () => {
      const r = S.ladResult;
      if (r.result === 'crash') {
        const cards = _ladCards(), a = cards[S.ladIdx - 1], b = cards[S.ladIdx];
        const why = a && b && a.r === b.r ? `${a.r} matched ${b.r}. Ties lose.` : `Wrong call.`;
        return `${why} Crashed on rung ${r.rung + 1}.`;
      }
      if (r.result === 'top') return `All ${LADDER_MULTS.length} rungs. ×${LADDER_MULTS[LADDER_MULTS.length-1]} your bet.`;
      return `You climbed ${r.rung} rung${r.rung===1?'':'s'} for ${LADDER_MULTS[r.rung-1]}x profit.`;
    },
    actions: (mode) => {
      // Advance target: mod-day bonus always goes to results; a slotted game follows NEXT_SCREEN.
      const nxt = NEXT_SCREEN['ladder'];
      const target = (!mode.free && nxt) ? nxt : 'results';
      const label = target === 'results' ? 'See Final Results →'
                  : target === 'roulette' ? 'Final Round: Roulette →'
                  : `Round 2: ${GAME_META[target].short} →`;
      return `<div class="lad-call-row">
        <button class="btn-gold lad-call" disabled>▲ Higher</button>
        <button class="btn-gold lad-call" disabled>▼ Lower</button>
      </div>
      ${nextBtn(`advanceTo('${target}')`, label)}`;
    },
  },
};

// Looks up today's phase row. Throws if S.ladPhase is ever a value the table
// doesn't cover, rather than silently rendering a blank zone.
function _ladPhaseRow(){
  const row = _LAD_PHASE[S.ladPhase];
  if (!row) throw new Error(`ladder: no renderer for phase "${S.ladPhase}"`);
  return row;
}

// Shared readout-box shape: two side-by-side fixed-size boxes so nothing shifts between
// phases. Content is wrapped in a span so it wraps cleanly (label over value) and the
// space after the colon isn't collapsed by the flex box.
function _ladBox(a, b){ return `<div class="lad-read-box"><span>${a}</span></div><div class="lad-read-box"><span>${b}</span></div>`; }

// Rung strip cells, shared by every phase: `crashed` is null pre-settle (nothing can be
// marked crashed yet), else the settled run's crash/not-crash flag.
function _ladStripCells(crashed){
  return LADDER_MULTS.map((m, i) => {
    const rung = i + 1;
    let cls = 'lad-rung';
    if (rung <= S.ladRung) cls += ' done';
    else if (crashed && rung === S.ladRung + 1) cls += ' crash';
    else if (S.ladPhase !== 'done' && rung === S.ladRung + 1) cls += ' next';
    const label = (crashed && rung === S.ladRung + 1) ? '✕' : `×${m}`;
    return `<span class="${cls}">${label}</span>`;
  }).join('');
}

// The two-card display, shared by every phase: pre-crash it's (current, face-down back);
// after a crash ladIdx sits on the killer card, so show the pair that ended the run.
function _ladCardPair(cards, idx, crashed){
  const cur = crashed ? cards[idx - 1] : cards[idx];
  const right = crashed ? cardHTML(cards[idx], 'md', '', 0, false) : cardHTML('back', 'md');
  return cardHTML(cur, 'md', '', 0, false) + right;
}

function _ladHeadHTML(){ return _ladPhaseRow().head(ladderMode()); }
function _ladStripHTML(){ return _ladPhaseRow().strip(ladderMode()); }
function _ladReadoutHTML(){ return _ladPhaseRow().readout(ladderMode()); }
function _ladCardsHTML(){ return _ladPhaseRow().cards(ladderMode()); }
function _ladMsgHTML(){ return _ladPhaseRow().msg(ladderMode()); }
function _ladActionsHTML(){ return _ladPhaseRow().actions(ladderMode()); }

