// Ultimate Texas Hold'em: dealing, raising, checking, folding, payouts and drawing the screen.
// UTH_STREET_GRAPH below lists what the player can do at each stage. See .claude/ARCHITECTURE.md.

// ─── CONTENTS (grep the banner/function name; line numbers drift) ──────────
//   UTH STATE: resetUTHHand · per-hand deck slices
//   ULTIMATE TEXAS HOLD'EM LOGIC: deal · raise/check/fold · blind + ante
//     pay tables · dealer qualify · showdown settlement
//   SCREEN RENDERING: screenUTH · uthPayTableHTML
//   (The poker hand evaluator, rankPoker/cardNum/handScore/bestOf7, lives in its own file,
//    poker-eval.js, loaded just before this one; both this file and poker.js share it.)
// ───────────────────────────────────────────────────────────────────────────

// What the Blind bet pays for a hand (9 is a royal flush, 0 is a high card). Modifiers can make it
// pay for three of a kind and two pair, or multiply every payout.
function uthBlindDelta(cat,blind,mods={extended:getMod('uth_blind_extended'),boost:getMod('uth_blind_boost')||1}){
  const extended=mods.extended;
  const boost=mods.boost||1;
  let base=0;
  if(cat===9)base=blind*500;       // Royal Flush
  else if(cat===8)base=blind*50;   // Straight Flush
  else if(cat===7)base=blind*10;   // Four of a Kind
  else if(cat===6)base=blind*3;    // Full House
  else if(cat===5)base=blind*1.5;  // Flush
  else if(cat===4)base=blind;      // Straight
  else if(extended&&cat===3)base=blind;          // Three of a Kind (extended only)
  else if(extended&&cat===2)base=blind*0.5;      // Two Pair (extended only)
  return Math.ceil(base*boost);
}

// Blind pay-table rows: [name, hand category (null = the "below" push row), fallback ratio].
// Used by both the bet-screen render and the live chip-total patch, so the two stay in sync.
function _uthPayRows(){
  const ext=getMod('uth_blind_extended');
  // cat=9 Royal, 8 SF, 7 Quads, 6 Full, 5 Flush, 4 Straight; ext also 3 ToK, 2 TwoPair
  const rows=[['Royal Flush',9,'500x'],['Straight Flush',8,'50x'],['Four of a Kind',7,'10x'],['Full House',6,'3x'],['Flush',5,'3:2'],['Straight',4,'1x']];
  if(ext){rows.push(['Three of a Kind',3,'1:1']);rows.push(['Two Pair',2,'1:2']);}
  rows.push(['Anything lower',null,'Bet back']);
  return rows;
}
// Pay-table body: once a blind is staked, show the actual chip payout per hand; otherwise the ratio.
function uthPayTableHTML(blind){
  return _uthPayRows().map(([n,cat,ratio])=>{
    const display=(blind>0&&cat!==null)?'+'+cfmtK(uthBlindDelta(cat,blind)):ratio;
    return `<span class="pname">${n}</span><span class="ppay">${display}</span>`;
  }).join('');
}
function uthPayTableHead(blind){ return blind>0?`If you win, your ${cfmtK(blind)} Blind pays:`:'If you win, your Blind pays:'; }

// ─── UTH STATE ───────────────────────────────────────────────────────────
const UTH_CARD_START_MS    = 300;  // delay before first community card animates in
const UTH_CARD_INTERVAL_MS = 400;  // stagger between each community card
// Total reveal duration: UTH_CARD_START_MS + (5 cards × UTH_CARD_INTERVAL_MS) = 2300ms
const UTH_REVEAL_TOTAL_MS  = UTH_CARD_START_MS + 5 * UTH_CARD_INTERVAL_MS;


// Clears per-hand UTH state. `reason` is 'hand-advance' or 'borrow-prep' (see reset(reason) in
// core.js); both clear the same fields here, so the value isn't branched on.
function resetUTHHand(reason){
  S.uthAnte=0; S.uthPhase='bet'; S.uthRaise=0; S.uthRaiseMult=0;
  S.uthRaised=false; S.uthFolded=false;
  S.uthHole=[]; S.uthDealer=[]; S.uthComm=[];
  S.uthPrivate=null;
  S.uthRevealComm=0; S.uthPrevRevealComm=0;
}
GAMES.uth.reset = resetUTHHand; GAMES.uth.screen = screenUTH; GAMES.uth.nextHand = () => _nextHand(resetUTHHand); GAMES.uth.rulesFor = uthRulesFor; // connect to the shared code (see GAMES in core.js)
// Updates the bet summary and pay table when the bet changes.
GAMES.uth.patchBet = function(bet){
  const us=document.getElementById(DOM.uthSummary);
  if(!us) return;
  // Matches the render's split: ante rounds up, blind rounds down (see _uthAntePortion/_uthBlindPortion).
  const ante=Math.ceil(bet/2), blind=Math.floor(bet/2);
  us.innerHTML = `Ante <b>${cfmtK(ante)}</b> + Blind <b>${cfmtK(blind)}</b> = <b style="color:var(--ink)">${cfmtK(bet)}</b><i class="btn-detail" style="font-style:normal"> chips total</i>`;
  const pt=document.getElementById(DOM.uthPtable);
  if(pt) pt.innerHTML = uthPayTableHTML(blind);
  const pth=document.getElementById(DOM.uthPtHead);
  if(pth) pth.innerHTML = uthPayTableHead(blind);
};
// Runs when the page is refreshed during a hand. If the cards were being revealed, finish and show
// the result. Otherwise the normal redraw is enough.
GAMES.uth.resume = function(){
  if(S.uthPhase!=='reveal') return;
  runReveal({steps:[],finishAt:300,signal:()=>S.uthPhase==='reveal',onFinish:()=>{
    _noAnim = true; S.uthPhase = 'result'; render(); updateChipDisplay();
    const last = S.uthHistory[S.uthHistory.length - 1];
    if (last && last.delta > 0) setTimeout(sndBigWin, UTH_CARD_INTERVAL_MS);
  }});
};

