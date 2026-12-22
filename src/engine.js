// ─── SCORE CHECK (REPLAY) ───────────────────────────────────────────────────
// Plays a run again from its move log and works out what it should have scored. The server uses
// this to check submitted scores, with the same rules and card code as the game. PURE: it never
// touches S or the page.
//
// replayRun(seed, modifiers, transcript, opts) returns { chips, g1Net, g2Net, rNet, ladNet }
//   seed        the seed for the day's cards
//   modifiers   the day's modifier, or null. Any Player's Choice pick is already applied.
//   transcript  the move log (S.tx)
//   opts.deal       cards to use, for tests. Otherwise built from the seed.
//   opts.spinWords  the saved random numbers for each spin: 0 is the main spin, 1 the re-spin
//
// To match the game it must draw cards in the same order, round the same way and apply modifiers in
// the same order. One easy one to miss: the dealer still draws to 17 when the player has blackjack.
// See .claude/LEADERBOARD-INTEGRITY.md.

// An illegal or forged event aborts the whole Run and the server rejects it. `.replayReason` carries
// a short machine code (e.g. 'bj_overbet') for logging; the message is human-readable.
function _replayFail(reason){
  const e = new Error('replay rejected: ' + reason);
  e.replayReason = reason;
  throw e;
}

// Modifier accessor over a resolved preset object, mirroring getMod's "missing key returns null".
function _engMod(modifiers){
  return key => (modifiers && modifiers[key] !== undefined ? modifiers[key] : null);
}

// Payouts and win multipliers come from the game files, so the game and this check always pay the
// same.

// Keeps a running chip total for the check. Must round like credit() and debit() in core.js. The
// final score is added up from each game's result, the same way recalcChips() does it.
function _engAcct(){
  return {
    chips: START_CHIPS,
    credit(n){ this.chips += Math.round(n); },
    debit(n){ this.chips = Math.max(0, this.chips - Math.round(n)); },
  };
}

// ─── BLACKJACK ──────────────────────────────────────────────────────────────
// Soft Landing, same as _bjSafeHitSwap in bj.js: if the first hit would bust, swap it with the
// nearest later card that wouldn't.
function _replaySafeHitSwap(shoe, idx, hand, mod, segEnd){
  if(!mod('bj_safe_hit') || hand.length !== 2) return;
  if(hVal(hand.concat(shoe[idx])) <= 21) return;
  const end = segEnd == null ? shoe.length : segEnd;   // stay inside this hand's segment (hands are independent)
  const si = shoe.findIndex((c, k) => k > idx && k < end && hVal(hand.concat(c)) <= 21);
  if(si !== -1){ const t = shoe[idx]; shoe[idx] = shoe[si]; shoe[si] = t; }
}

// First Ace: if the next card isn't an ace, swap it with the nearest later one. Changes `shoe`. The
// game, this check and the Seed Checker all use it.
function bjFirstAceSwap(shoe, idx, mod, segEnd){
  if(!mod('bj_first_ace') || !shoe[idx] || shoe[idx].r === 'A') return;
  const end = segEnd == null ? shoe.length : segEnd;   // stay inside this hand's segment (hands are independent)
  const ai = shoe.findIndex((c, k) => k > idx && k < end && c.r === 'A');
  if(ai !== -1){ const t = shoe[idx]; shoe[idx] = shoe[ai]; shoe[ai] = t; }
}