// Skip the current UTH hand (all_in_or_skip modifier). Records delta 0 and advances.
function uthSkip(){ tx('uth','skip'); _skipHand('uth',{ante:0,blind:0,play:0,playMult:0,result:'skip',delta:0}); }

// ─── ULTIMATE TEXAS HOLD'EM LOGIC ────────────────────────────────────────

// Today's Hold'em rules. `mod` looks up a modifier value. The game and the server's score check
// both use this.
function uthRulesFor(mod){
  return {
    doublePlay:    !!mod('uth_double_play'),
    hardQualify:   !!mod('uth_hard_qualify'),
    blindExtended: mod('uth_blind_extended'),
    blindBoost:    mod('uth_blind_boost') || 1,
    pocketAces:    !!mod('uth_pocket_aces'),   // Pocket Aces: forced AA from a fresh per-hand deck
    suitedConn:    !!mod('uth_suited_conn'),   // Suited Up: forced suited connector hole
    threeHole:     !!mod('uth_three_hole'),    // Triple Threat: a 3rd hole card from the deck tail
    sixthCard:     !!mod('uth_sixth_card'),    // Sixth Sense: a private 6th community card
  };
}
function uthRules(){ return uthRulesFor(getMod); } // live snapshot: the only getMod read for UTH rules

function uthDeal(){
  if(!S.uthAnte||S.uthPhase!=='bet')return;
  S.uthPhase='dealing'; // lock immediately so bet controls can't mutate S.uthAnte during sndShuffle
  debit(S.uthAnte,'uth-deal');
  tx('uth','deal',{ante:S.uthAnte});
  const R=uthRules(); // the day's UTH rule bundle (same shape the engine builds from _engMod)
  if(R.pocketAces){
    // +1 so hand 0 doesn't reuse the exact daily seed; *97 (prime) spaces hand seeds apart to avoid collisions.
    const hr=mkRng(getRngSeed()+(S.uthHand+1)*97);
    const d=shuffle(buildDeck(),hr);
    const aces=[],rest=[];
    for(const c of d)(c.r==='A'&&aces.length<2?aces:rest).push(c);
    S.uthHole=aces;
    S.uthDealer=[rest[0],rest[1]];
    S.uthComm=rest.slice(2,7);
  }else if(R.suitedConn){
    // Suited Up: same fresh-per-hand-deck seeding as Pocket Aces, but the hole is a forced suited
    // connector that varies per hand. suitedConnectorDeal (core.js) is shared with the engine replay.
    const sc=suitedConnectorDeal(mkRng(getRngSeed()+(S.uthHand+1)*97));
    S.uthHole=sc.hole;S.uthDealer=sc.dealer;S.uthComm=sc.comm;
  }else{
    const dk=DEAL.uthDeck,off=S.uthHand*9;
    S.uthHole=[dk[off],dk[off+1]];
    // Triple Threat's third card comes from the unused end of the deck. Time Travel takes cards
    // from there too, but the two are never on the same day.
    if(R.threeHole)S.uthHole.push(dk[27+S.uthHand]);
    // Sixth Sense's private 6th community card comes from the same unused tail (27+) Triple Threat /
    // Time Travel draw from. The mods never share a day, so the tail card can't collide.
    if(R.sixthCard)S.uthPrivate=dk[27+S.uthHand];
    S.uthDealer=[dk[off+2],dk[off+3]];
    S.uthComm=[dk[off+4],dk[off+5],dk[off+6],dk[off+7],dk[off+8]];
  }
  S.uthRaised=false;S.uthFolded=false;S.uthRaise=0;S.uthRaiseMult=0;
  S.uthRevealComm=0;S.uthPrevRevealComm=0;
  const db=document.getElementById(DOM.dealBtn);if(db)db.disabled=true;
  sndShuffle(()=>{
    S.uthPhase='preflop';
    render(); updateChipDisplay();
    sndCard(100);sndCard(500);
    if(S.uthHole.length>2)sndCard(900);
  });
}
// Reveal the first 3 community cards (flop). Sounds staggered to match card-flip animation.
function _uthDealFlop(){
  S.uthPrevRevealComm=0;S.uthRevealComm=3;S.uthPhase='flop';
  updateUthCommunityCards();
}