// Replays one Blackjack hand starting at tx[i] (a 'deal' or 'skip'). Returns the cursor past it.
function _replayBJHand(tx, i, deal, mod, acct, addNet, st, seed){
  const dealEv = tx[i];
  if(dealEv.a === 'skip'){ addNet('bj', 0); st.hand++; return i + 1; }
  if(dealEv.a !== 'deal') _replayFail('bj_no_deal');
  const bet0 = dealEv.bet | 0;
  if(bet0 <= 0) _replayFail('bj_bad_bet');
  if(bet0 > maxFor('bj', acct.chips)) _replayFail('bj_overbet');
  acct.debit(bet0);

  // Where cards come from: the day's shoe, or a fresh deck on Double Vision days. Same as _bjDraw
  // in bj.js.
  const Rbj = bjRulesFor(mod); // shared BJ rule bundle (same builder the live game calls via bjRules())
  const twoHands = Rbj.twoHands;
  let shoe = deal.bjShoe;
  if(twoHands){
    shoe = shuffle(buildDeck(), mkRng(seed + (st.hand + 1) * 97));
  } else {
    // Start at this hand's own spot in the shoe. On old days (null) keep going from where the last
    // hand ended.
    const seg = bjSegStart(shoe.length, st.hand, seed);
    if(seg !== null) st.idx = seg;
    bjFirstAceSwap(shoe, st.idx, mod, bjSegStart(shoe.length, st.hand + 1, seed)); // Ace into the next slot, within-segment
  }
  const cur = { i: 0 };                                   // local cursor, used only under twoHands
  const draw = twoHands ? (() => shoe[cur.i++]) : (() => shoe[st.idx++]);

  let player, dealer, j;
  if(twoHands){
    // Deal two candidate hands + dealer from the fresh deck, then keep one per the recorded 'pick'.
    const A = [draw(), draw()], B = [draw(), draw()];
    dealer = [draw(), draw()];
    const nat = isBJ(A) ? 0 : isBJ(B) ? 1 : -1;
    const ev1 = tx[i + 1];
    const hasPick = !!(ev1 && ev1.g === 'bj' && ev1.a === 'pick');
    if(nat !== -1){
      // A candidate natural is auto-kept live (no pick logged); a stray pick is forged.
      if(hasPick) _replayFail('bj_pick_on_natural');
      player = nat === 0 ? A : B; j = i + 1;
    } else {
      if(!hasPick) _replayFail('bj_no_pick');
      if(ev1.s !== 0 && ev1.s !== 1) _replayFail('bj_bad_pick');
      player = ev1.s === 0 ? A : B; j = i + 2;            // consume the deal + the pick
    }
  } else {
    player = [draw(), draw()];
    dealer = [draw(), draw()];
    j = i + 1;
  }

  // Gather this hand's action events (consecutive bj events that aren't a new deal/skip). A 'pick'
  // here is illegal : it's only valid as the single consumed event above (mod on, no natural).
  const actions = [];
  while(j < tx.length && tx[j].g === 'bj' && tx[j].a !== 'deal' && tx[j].a !== 'skip'){
    if(tx[j].a === 'pick') _replayFail('bj_bad_pick');
    actions.push(tx[j]); j++;
  }

  const stand17 = Rbj.standAt;
  const bjMult = Rbj.payout;
  const pBJ = isBJ(player), dBJ0 = isBJ(dealer);

  // A blackjack ends the hand before the player can act. Ignore any moves logged after it, because
  // a tap can land just as the hand ends and real players have hit this. Those moves change
  // nothing, so ignoring them can't raise a score.
  if(dBJ0 || pBJ){
    // Dealer blackjack settles on the two up-cards (no draw). A player blackjack with a non-BJ
    // dealer still draws the dealer to 17+ (bjResolve does), consuming the shoe: pin that here.
    if(!dBJ0){ let dv = hVal(dealer); while(dv < stand17){ dealer.push(draw()); dv = hVal(dealer); } }
    const wm = winMultFor(mod, acct.chips) * suitBoostFor(mod, player);
    const res = resolveBJHand({ pv: hVal(player), pBJ, dv: hVal(dealer), dBJ: isBJ(dealer), bet: bet0, wm, bjMult, ddm: 1 });
    applyLedger(acct, bjAward(res.result, bet0, res.delta));
    addNet('bj', res.delta); st.hand++;
    return j;
  }

  if(actions.some(ev => ev.a === 'split')){
    return _replayBJSplit(tx, j, deal, mod, acct, addNet, st, { player, dealer, bet0, actions, stand17 }, shoe, draw, seed);
  }

  // A hand without a split. Once it's over, ignore any extra moves, since a tap can be logged just
  // as the hand ends. They draw no cards and can't raise a score. Split hands are stricter and
  // reject extra moves.
  let bet = bet0, doubled = false, ended = false;
  for(const ev of actions){
    if(ended) continue;
    if(ev.a === 'hit'){ _replaySafeHitSwap(shoe, st.idx, player, mod, bjSegStart(shoe.length, st.hand + 1, seed)); player.push(draw()); if(hVal(player) >= 21) ended = true; }
    else if(ev.a === 'double'){ if(acct.chips < bet) _replayFail('bj_double_nofund'); acct.debit(bet); bet *= 2; doubled = true; player.push(draw()); ended = true; }
    else if(ev.a === 'stand'){ ended = true; }
    else _replayFail('bj_bad_action');
  }
  let dv = hVal(dealer);
  while(dv < stand17){ dealer.push(draw()); dv = hVal(dealer); }
  const wm = winMultFor(mod, acct.chips) * suitBoostFor(mod, player);
  const ddm = (Rbj.doubleBonus && doubled) ? 2 : 1;
  const res = resolveBJHand({ pv: hVal(player), pBJ: false, dv, dBJ: isBJ(dealer), bet, wm, bjMult, ddm });
  applyLedger(acct, bjAward(res.result, bet, res.delta));
  addNet('bj', res.delta); st.hand++;
  return j;
}