// Whether community card i should be face-up. Cards reveal left-to-right by uthRevealComm;
// River Monster additionally shows the river (index 4) from the start, before any street.
function _uthCommShown(i){ return i < S.uthRevealComm || (getMod('uth_river_monster')===true && i===4); }
// Sixth Sense: the private 6th community card is dealt up front but stays face-down through preflop/flop,
// flipping with the turn + river (revealComm 5). It's face-up for the final turn bet.
function _uthPrivateShown(){ return S.uthRevealComm>=5; }
// The player's showdown pool: 2 hole + 5 community, plus the Sixth Sense private card when active.
// Dealer's pool is unchanged (the private card is the player's alone), so this only wraps the player side.
function _uthPlayerPool(){ return [...S.uthHole, ...S.uthComm, ...(S.uthPrivate?[S.uthPrivate]:[])]; }
// Sixth Sense: the player's private card sits at the end of the community row with a gold glow and
// a YOU tag. It stays face down until the turn.
const _UTH_PRIV_GLOW='box-shadow:0 0 0 3px var(--gold-hi)';
function _uthPrivCardHTML(anim){
  return _uthPrivateShown()?cardHTML(S.uthPrivate,'sm',_UTH_PRIV_GLOW,anim?0.05:0,!!anim):cardHTML('back','sm',_UTH_PRIV_GLOW,0,false);
}
function _uthPrivSlot(){ return `<div id="${DOM.uthPrivSlot}" class="uth-priv-slot">${_uthPrivCardHTML(false)}<span class="uth-priv-tag">YOU</span></div>`; }
// Reveal community cards 4 and 5 (turn + river combined).
function _uthDealTurn(){
  S.uthPrevRevealComm=3;S.uthRevealComm=5;S.uthPhase='turn';
  updateUthCommunityCards();
}

// The Time Travel button. Can be used once a day, during the flop or turn. Looks like the peek
// button but glows blue.
function timeTravelBtnHTML(){
  if(!getMod('uth_time_travel')||S.timeTravelUsed) return '';
  if(S.uthPhase!=='flop'&&S.uthPhase!=='turn') return '';
  return `<div id="${DOM.ttBtnWrap}"><button class="btn-timetravel-glow" onclick="doTimeTravel()" style="background:var(--btn-face);border:1px solid var(--btn-line);color:var(--ink);padding:8px 16px;border-radius:3px;font-size:1.25rem;font-weight:700;cursor:pointer;touch-action:manipulation;line-height:1.15;white-space:nowrap">⏳ Re-deal<span style="display:block;font-size:1rem;font-weight:400">1 left today</span></button></div>`;
}

// Re-deal the just-revealed street once per day. Replacement cards come from the unused tail of
// DEAL.uthDeck (indices 27+), which no hand touches, so they can never duplicate a card in play.
function doTimeTravel(){
  if(!getMod('uth_time_travel')||S.timeTravelUsed) return;
  if(S.uthPhase!=='flop'&&S.uthPhase!=='turn') return;
  tx('uth','timetravel',{st:S.uthPhase}); // re-deals cards, so replay needs it
  mutate(s=>{
    s.timeTravelUsed=true;
    let ptr=s.uthRedealPtr;
    if(s.uthPhase==='flop'){
      for(let i=0;i<3;i++) s.uthComm[i]=DEAL.uthDeck[ptr++];
      s.uthPrevRevealComm=0;s.uthRevealComm=3;
    }else{ // turn: re-deal the turn + river cards (indices 3 and 4)
      s.uthComm[3]=DEAL.uthDeck[ptr++];s.uthComm[4]=DEAL.uthDeck[ptr++];
      s.uthPrevRevealComm=3;s.uthRevealComm=5;
    }
    s.uthRedealPtr=ptr;
  });
  const btn=document.getElementById(DOM.ttBtnWrap);if(btn)btn.style.display='none';
  updateUthCommunityCards();
}
// Split uthAnte into whole-chip portions. Ante gets the extra chip on odd totals
// so a 25-chip ante becomes ante 13 + blind 12 (sum still 25), and no half-chips
// ever surface in displays, multipliers, or settlement math.
function _uthAntePortion(){  return Math.ceil(S.uthAnte/2); }
function _uthBlindPortion(){ return Math.floor(S.uthAnte/2); }

// The bets on one line, e.g. "Ante 125 · Blind 125 · Raise 250". Big numbers are shortened to fit.
function uthBetSummary(){
  const part=(lbl,v)=>`${lbl} <b>${cfmtK(v)}</b>`;
  let s=`${part('Ante',_uthAntePortion())} · ${part('Blind',_uthBlindPortion())}`;
  if(S.uthRaise>0) s+=` · ${part('Raise',S.uthRaise)}`;
  return s;
}

// ─── WHAT YOU CAN DO AT EACH STAGE ──────────────────────────────────────────
// A hand goes preflop, flop, turn, then the cards are revealed. For each stage:
//   raiseMult  the raises on offer. Only one raise is allowed per hand.
//   checkable  whether the player can check
//   showsFold  whether the Fold button is shown (turn only)
//   advance()  what happens next: deal more cards, or finish the hand
// The buttons, the click handlers and the server's score check all read this table.
const UTH_STREET_GRAPH = {
  preflop: { raiseMult:[4,3], checkable:true,  showsFold:false, advance:_uthDealFlop },
  flop:    { raiseMult:[2],   checkable:true,  showsFold:false, advance:_uthDealTurn },
  turn:    { raiseMult:[1],   checkable:false, showsFold:true,  advance:uthResolve  },
};
// The raises allowed at a stage. The server uses this to reject raises the game would never offer.
// Returns an empty list for an unknown stage.
function uthRaiseMultsFor(street){
  const node = UTH_STREET_GRAPH[street];
  return node ? node.raiseMult : [];
}
// Safety check for uthFold: folding only makes sense while a hand is being played. The Fold button
// itself is controlled by showsFold.
function _uthFoldable(phase){ return phase in UTH_STREET_GRAPH; }