// Plays out a split hand using the split rules from bj.js. The Seed Checker uses it too, with basic
// strategy making the choices.
//   pair        the two cards being split
//   dealer      the dealer's cards. More are added as they draw.
//   draw        takes the next card
//   acct        the chip total
//   beforeHit   runs before each hit (used for Soft Landing)
//   nextAction  returns 'hit', 'stand', 'double', 'split', or null when there are no more moves
//   fail        called if a move isn't allowed
// Returns { hands, bets, doubled, dealer }.
function bjSplitStep({ pair, dealer, bet0, mod, stand17, draw, acct, nextAction, beforeHit, fail }){
  const _fail = fail || _replayFail;
  const _beforeHit = beforeHit || (() => {});
  if(acct.chips < bet0) _fail('bj_split_nofund');
  acct.debit(bet0);
  let { hands, bets, doubled, done } = splitInit(pair, bet0, draw);
  let active = 0;

  // Move to the next hand that needs a decision, giving it a second card if it's waiting for one.
  // Hands at 21 or more are skipped.
  const settleToActionable = () => {
    while(true){
      if(hands[active].length === 1) hands[active].push(draw());
      if(splitIsActionable(hands[active])) return false;   // player must act
      const adv = splitAdvance(done, active);
      done = adv.done; active = adv.active;
      if(adv.allDone) return true;                          // all sub-hands done → resolve
    }
  };
  const advance = () => {
    const adv = splitAdvance(done, active);
    done = adv.done; active = adv.active;
    if(adv.allDone) return true;
    return settleToActionable();
  };

  let allDone = settleToActionable();
  while(!allDone){
    const hand = hands[active];
    const ctx = { ...splitCanAct(hands, bets, active, acct.chips, mod('bj_wild_split')), active };
    const a = nextAction(hand, ctx);
    if(a == null) break;                            // transcript exhausted · resolve the hands as they stand
    if(a === 'split'){
      if(hands.length >= 4) _fail('bj_resplit_max');
      const bet = bets[active];
      if(acct.chips < bet) _fail('bj_resplit_nofund');
      acct.debit(bet);
      ({ hands, bets, doubled, done } = splitResplit(hands, bets, doubled, done, active, draw));
      allDone = settleToActionable();
    } else if(a === 'hit'){
      _beforeHit(hands[active]);
      hands[active].push(draw());
      if(!splitIsActionable(hands[active])) allDone = advance();
    } else if(a === 'double'){
      if(acct.chips < bets[active]) _fail('bj_split_double_nofund');
      acct.debit(bets[active]); bets[active] *= 2; doubled[active] = true;
      hands[active].push(draw());
      allDone = advance();
    } else if(a === 'stand'){
      allDone = advance();
    } else _fail('bj_bad_action');
  }

  // Dealer draws once after all sub-hands (resolveBJSplitHand, called by the caller, has no BJ branch).
  let dv = hVal(dealer);
  while(dv < stand17){ dealer.push(draw()); dv = hVal(dealer); }
  return { hands, bets, doubled, dealer };
}