function uthPlaceRaise(mult){
  const node=UTH_STREET_GRAPH[S.uthPhase];
  if(!node||!node.raiseMult.includes(mult))return; // illegal mult/phase for this street: do nothing
  const bet=_uthAntePortion()*mult;
  if(S.chips<bet)return;
  tx('uth','raise',{mult,st:S.uthPhase});
  debit(bet,'uth-raise');S.uthRaise=bet;S.uthRaiseMult=mult;S.uthRaised=true;
  sndChip();
  const advanced=node.advance();
  if(S.uthPhase!=='reveal') updateChipDisplay(); // uthResolve (turn's advance) already renders past 'reveal'; the deal-fns don't
  return advanced;
}
function uthCheck(){
  const node=UTH_STREET_GRAPH[S.uthPhase];
  if(!node||!node.checkable)return;
  tx('uth','check',{st:S.uthPhase});
  node.advance();
}
// The continue button, shown when the player has already raised and has nothing left to decide.
function uthNextStreet(){
  const node=UTH_STREET_GRAPH[S.uthPhase];
  if(node) node.advance();
}
function uthFold(){
  // Only fold once. A double tap would count the loss twice and skip a hand.
  if(S.uthFolded)return;
  if(!_uthFoldable(S.uthPhase))return; // not on an active street (e.g. already revealing/settled)
  tx('uth','fold',{st:S.uthPhase});
  S.uthFolded=true;
  const ante=_uthAntePortion(),blind=_uthBlindPortion();
  S.uthHistory.push(mkOutcome('uth',-(ante+blind),'fold',{ante,blind,play:0,playMult:0,anteDelta:-ante,blindDelta:-blind,playDelta:0,playerBest:null,dealerBest:null,dealerQualifies:false}));
  S.uthHand++;catchBust('uth',S.uthHand);S.uthPhase='reveal';
  updateUthCommunityCards();
  runReveal({steps:[],finishAt:UTH_REVEAL_TOTAL_MS,signal:()=>S.uthPhase==='reveal',
    onFinish:()=>{_noAnim=true;S.uthPhase='result';navRender();updateChipDisplay();}});
}
// Works out the result of a Hold'em hand. PURE: changes nothing outside itself. There are three
// separate bets:
//   Play   pays 1:1 on a win
//   Ante   pays 1:1 on a win, but only if the dealer qualifies
//   Blind  pays from the table, for a straight or better
// pb and db are the player's and dealer's best hands. Returns the change for each bet, the total
// and the result.
function resolveUTH(pb, db, ante, blind, play, mods){
  const dealerQualifies = db.cat >= (mods.hardQualify ? 2 : 1);
  const cmp = pb.score - db.score;
  const wm = mods.wm;
  let anteDelta=0, blindDelta=0, playDelta=0;
  if(cmp>0){
    const playMult = mods.doublePlay ? 2 : 1;
    playDelta = Math.round(play*playMult*wm); // wm can be a fraction on Lucky suit days
    anteDelta = dealerQualifies ? Math.round(ante*wm) : 0;
    blindDelta = Math.round(uthBlindDelta(pb.cat, blind, {extended:mods.blindExtended, boost:mods.blindBoost}) * wm);
  }else if(cmp===0){
    anteDelta=0; blindDelta=0; playDelta=0;
  }else{
    playDelta=-play; anteDelta=-ante; blindDelta=-blind;
  }
  const delta = anteDelta+blindDelta+playDelta;
  return { anteDelta, blindDelta, playDelta, delta, dealerQualifies, result: cmp>0?'win':cmp===0?'push':'lose' };
}

// The payouts for a finished hand. PURE: returns a list for applyLedger. All bets were taken
// already, so a win returns each bet plus its profit, a tie returns all three bets, and a loss
// returns nothing. Keep the order (play, ante, blind): each one is rounded separately.
function uthAward(res, ante, blind, play){
  if(res.result==='win') return [
    mkCredit(play+res.playDelta, 'uth-play'),
    res.dealerQualifies ? mkCredit(ante+res.anteDelta, 'uth-ante')
                        : mkCredit(ante, 'uth-ante-push'),
    mkCredit(blind+res.blindDelta, 'uth-blind'),
  ];
  if(res.result==='push') return [mkCredit(ante+blind+play, 'uth-push')];
  return [];
}
function uthResolve(){
  // Only settle a hand once. A double tap could get here twice and pay the player twice.
  if(S.uthPhase!=='turn')return;
  const ante=_uthAntePortion(),blind=_uthBlindPortion(),play=S.uthRaise;
  const pb=bestOf7(_uthPlayerPool());
  const db2=bestOf7([...S.uthDealer,...S.uthComm]);
  const R=uthRules();
  const res=resolveUTH(pb,db2,ante,blind,play,{
    wm:winMult()*suitBoostFor(getMod,S.uthHole), doublePlay:R.doublePlay, hardQualify:R.hardQualify,
    blindExtended:R.blindExtended, blindBoost:R.blindBoost,
  });
  // Apply chips per leg through the shared settlement ledger (the same one the Engine replays).
  applyLedger(liveAcct(),uthAward(res,ante,blind,play));
  const {anteDelta,blindDelta,playDelta,delta,dealerQualifies,result}=res;
  S.uthHistory.push(mkOutcome('uth',delta,result,{ante,blind,play,playMult:S.uthRaiseMult,anteDelta,blindDelta,playDelta,playerBest:pb,dealerBest:db2,dealerQualifies,hole:[...S.uthHole]}));
  S.uthHand++;catchBust('uth',S.uthHand);S.uthPhase='reveal';
  S.uthRevealComm=5;
  updateUthCommunityCards();
  // Settle to the result panel after the reveal, via the shared scheduler's single-fire finish.
  runReveal({steps:[],finishAt:UTH_REVEAL_TOTAL_MS,signal:()=>S.uthPhase==='reveal',
    onFinish:()=>{_noAnim=true;S.uthPhase='result';navRender();updateChipDisplay();if(delta>0)setTimeout(sndBigWin,UTH_CARD_INTERVAL_MS);}});
}