// Plays out a split hand from the move log and adds up the result. Moves that aren't allowed stop
// the check. `seed` is needed so that Soft Landing swaps stay inside this hand's part of the shoe.
function _replayBJSplit(tx, j, deal, mod, acct, addNet, st, init, shoe, draw, seed){
  const { player, dealer, bet0, actions, stand17 } = init;
  const Rbj = bjRulesFor(mod); // shared BJ rule bundle (same builder bjResolve's split path uses)
  if(!actions.length || actions[0].a !== 'split') _replayFail('bj_split_order');
  let k = 1;                                         // actions[0] is the initial split (already decided)
  const { hands, bets, doubled, dealer: dlr } = bjSplitStep({
    pair: player, dealer, bet0, mod, stand17, draw, acct,
    beforeHit: (hand) => _replaySafeHitSwap(shoe, st.idx, hand, mod, bjSegStart(shoe.length, st.hand + 1, seed)),
    nextAction: () => (k < actions.length ? actions[k++].a : null),
    fail: _replayFail,
  });
  if(k < actions.length) _replayFail('bj_act_after_end'); // extra actions after the hand ended → forged

  const dvFinal = hVal(dlr);
  const wm = winMultFor(mod, acct.chips);
  const spm = Rbj.wildSplit ? 2 : 1;
  let total = 0;
  for(let h = 0; h < hands.length; h++){
    const bet = bets[h];
    const ddm = (Rbj.doubleBonus && doubled[h]) ? 2 : 1;
    const res = resolveBJSplitHand({ pv: hVal(hands[h]), dv: dvFinal, bet, wm: wm * suitBoostFor(mod, hands[h]), ddm, spm });
    applyLedger(acct, bjAwardSplit(res.result, bet, res.delta));
    total += res.delta;
  }
  addNet('bj', total); st.hand++;
  return j;
}

// ─── ULTIMATE TEXAS HOLD'EM ─────────────────────────────────────────────────
// The cards for one Hold'em hand, including modifiers that change them. PURE. Must match uthDeal in
// uth.js. The caller may change `comm` (Time Travel does).
function uthHandCards(deal, mod, hand, seed){
  const R = uthRulesFor(mod); // shared UTH rule bundle (same builder live uthDeal calls via uthRules())
  if(R.pocketAces){
    const d = shuffle(buildDeck(), mkRng(seed + (hand + 1) * 97));
    const aces = [], rest = [];
    for(const c of d) (c.r === 'A' && aces.length < 2 ? aces : rest).push(c);
    return { hole: aces, dealer: [rest[0], rest[1]], comm: rest.slice(2, 7), priv: [] };
  }
  if(R.suitedConn){
    // Suited Up: shared deal twin of uthDeal · same per-hand seed feeds suitedConnectorDeal (core.js).
    const { hole, dealer, comm } = suitedConnectorDeal(mkRng(seed + (hand + 1) * 97));
    return { hole, dealer, comm, priv: [] };
  }
  const dk = deal.uthDeck, off = hand * 9;
  const hole = [dk[off], dk[off + 1]];
  let priv = [];
  if(R.threeHole) hole.push(dk[27 + hand]); // Triple Threat's 3rd hole card from the tail
  if(R.sixthCard) priv = [dk[27 + hand]];   // Sixth Sense's private community card (player pool only)
  return {
    hole,
    dealer: [dk[off + 2], dk[off + 3]],
    comm: [dk[off + 4], dk[off + 5], dk[off + 6], dk[off + 7], dk[off + 8]],
    priv,
  };
}

function _replayUTHHand(tx, i, deal, mod, acct, addNet, st, seed){
  const dealEv = tx[i];
  if(dealEv.a === 'skip'){ addNet('uth', 0); st.hand++; return i + 1; }
  if(dealEv.a !== 'deal') _replayFail('uth_no_deal');
  const ante = dealEv.ante | 0;
  if(ante <= 0) _replayFail('uth_bad_ante');
  // Enforce the same cap the live bet UI applies: maxFor('uth') = floor(chips*2/3), not merely "fits
  // the stack". Without this, a forged ante between that cap and the full stack would replay as legal.
  if(ante > maxFor('uth', acct.chips)) _replayFail('uth_overbet');
  acct.debit(ante);

  // Deal hole / dealer / community via the shared deal twin (also used by seedcheck.js). `comm` is
  // mutated in place by Time Travel below, so keep these as mutable bindings.
  let { hole, dealer, comm, priv } = uthHandCards(deal, mod, st.hand, seed);
  const antePortion = Math.ceil(ante / 2), blindPortion = Math.floor(ante / 2);

  let play = 0, raised = false;
  // Which stage the hand is at, counted from the checks so far. The log's own `st` value isn't
  // trusted because it could be faked, and older logs don't have it.
  let street = 'preflop';
  let j = i + 1;
  while(j < tx.length && tx[j].g === 'uth' && tx[j].a !== 'deal' && tx[j].a !== 'skip'){
    const ev = tx[j];
    if(ev.a === 'fold'){
      // Fold forfeits ante + blind (stake stays debited); play is never committed before a fold.
      addNet('uth', -(antePortion + blindPortion)); st.hand++;
      return j + 1;
    } else if(ev.a === 'timetravel'){
      // Re-deal the recorded street's community cards from the deck tail (uthRedealPtr). The street
      // comes from ev.st, so this is robust regardless of whether the player had already raised.
      if(st.ttUsed) _replayFail('uth_tt_twice');
      if(ev.st !== 'flop' && ev.st !== 'turn') _replayFail('uth_tt_phase');
      st.ttUsed = true;
      let ptr = st.redealPtr;
      if(ev.st === 'flop'){ comm[0] = deal.uthDeck[ptr++]; comm[1] = deal.uthDeck[ptr++]; comm[2] = deal.uthDeck[ptr++]; }
      else { comm[3] = deal.uthDeck[ptr++]; comm[4] = deal.uthDeck[ptr++]; }
      st.redealPtr = ptr;
    } else if(ev.a === 'raise'){
      if(raised) _replayFail('uth_double_raise');
      const mult = ev.mult | 0;
      // Only allow raises the game would have offered at this stage. Otherwise a faked log could
      // use a cheaper raise than the real game allows.
      if(!uthRaiseMultsFor(street).includes(mult)) _replayFail('uth_bad_mult');
      const bet = antePortion * mult;
      if(acct.chips < bet) _replayFail('uth_raise_nofund');
      acct.debit(bet); play = bet; raised = true;
      // A raise commits to showdown; the street advances are auto (uthNextStreet, unlogged).
    } else if(ev.a === 'check'){
      // No chip or deck effect, the community reveal is the only consequence. It does advance the
      // street cursor: live play only logs 'check' where checking was legal, so preflop to flop to turn.
      street = street === 'preflop' ? 'flop' : 'turn';
    } else _replayFail('uth_bad_action');
    j++;
  }

  // Showdown: best 5 of the 7 (8 under Triple Threat / Sixth Sense) for the player, 7 for the dealer.
  const pb = bestOf7([...hole, ...comm, ...priv]);
  const db = bestOf7([...dealer, ...comm]);
  const wm = winMultFor(mod, acct.chips) * suitBoostFor(mod, hole);
  const Ruth = uthRulesFor(mod); // shared UTH rule bundle (same builder live uthResolve uses)
  const res = resolveUTH(pb, db, antePortion, blindPortion, play, {
    wm, doublePlay: Ruth.doublePlay, hardQualify: Ruth.hardQualify,
    blindExtended: Ruth.blindExtended, blindBoost: Ruth.blindBoost,
  });
  applyLedger(acct, uthAward(res, antePortion, blindPortion, play));
  addNet('uth', res.delta); st.hand++;
  return j;
}

// ─── 5 CARD POKER ───────────────────────────────────────────────────────────
// Not live, so its moves are skipped and count for 0.
function _replayPokerHand(tx, i, addNet, st){
  let j = i + 1;
  while(j < tx.length && tx[j].g === 'pk' && tx[j].a !== 'deal' && tx[j].a !== 'skip') j++;
  addNet('pk', 0); st.hand++;
  return j;
}