// Turns over the new community cards, then updates the buttons and hand markers.
function updateUthCommunityCards() {
  const t = patchOrRender([DOM.uthCommunityHand, DOM.uthDealerHand], null, { noAnim: true });
  if (!t) return; // patchOrRender already fell back to a full render
  const [commHand, dealerHand] = t;

  // The bet inlay box persists across streets (no full render mid-hand), so refresh its stake
  // breakdown here: this is when a just-locked Raise should join the Ante · Blind line.
  const betInlayEl = document.getElementById(DOM.uthBetInlay);
  if (betInlayEl) betInlayEl.innerHTML = uthBetSummary();

  const hdrSub = document.getElementById(DOM.hdrSub);
  if (hdrSub) {
    if (S.uthPhase === 'reveal') hdrSub.textContent = "Ultimate Texas Hold'em · Dealer Reveals";
    else if (S.uthPhase === 'result') hdrSub.textContent = "Ultimate Texas Hold'em · Showdown";
  }

  const actionUi = document.getElementById(DOM.uthActionsUi);
  if (actionUi) {
    actionUi.style.pointerEvents = 'none';
    actionUi.querySelectorAll('button').forEach(b => {
      b.disabled = true;
      b.style.color = 'transparent';
    });
  }

  const startDelay = UTH_CARD_START_MS;
  const interval = UTH_CARD_INTERVAL_MS;
  let revealedCount = 0;

  for (let i = S.uthPrevRevealComm; i < S.uthRevealComm; i++) {
    if (getMod('uth_river_monster') && i === 4) continue; // river is already face-up from the deal
    const cardIdx = i;
    const offset = revealedCount;
    setTimeout(() => {
      const cardHtml = cardHTML(S.uthComm[cardIdx], 'sm', '', 0, true);
      if (commHand.children[cardIdx]) {
        commHand.children[cardIdx].outerHTML = cardHtml;
        sndCard();
      }
    }, startDelay + offset * interval);
    revealedCount++;
  }

  if (S.uthPhase === 'reveal') {
    const dSec = document.getElementById(DOM.uthDealerSec);
    if (dSec) dSec.textContent = 'Dealer';
    setTimeout(() => sndCard(), startDelay + 100);
    setTimeout(() => sndCard(), startDelay + 1000);
    dealerHand.innerHTML = renderCards(S.uthDealer,'md',0,0.9,0.1);
  }

  // Sixth Sense: flip the private 6th card face-up the moment the turn lands (revealComm crosses to 5),
  // alongside the turn + river cards. It stays static on later updates (already shown).
  if (getMod('uth_sixth_card') && S.uthRevealComm >= 5 && S.uthPrevRevealComm < 5) {
    const slot = commHand.querySelector(`#${DOM.uthPrivSlot}`);
    if (slot) setTimeout(() => {
      slot.innerHTML = _uthPrivCardHTML(true) + '<span class="uth-priv-tag">YOU</span>';
      sndCard();
    }, startDelay + revealedCount * interval);
  }

  const finishDelay = startDelay + (revealedCount * interval);
  // Persist the reveal progress before the timers fire (street changes don't get interrupted mid-animate).
  mutate(s=>{ s.uthPrevRevealComm = s.uthRevealComm; });

  const dotsContainer = document.getElementById(DOM.uthDotsContainer);
  setTimeout(() => {
    if (dotsContainer) dotsContainer.innerHTML = S.uthPhase==='reveal'
      ? gameDots(S.uthHistory.slice(0,-1), S.uthHand-1, 'reveal')
      : gameDots(S.uthHistory, S.uthHand, S.uthPhase);
    if (actionUi && S.uthPhase !== 'reveal' && S.uthPhase !== 'result') {
      actionUi.style.pointerEvents = '';
      actionUi.innerHTML = _uthActionsHTML(); // ONE source for the street buttons (also used by screenUTH)
      // Changing stage doesn't redraw the dealer's row, so the Time Travel button is added here.
      // It's empty when it can't be used.
      const dRow = document.querySelector('.dealer-hand-row');
      if (dRow && !document.getElementById(DOM.ttBtnWrap)) dRow.insertAdjacentHTML('beforeend', timeTravelBtnHTML());
    }
  }, finishDelay);
}

// Returns a parenthetical like "(Aces and Fives)" or "(Kings-high)" for same-category disambiguation.
function handDetail(cards, cat) {
  const PL={2:'Twos',3:'Threes',4:'Fours',5:'Fives',6:'Sixes',7:'Sevens',8:'Eights',9:'Nines',10:'Tens',11:'Jacks',12:'Queens',13:'Kings',14:'Aces'};
  const SG={2:'Two',3:'Three',4:'Four',5:'Five',6:'Six',7:'Seven',8:'Eight',9:'Nine',10:'Ten',11:'Jack',12:'Queen',13:'King',14:'Ace'};
  const ns=cards.map(c=>cardNum(c.r));
  const rc={};for(const n of ns)rc[n]=(rc[n]||0)+1;
  const grp=Object.entries(rc).map(([n,c])=>[+n,c]).sort((a,b)=>b[1]-a[1]||b[0]-a[0]);
  const sv=[...ns].sort((a,b)=>a-b);
  if(cat===7)return`(${PL[grp[0][0]]})`;
  if(cat===6)return`(${PL[grp[0][0]]} full of ${PL[grp[1][0]]})`;
  if(cat===5)return`(${SG[sv[4]]}-high)`;
  if(cat===4){const sh=sv.join(',')===`2,3,4,5,14`?5:sv[4];return`(${SG[sh]}-high)`;}
  if(cat===3)return`(${PL[grp[0][0]]})`;
  if(cat===2)return`(${PL[grp[0][0]]} and ${PL[grp[1][0]]})`;
  if(cat===1)return`(${PL[grp[0][0]]})`;
  if(cat===0)return`(${SG[sv[4]]}-high)`;
  return'';
}

// ─── SCREEN RENDERING ────────────────────────────────────────────────────

// The continue button's text when the player has already raised.
const _UTH_CONTINUE_LABEL = { flop:'See Turn &amp; River →', turn:'→ Showdown' };

// The buttons for the current stage. Used for the first draw and for each update, so they can't end
// up different. Raise costs must match uthPlaceRaise.
function _uthActionsHTML(){
  const ph=S.uthPhase;
  const node=UTH_STREET_GRAPH[ph];
  if(!node) return '';
  if(S.uthRaised) return `<button class="btn-gold" onclick="uthNextStreet()">${_UTH_CONTINUE_LABEL[ph]}</button>`;
  const raiseBtns=node.raiseMult.map(mult=>{
    const cost=_uthAntePortion()*mult;
    return `<button class="act-btn" onclick="uthPlaceRaise(${mult})" ${S.chips>=cost?'':'disabled'}>Raise ${mult}× (${cfmt(cost)})</button>`;
  }).join('\n          ');
  const tailBtn=node.checkable
    ?`<button class="act-btn" onclick="uthCheck()">Check</button>`
    :node.showsFold
      ?`<button class="act-btn" style="color:var(--lose)" onclick="uthFold()">Fold</button>`
      :'';
  return `<div id="uth-action-btns" class="act-btns">
          ${raiseBtns}
          ${tailBtn}
        </div>`;
}

// Explains a +0 on a winning hand. Left out on phones, where the bets share one line.
const _why = (show, text) => show ? `<i class="btn-detail" style="font-style:normal;opacity:.75"> (${text})</i>` : '';