// ─── ROULETTE ───────────────────────────────────────────────────────────────────
// Replays the single roulette round (consumes all leading 'r' events). Returns the cursor past them.
function _replayRoulette(tx, i, deal, mod, acct, addNet, spinWords){
  let j = i;
  const spins = [];
  let skipped = false;
  while(j < tx.length && tx[j].g === 'r'){
    const ev = tx[j];
    if(ev.a === 'skip') skipped = true;
    else if(ev.a === 'spin') spins.push(ev);
    // 'keep' just commits to the main spin · the last spin in the list is already idx 0.
    j++;
  }
  if(skipped){ addNet('r', 0); return j; }
  if(spins.length > 2) _replayFail('r_too_many_spins');
  const spinEv = spins[spins.length - 1]; // the re-spin (if any) is the one that counts
  if(!spinEv){ addNet('r', 0); return j; }

  const idx = spinEv.respin === true ? 1 : 0;
  const words = spinWords[idx];
  if(!Array.isArray(words) || words.length < 4) _replayFail('r_no_words');

  const bets = (spinEv.bets || []).map(([pick, bet]) => ({ pick, bet }));
  const stake = bets.reduce((s, b) => s + b.bet, 0);
  if(stake > maxFor('roulette', acct.chips)) _replayFail('r_overbet');
  acct.debit(stake);

  const sp = spinFromRandom(words, spinModsFor(mod, bets, deal.rSpinOverride));
  const em = evalBetModsFor(mod, sp.n2, winMultFor(mod, acct.chips)); // one builder call, not a spread + append
  const { delta } = resolveRoulette(bets, sp.n, em);
  applyLedger(acct, rouletteAward(stake, delta));
  addNet('r', delta);
  return j;
}

// ─── THE LADDER ─────────────────────────────────────────────────────────────
// Replays the Ladder run. Its bet isn't taken at the start, so only the final win or loss changes
// the total.
function _replayLadder(tx, i, deal, mod, acct, addNet){
  let j = i;
  const stakeEv = tx[j];
  if(!stakeEv || stakeEv.a !== 'stake') _replayFail('lad_no_stake');
  const free = mod('ladder_free');
  let bet, ladFree = false;
  if(free){ bet = free; ladFree = true; }
  else { bet = stakeEv.v | 0; if(bet < 25 || bet > maxFor('ladder', acct.chips)) _replayFail('lad_bad_stake'); }
  j++;

  let ladIdx = 0, ladRung = 0, outcome = null;
  while(j < tx.length && tx[j].g === 'lad'){
    const ev = tx[j];
    if(ev.a === 'hi' || ev.a === 'lo'){
      const cur = deal.ladderCards[ladIdx], next = deal.ladderCards[ladIdx + 1];
      if(ladCallCorrect(cur, next, ev.a)){
        ladRung++; ladIdx++;
        if(ladRung >= LADDER_MULTS.length){ outcome = 'top'; j++; break; }
      } else { ladIdx++; outcome = 'crash'; j++; break; }
    } else if(ev.a === 'cash'){
      if(ladRung < 1) _replayFail('lad_cash_norung');
      outcome = 'cash'; j++; break;
    } else _replayFail('lad_bad_action');
    j++;
  }
  if(!outcome){ return j; } // abandoned run (never reached in a submitted Run) · nothing to settle
  const { delta } = resolveLadder(outcome, bet, ladRung, ladFree);
  applyLedger(acct, ladderAward(delta));
  addNet('lad', delta);
  return j;
}

// ─── PUTTING IT TOGETHER ────────────────────────────────────────────────────
// Connects each game to the function that replays it. The log uses short names ('pk', 'r', 'lad'),
// and _byTxKey turns them back into game names.
// replayDeps lists what each function needs, in the order it takes them. A misspelled name throws
// as soon as the file loads.
GAMES.bj.replayDeps       = ['tx', 'deal', 'mod', 'acct', 'addNet', 'bjSt', 'seed'];
GAMES.uth.replayDeps      = ['tx', 'deal', 'mod', 'acct', 'addNet', 'uthSt', 'seed'];
GAMES.poker.replayDeps    = ['tx', 'addNet', 'pkSt'];
GAMES.roulette.replayDeps = ['tx', 'deal', 'mod', 'acct', 'addNet', 'spinWords'];
GAMES.ladder.replayDeps   = ['tx', 'deal', 'mod', 'acct', 'addNet'];