function screenUTH(){
  const ph=S.uthPhase;
  const CAT_NAMES=['High Card','One Pair','Two Pair','Three of a Kind','Straight','Flush','Full House','Four of a Kind','Straight Flush','Royal Flush'];

  if(ph==='bet'){
    // Cap the ante at the 2/3 stake limit (maxBet → maxFor) so the chip buttons + All In match the
    // handlers, and the player always keeps enough for the mandatory 1× play raise (else they'd be
    // stuck folding on the turn).
    const maxAnte=maxBet();
    const aios=getMod('all_in_or_skip');
    // The pay table and its caption, centred in the free space. It fills the same space as
    // Blackjack's table so the chips and Deal button don't move between games.
    const center=`<div class="uth-bet-center">
            <div class="uth-pt-wrap">
              <div id="${DOM.uthPtable}" class="ptable">${uthPayTableHTML(_uthBlindPortion())}</div>
              <div id="${DOM.uthPtHead}" class="sec">${uthPayTableHead(_uthBlindPortion())}</div>
            </div>
          </div>`;
    // The Ante+Blind+total summary lives inside the bet box (replacing the plain "Bet" readout);
    // keep id="uth-summary" so patchBetUI can live-update it and the bet-screen CSS hook still matches.
    const betSummary=`<div id="${DOM.uthSummary}" class="uth-bet-sum">Ante <b>${cfmtK(_uthAntePortion())}</b> + Blind <b>${cfmtK(_uthBlindPortion())}</b> = <b style="color:var(--ink)">${cfmtK(S.uthAnte)}</b><i class="btn-detail" style="font-style:normal"> chips</i></div>`;
    return `${hdr("Ultimate Texas Hold'em · Hand "+(S.uthHand+1)+' of 3')}
    <div class="panel">
      <div id="${DOM.uthDotsContainer}">${gameDots(S.uthHistory,S.uthHand,S.uthPhase)}</div>
      <div class="divider"></div>
      ${aios
        ?`<div class="sec" style="text-align:center"><span class="sec-game-prefix">Hold'em · </span>All In or Skip · Wins Pay 2×</div>
          ${center}
          ${aiosRow('S.uthAnte=S.chips;uthDeal()', 'uthSkip()')}`
        :`<div class="sec" style="text-align:center"><span class="sec-game-prefix">Hold'em · </span>Place Bet (Ante + Blind)</div>
          ${center}
          ${chipSel(maxAnte,S.uthAnte,[10,25,50,100,250,500,1000],'',betSummary)}
          <button id="${DOM.dealBtn}" class="btn-gold" style="margin-top:6px" onclick="uthDeal()" ${S.uthAnte===0?'disabled':''}>Deal ${icon('shuffle',{cls:'btn-icon-gap'})}</button>`}
    </div>`;
  }

  const sixth=getMod('uth_sixth_card');
  const commRow=(band=false)=>`<div id="uth-community-container" class="${band?'vband':''}" style="text-align:center">
    <div class="sec">Community Cards</div>
    <div id="${DOM.uthCommunityHand}" class="hand${sixth?' sixth-sense':''}">${[0,1,2,3,4].map(i=>{
      // Count-revealed cards animate when freshly dealt; River Monster's river (i=4) is shown
      // face-up from the start but is not count-revealed, so it stays static (isNew=false).
      const countShown=i<S.uthRevealComm;
      if(countShown||(getMod('uth_river_monster')&&i===4)){
        const isNew=countShown&&i>=S.uthPrevRevealComm;
        return cardHTML(S.uthComm[i],'sm','',isNew?0.05+(i-S.uthPrevRevealComm)*0.12:0,isNew);
      }
      return cardHTML('back','sm','',0,false);
    }).join('')}${sixth?_uthPrivSlot():''}</div>
  </div>`;

  const playerRow=(anim=false)=>`<div class="vband" style="text-align:center">
    <div class="sec">Your Hand</div>
    <div class="hand">${renderCards(S.uthHole,'md',anim?0:ANIM_NONE,0.2,0.05)}</div>
  </div>`;

  const dealerRow=(reveal=false)=>`<div id="uth-dealer-container" class="vband" style="text-align:center">
    <div id="${DOM.uthDealerSec}" class="sec">${reveal?'Dealer':peekRevealed()?`Dealer · <span style="color:var(--gold-hi);font-size:.7rem">${icon('eye')} Peeked</span>`:'Dealer (Face Down)'}</div>
    <div class="dealer-hand-row">
      <div id="${DOM.uthDealerHand}" class="hand">${reveal
        ?renderCards(S.uthDealer,'md',0,0.9,0.1)
        :[0,1].map((_,i)=>i===0&&peekRevealed()?cardHTML(S.uthDealer[0],'md','box-shadow:0 0 0 3px var(--gold-hi)',0,false):cardHTML('back','md')).join('')}</div>
      ${reveal?'':peekBtnHTML()}${reveal?'':timeTravelBtnHTML()}
    </div>
  </div>`;

  // The bet box, with the buttons for this stage below it.
  const uthControls=(actionsInner)=>gameControls(
    betInlaySum(uthBetSummary(),DOM.uthBetInlay),
    `<div id="${DOM.uthActionsUi}">${actionsInner}</div>`);

  // Preflop, flop and turn share one layout, and only the buttons change. The player's cards slide
  // in at preflop.
  if(ph==='preflop'||ph==='flop'||ph==='turn'){
    return `${hdr("Ultimate Texas Hold'em · Hand "+(S.uthHand+1)+' of 3')}
    <div class="panel">
      <div id="${DOM.uthDotsContainer}">${gameDots(S.uthHistory,S.uthHand,S.uthPhase)}</div>
      <div class="divider"></div>
      ${dealerRow(false)}
      <div class="divider"></div>
      ${commRow(true)}
      <div class="divider"></div>
      ${playerRow(ph==='preflop')}
      <div class="divider"></div>
      ${uthControls(_uthActionsHTML())}
    </div>`;
  }

  if(ph==='reveal'){
    return `${hdr("Ultimate Texas Hold'em · Dealer Reveals")}
    <div class="panel" style="text-align:center">
      <div id="${DOM.uthDotsContainer}">${gameDots(S.uthHistory.slice(0,-1),S.uthHand-1,'reveal')}</div>
      <div class="divider"></div>
      <div style="display:flex;flex-direction:column;gap:12px;align-items:center;justify-content:center;flex:1;margin-bottom:12px">
        <div>
          <div class="sec sec-sm">Dealer</div>
          <div class="hand" style="justify-content:center">${renderCards(S.uthDealer,'md',0,0.9,0.1)}</div>
        </div>
        ${commRow()}
        <div class="gold-divider"></div>
        <div>
          <div class="sec sec-sm">Your Hand</div>
          <div class="hand" style="justify-content:center">${renderCards(S.uthHole,'md')}</div>
        </div>
      </div>
      ${gameControls(betInlaySum(uthBetSummary(),DOM.uthBetInlay),
        // Invisible stand-in for the street action row: keeps the inlay box at the exact
        // same Y as preflop/flop/turn so nothing jumps during the 2.3s reveal animation.
        `<div class="act-btns"><button class="act-btn" style="visibility:hidden" tabindex="-1" aria-hidden="true">·</button></div>`)}
    </div>`;
  }

  // result
  const hist=S.uthHistory[S.uthHand-1];
  if(!hist)return'';
  const {text:btnText, action:btnAction} = resultAdvanceBtn(S.uthHand>=3, NEXT_SCREEN['uth']);

  if(hist.result==='fold'){
    const dealerBest=bestOf7([...S.uthDealer,...S.uthComm]);
    const playerBest=bestOf7(_uthPlayerPool());
    const foldSameRank=dealerBest.cat===playerBest.cat;
    const foldDbDetail=foldSameRank?' '+handDetail(dealerBest.cards,dealerBest.cat):'';
    const foldPbDetail=foldSameRank?' '+handDetail(playerBest.cards,playerBest.cat):'';
    return `${hdr("Ultimate Texas Hold'em · Folded")}
    <div class="panel uth-result-panel" style="text-align:center">
      ${gameDots(S.uthHistory,S.uthHand,S.uthPhase)}
      <div class="divider"></div>
      <div class="result-head">
        <div class="result-hl" style="color:var(--lose-felt)">You Folded</div>
        <div class="result-sub" style="color:var(--lose-felt)">${csign(hist.delta)} chips${netNote('uth',S.uthHand)}</div>
      </div>
      <div class="uth-cards-col">
        <div>
          <div class="sec sec-sm">Dealer's Hand</div>
          <div class="hand" style="justify-content:center">${renderCards(S.uthDealer,'md')}</div>
          <div class="uth-hand-name" style="font-size:1.3rem;color:var(--gold-hi);margin-top:3px">${CAT_NAMES[dealerBest.cat]}${foldDbDetail}</div>
        </div>
        <div class="divider" style="width:100%;margin:10px 0"></div>
        ${commRow()}
        <div class="divider" style="width:100%;margin:10px 0"></div>
        <div>
          <div class="sec sec-sm">Your Hand (Folded)</div>
          <div class="hand" style="justify-content:center">${renderCards(S.uthHole,'md')}</div>
          <div class="uth-hand-name" style="font-size:1.3rem;color:var(--cream);margin-top:3px">${CAT_NAMES[playerBest.cat]}${foldPbDetail}</div>
        </div>
      </div>
      ${gameControls(betInlay('Your chips', cfmt(S.chips)), `<button class="btn-gold" onclick="${btnAction}">${btnText}</button>`)}
    </div>`;
  }

  const pb=hist.playerBest,db2=hist.dealerBest;
  const resLabel=hist.result==='win'?'You Win!':hist.result==='push'?'Push':'You Lose!';
  const _ck=c=>c.r+c.s;
  const hlKeys=hist.result==='win'?new Set(pb?.cards.map(_ck)):hist.result==='lose'?new Set(db2?.cards.map(_ck)):new Set();
  const hlStyle=hist.result==='win'?'box-shadow:0 0 0 3px var(--gold-hi)':'box-shadow:0 0 0 3px #ff7a6b';
  const hl=c=>hlKeys.has(_ck(c))?hlStyle:'';
  const sameRank=pb&&db2&&pb.cat===db2.cat;
  const pbDetail=sameRank?' '+handDetail(pb.cards,pb.cat):'';
  const dbDetail=sameRank?' '+handDetail(db2.cards,db2.cat):'';

  return `${hdr("Ultimate Texas Hold'em · Showdown")}
  <div class="panel uth-result-panel">
    ${gameDots(S.uthHistory,S.uthHand,S.uthPhase)}
    <div class="divider"></div>
    <div class="result-head">
      <div class="result-hl" style="color:${colFelt(hist.delta)}">${resLabel}</div>
      <div class="result-sub" style="color:${colFelt(hist.delta)}">${csign(hist.delta)} chips${suitNote(hist.delta,S.uthHole)}${netNote('uth',S.uthHand)}</div>
    </div>
    <div class="uth-cards-col">
        <div style="text-align:center">
          <div class="sec sec-sm">Dealer${hist.dealerQualifies?'':' (Doesn\'t Qualify)'}</div>
          <div class="hand" style="justify-content:center">${renderCards(S.uthDealer,'md',ANIM_NONE,0,0,hl)}</div>
          <div class="uth-hand-name" style="font-size:1.3rem;color:${hist.result==='win'?'var(--gold-hi)':'var(--cream)'};margin-top:3px">${CAT_NAMES[db2.cat]}${dbDetail}</div>
        </div>
        <div class="divider" style="width:100%;margin:10px 0"></div>
        <div style="text-align:center">
          <div class="sec sec-sm">Community</div>
          <div id="${DOM.uthCommunityHand}" class="hand${getMod('uth_sixth_card')?' sixth-sense':''}" style="justify-content:center">${renderCards(S.uthComm,'sm',0,0.08,0.05,hl)}${getMod('uth_sixth_card')?_uthPrivSlot():''}</div>
        </div>
        <div class="divider" style="width:100%;margin:10px 0"></div>
        <div style="text-align:center">
          <div class="sec sec-sm">You</div>
          <div class="hand" style="justify-content:center">${renderCards(S.uthHole,'md',0,0.15,0.05,hl)}</div>
          <div class="uth-hand-name" style="font-size:1.3rem;color:${hist.result==='win'?'var(--gold-hi)':'var(--cream)'};margin-top:3px">${CAT_NAMES[pb.cat]}${pbDetail}</div>
        </div>
    </div>
    <div class="uth-bets-grid">
      ${[['Ante'+_why(hist.result==='win'&&!hist.dealerQualifies,'dealer didn\'t qualify'),hist.anteDelta],['Blind'+_why(hist.result==='win'&&hist.blindDelta===0,'needs a better hand to pay'),hist.blindDelta],...(hist.play>0?[['Raise ('+hist.playMult+'×)',hist.playDelta]]:[])].map(([lbl,d])=>`<span class="pname">${lbl}</span><span class="ppay" style="color:${colFelt(d)}">${csign(d)}</span>`).join('')}
    </div>
    ${gameControls(betInlay('Your chips', cfmt(S.chips)), `<button class="btn-gold" onclick="${btnAction}">${btnText}</button>`)}
  </div>`;
}