const _REPLAY_HANDLER = {
  bj: _replayBJHand, uth: _replayUTHHand, poker: _replayPokerHand,
  roulette: _replayRoulette, ladder: _replayLadder,
};

// Builds the function that calls a game's replay with the values it asked for. `i`, the position in
// the log, always goes second. Throws if a name isn't in ctxShape.
function _pickFields(handler, deps, ctxShape){
  for(const k of deps) if(!(k in ctxShape)) throw new Error('replay dep unknown: ' + k);
  return (i, ctx) => {
    const args = deps.map(k => ctx[k]);
    args.splice(1, 0, i); // tx is deps[0]; i (cursor) always follows it
    return handler(...args);
  };
}

// The per-Run context shape (keys only, values irrelevant) `_pickFields` validates `replayDeps`
// against at wiring time: same keys `replayRun` populates on the real `_ctx` below.
const _CTX_SHAPE = { tx: 1, deal: 1, mod: 1, acct: 1, addNet: 1, seed: 1, spinWords: 1, bjSt: 1, uthSt: 1, pkSt: 1 };

for(const _gk in GAMES){
  const _entry = GAMES[_gk];
  if(_entry.replayDeps) _entry.replay = _pickFields(_REPLAY_HANDLER[_gk], _entry.replayDeps, _CTX_SHAPE);
}
const _byTxKey = {};
for(const _gk in GAMES){ if(GAMES[_gk].txKey) _byTxKey[GAMES[_gk].txKey] = _gk; }

function replayRun(seed, modifiers, transcript, opts = {}){
  const mod = _engMod(modifiers);
  const deal = opts.deal || buildDeal(seed);
  const spinWords = opts.spinWords || {};
  const tx = Array.isArray(transcript) ? transcript : [];

  const acct = _engAcct();
  const net = { bj: 0, uth: 0, pk: 0, r: 0, lad: 0 };
  const addNet = (slot, delta) => { net[slot] += delta; };
  let borrowed = false, borrowAmount = 0, picked = false, debtApplied = 0, netPaid = 0;

  const bjSt = { idx: 0, hand: 0 };
  const uthSt = { hand: 0, redealPtr: 27, ttUsed: false };
  const pkSt = { hand: 0 };

  // Per-Run context handed to each registry replay handler (each picks the args it needs).
  const _ctx = { tx, deal, mod, acct, addNet, seed, spinWords, bjSt, uthSt, pkSt };

  let i = 0;
  while(i < tx.length){
    const e = tx[i] || {};
    const g = e.g;
    if(g === 'sys'){
      if(e.a === 'borrow'){
        if(borrowed) _replayFail('double_borrow');
        borrowed = true; borrowAmount = e.amt | 0;
        acct.chips = borrowAmount; // borrowChips() does S.chips = amt (the busted stack was ~0)
      } else if(e.a === 'debt'){
        // Yesterday's loan, taken off at the start of the day. It has to come off here too, or the
        // player would get those chips back.
        if(debtApplied) _replayFail('double_debt');
        debtApplied = e.amt | 0;
        acct.chips = Math.max(0, acct.chips - debtApplied);
      } else if(e.a === 'pick'){
        if(picked) _replayFail('double_pick');
        picked = true; // `modifiers` is already pick-resolved by the caller; nothing to apply
      }
      i++; continue;
    }
    const entry = GAMES[_byTxKey[g]];
    if(entry && entry.replay) i = entry.replay(i, _ctx);
    else i++; // unknown event · skip
    // Safety Net: after a card hand, same as catchBust() in the game. Never after roulette.
    if(g === 'bj' || g === 'uth'){
      const pay = safetyNetPay(mod, acct.chips, netPaid > 0);
      if(pay){ acct.credit(pay); netPaid = pay; }
    }
  }

  // The final score, added up the same way as recalcChips(): 1000, minus yesterday's loan, plus
  // today's, plus the Safety Net payout and every result.
  const chips = START_CHIPS - debtApplied + (borrowed ? (borrowAmount || BORROW_AMOUNT) : 0) + netPaid
    + net.bj + net.uth + net.pk + net.r + net.lad;
  const slotNet = k => net[GAMES[k]?.txKey] ?? 0;
  return { chips, g1Net: slotNet(GAME1), g2Net: slotNet(GAME2), rNet: net.r, ladNet: net.lad };
}

// ─── CHECK ONE ROUND ────────────────────────────────────────────────────────
// Works out one finished round again from its own record, to catch edited results. Covers normal
// blackjack hands, Hold'em and roulette. Split hands and the Ladder don't save enough detail, so
// only replayRun can check those. mods.wm overrides the win multiplier.
function auditOutcome(record, deal, mods = {}){
  const mod = _engMod(mods);
  const wm = (mods.wm != null) ? mods.wm : winMultFor(mod, Infinity);
  if(record.slot === 'bj'){
    if(record.result === 'split') return record.delta; // per-sub-hand bets not recorded · see note above
    const player = record.player || [], dealer = record.dealer || [];
    const Rbj = bjRulesFor(mod);
    const res = resolveBJHand({
      pv: hVal(player), pBJ: isBJ(player), dv: hVal(dealer), dBJ: isBJ(dealer),
      bet: record.bet | 0, wm: wm * suitBoostFor(mod, player), bjMult: Rbj.payout, ddm: 1,
    });
    return res.delta;
  }
  if(record.slot === 'uth'){
    if(record.result === 'fold') return -((record.ante | 0) + (record.blind | 0));
    if(!record.playerBest || !record.dealerBest) return record.delta;
    const Ruth = uthRulesFor(mod);
    const res = resolveUTH(record.playerBest, record.dealerBest, record.ante | 0, record.blind | 0, record.play | 0, {
      wm: wm * suitBoostFor(mod, record.hole || []), doublePlay: Ruth.doublePlay, hardQualify: Ruth.hardQualify,
      blindExtended: Ruth.blindExtended, blindBoost: Ruth.blindBoost,
    });
    return res.delta;
  }
  if(record.slot === 'r'){
    if(record.skipped) return 0;
    const bets = record.bets || [];
    let delta = bets.reduce((s, b) => s + (Number.isFinite(b.delta) ? b.delta : 0), 0);
    if(wm > 1 && delta > 0) delta *= wm;
    return delta;
  }
  return record.delta; // pk / lad · no independent re-derivation; trust the recorded delta
}

// ─── THE DAY'S MODIFIER ─────────────────────────────────────────────────────
// Finds a past day's modifier the same way the game does, from the date and the player's saved
// pick. Returns null if there is none. See MODIFIER RESOLUTION in core.js.
function replayDayMods(calSeed, pcPick){
  const y = Math.floor(calSeed / 10000), m = Math.floor((calSeed % 10000) / 100) - 1, d = calSeed % 100;
  const dayNum = Math.floor((Date.UTC(y, m, d) - START_DATE_UTC) / 86400000) + 1;
  return applyPlayersChoice(resolveDayMod(calSeed, dayNum, null), pcPick);
}

// The seed for a day's cards. Some days use a different one, set in DAILY_SEED_OVERRIDES. Same as
// getRngSeed() in the game.
function replayRngSeed(calSeed){
  return DAILY_SEED_OVERRIDES[calSeed] || calSeed;
}

// The last date the server has settings for. Settings are copied to the server when it's deployed,
// so days added after that would be checked against the wrong cards or modifier. submit-score only
// trusts the check up to this date. After changing the daily settings, redeploy submit-score. See
// .claude/NEW-MODIFIER.md.
function replayConfigHorizon(){
  let h = 0;
  for(const k in DAILY_MODIFIERS){ const s = +k; if(s > h) h = s; }
  for(const k in DAILY_SEED_OVERRIDES){ const s = +k; if(s > h) h = s; }
  return h;
}

// ─── SERVER EXPORT ──────────────────────────────────────────────────────────
// In the browser these are ordinary globals. On the server they are exported from here.
if(typeof module !== 'undefined' && module.exports){
  module.exports = { replayRun, auditOutcome, replayDayMods, replayRngSeed, replayConfigHorizon };
}
