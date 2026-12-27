// ─── CONTENTS (grep the banner/function name; line numbers drift) ──────────
//   BLACKJACK LOGIC: timing consts · deal/hit/stand/double · dealer peek ·
//     bjSplit + split-hand flow · bjResolve settlement · _bjResumeAfterRefresh
//   BLACKJACK RENDER: screenBJ (bet phase, play phase, result panel, splits)
// ───────────────────────────────────────────────────────────────────────────

// ─── BLACKJACK LOGIC ──────────────────────────────────────────
const BJ_RESUME_MS    = 300;   // minimum re-entry delay when resuming after a page refresh
const BJ_ADVANCE_MS   = 700;   // delay after hitting 21 or doubling before advancing play
const BJ_HIT_MS       = 800;   // interval between dealer hit steps
const BJ_RESOLVE_MS   = 1000;  // delay after dealer finishes drawing before settling bets
const BJ_CELEBRATE_MS = 1500;  // inner duration of the blackjack celebration animation
const BJ_PEEK_MS      = 700;   // beat after the deal before the dealer flips a natural blackjack (casino peek)

// Mutex flag: prevents double-actions while cards are mid-animation.
let _bjResolving=false;

// _bjDefer: keep the buttons locked for `ms`, then run `next`. _bjAfterCard: the same, but shows
// the new card first. Used when a card ends the player's turn, so they get a moment to see it.
function _bjDefer(next, ms){ setTimeout(()=>{ _bjResolving=false; next(); }, ms); }
function _bjAfterCard(next){ _bjResolving=true; _noAnim=true; render(); _bjDefer(next, BJ_ADVANCE_MS); }

// Takes the next blackjack card. Normally from the day's shared shoe, but on Double Vision days
// from a fresh deck for this hand.
function _bjDraw(){ return S.bjDeck2 ? S.bjDeck2[S.bjDeck2Idx++] : DEAL.bjShoe[S.bjIdx++]; }

// Called once on boot: if the page was refreshed while cards were mid-animation,
// the saved state has a resolved hand but the setTimeout chain is gone.
// Re-enter the appropriate step so the hand can resolve.
function _bjResumeAfterRefresh(){
  if(S.screen!=='bj'||S.bjPhase!=='play')return;

  if(S.bjDealerReveal){
    // The page was refreshed while the dealer's cards were being shown. Draw whatever is left and
    // carry on showing them.
    const hitAts=_bjDrawDealerHits();
    const steps=hitAts.map((at,k)=>({at:BJ_RESUME_MS+k*BJ_HIT_MS,do:()=>{
      S.bjDealerAnimFrom=at;
      _noAnim=true;render();
      sndCard(100);
    }}));
    const finishAt=BJ_RESUME_MS+hitAts.length*BJ_HIT_MS+BJ_RESOLVE_MS;
    runReveal({steps,finishAt,signal:()=>S.bjDealerReveal,
      onFinish:()=>{S.bjDealerReveal=false;bjResolve(true);}});
    return;
  }

  // Interrupted after player hand resolved but before dealer reveal started.
  if(S.bjCelebrating){
    // Player blackjack animation was cut off; jump straight to resolve (no re-celebration).
    runReveal({steps:[],finishAt:BJ_RESUME_MS,signal:()=>S.bjCelebrating,
      onFinish:()=>{S.bjCelebrating=false;bjResolve();}});
    return;
  }
  // The page was refreshed after the player finished but before the dealer played. Carry on with
  // the dealer's turn. A bust or 21 is obvious from the cards, but a stand or double isn't, so
  // those set S.bjActed. The buttons stay locked so the hand can't be played again.
  if(!S.bjSplit&&(S.bjActed||hVal(S.bjPlayer)>=21||isBJ(S.bjDealer))){
    _bjResolving=true;
    _bjDefer(bjRevealDealer, BJ_RESUME_MS);
    return;
  }
  if(S.bjSplit){
    if(S.bjSplitDone.length&&S.bjSplitDone.every(d=>d)){
      // All split hands resolved; dealer reveal never fired.
      _bjResolving=true;
      _bjDefer(bjRevealDealer, BJ_RESUME_MS);
    } else {
      const ai=S.bjSplitActive,hand=S.bjSplitHands[ai];
      if(S.bjActed||(hand&&hVal(hand)>=21)){
        _bjResolving=true;
        _bjDefer(bjAdvanceSplit, BJ_RESUME_MS);
      }
    }
  }
}

// `reason`: see reset(reason) in core.js ('hand-advance' | 'borrow-prep' today; both
// clear the same fields, so it's accepted but unbranched).
function resetBJHand(reason){
  S.bjBet=0; S.bjPhase='bet'; S.bjPlayer=[]; S.bjDealer=[];
  S.bjSplit=false; S.bjSplitHands=[]; S.bjSplitActive=0;
  S.bjSplitBets=[]; S.bjSplitResults=[]; S.bjSplitDone=[];
  S.bjDoubled=false; S.bjSplitDoubled=[];
  S.bjAnimFrom=0; S.bjDealerAnimFrom=0; S.bjSplitAnimFrom=[];
  S.bjDealerReveal=false; S.bjCelebrating=false; S.bjActed=false;
  S.bjDeck2=null; S.bjDeck2Idx=0; S.bjCandidates=null; // Double Vision
  _bjResolving=false;
}
GAMES.bj.reset = resetBJHand; GAMES.bj.screen = screenBJ; GAMES.bj.resume = _bjResumeAfterRefresh; GAMES.bj.nextHand = () => _nextHand(resetBJHand); GAMES.bj.rulesFor = bjRulesFor; // connect this game to the shared code (see GAMES in core.js)

// Skip the current BJ hand (all_in_or_skip modifier). Records delta 0 and advances.
function bjSkip(){ tx('bj','skip'); _skipHand('bj',{bet:0,result:'skip',delta:0,player:[],dealer:[]}); }

// Handles the initial deal for a Blackjack hand.
function bjDeal(){
  if(!S.bjBet||S.bjPhase!=='bet')return;
  S.bjPhase='dealing'; // lock immediately so bet controls can't mutate S.bjBet during sndShuffle
  debit(S.bjBet,'bj-deal');
  tx('bj','deal',{bet:S.bjBet});
  S.bjAnimFrom=0;S.bjDealerAnimFrom=0;
  // Double Vision: deal two hands from a fresh deck and let the player keep one. A blackjack is
  // kept automatically. The shared shoe isn't touched, so other hands don't change.
  if(bjRules().twoHands){
    S.bjDeck2=shuffle(buildDeck(),mkRng(getRngSeed()+(S.bjHand+1)*97));S.bjDeck2Idx=0;
    const A=[_bjDraw(),_bjDraw()],B=[_bjDraw(),_bjDraw()];
    S.bjDealer=[_bjDraw(),_bjDraw()];
    S.bjCandidates=[A,B];
    const db=document.getElementById(DOM.dealBtn);if(db)db.disabled=true;
    const nat=isBJ(A)?0:isBJ(B)?1:-1;
    if(nat!==-1){
      S.bjPlayer=S.bjCandidates[nat];S.bjCandidates=null;S.bjPhase='play';
      sndShuffle(_bjAfterDeal); // celebrate / settle the natural through the shared post-deal path
    }else{
      mutate(() => { S.bjPhase='pick'; }); // persist before the DOM work below runs
      sndShuffle(()=>{ render(); updateChipDisplay(); sndCard(100);sndCard(500);sndCard(900); });
    }
    return;
  }
  // Start at this hand's own spot in the shoe, so earlier hands can't change it. On old days (null)
  // keep dealing where the last hand left off.
  const _seg=bjSegStart(DEAL.bjShoe.length,S.bjHand,getRngSeed());
  if(_seg!==null)S.bjIdx=_seg;
  bjFirstAceSwap(DEAL.bjShoe,S.bjIdx,getMod,bjSegStart(DEAL.bjShoe.length,S.bjHand+1,getRngSeed()));
  S.bjPlayer=[_bjDraw(),_bjDraw()];
  S.bjDealer=[_bjDraw(),_bjDraw()];
  const db=document.getElementById(DOM.dealBtn);if(db)db.disabled=true;
  sndShuffle(_bjAfterDeal);
}

// The post-deal resolution shared by the normal deal and Double Vision's pick. Runs inside the deal's
// sndShuffle (normal / auto-kept natural) or synchronously right after a pick (the shuffle already played).
function _bjAfterDeal(){
  // The dealer checks for blackjack first, like at a real table. If they have it the hand ends
  // here: a push if the player has one too, otherwise the player loses their bet.
  if(isBJ(S.bjDealer)){
    S.bjPhase='play';
    _bjResolving=true; // lock the action buttons through the brief peek before the hole card flips
    _noAnim=true;render();
    sndCard(100);sndCard(500);
    runReveal({steps:[],finishAt:BJ_PEEK_MS,signal:()=>S.bjPhase==='play',
      onFinish:()=>{_bjResolving=false;bjRevealDealer();}});
    return;
  }
  // Player blackjack with no dealer blackjack: an automatic win; celebrate, then settle.
  if(isBJ(S.bjPlayer)){
    S.bjPhase='play';S.bjCelebrating=true;
    _noAnim=true;render();
    sndCard(100);sndCard(500);
    runReveal({steps:[{at:1000,do:sndBigWin}],finishAt:1000+BJ_CELEBRATE_MS,signal:()=>S.bjCelebrating,
      onFinish:()=>{S.bjCelebrating=false;bjResolve();}});
    return;
  }
  S.bjPhase='play';
  render(); updateChipDisplay();
  sndCard(100);sndCard(500);sndCard(900);
}

// Double Vision: keep one of the two hands and play it like a normal one.
function bjPickHand(idx){
  if(S.bjPhase!=='pick'||!S.bjCandidates||(idx!==0&&idx!==1))return;
  tx('bj','pick',{s:idx});
  mutate(() => { // commit the chosen candidate before the post-deal DOM work runs
    S.bjPlayer=S.bjCandidates[idx];
    S.bjCandidates=null;
    S.bjAnimFrom=0;
  });
  _bjAfterDeal();
}

// Soft Landing: the first hit of a hand can't bust. If the next card would, swap it with the
// nearest later card that wouldn't. The server's score check does the same swap.
function _bjSafeHitSwap(hand){
  const idx=S.bjIdx;
  if(hVal(hand.concat(DEAL.bjShoe[idx]))<=21)return;            // the natural draw is already safe
  const end=bjSegStart(DEAL.bjShoe.length,S.bjHand+1,getRngSeed())??DEAL.bjShoe.length; // segment bound; null (pre-cutover) → unbounded
  const si=DEAL.bjShoe.findIndex((c,k)=>k>idx&&k<end&&hVal(hand.concat(c))<=21);
  if(si!==-1)[DEAL.bjShoe[idx],DEAL.bjShoe[si]]=[DEAL.bjShoe[si],DEAL.bjShoe[idx]];
}

// Player takes another card.
function bjHit(){
  if(!bjCanAct().hit)return; // ONE eligibility check, same one the Hit button's disabled attr reads
  const isSplit=S.bjSplit;
  const ai=isSplit?S.bjSplitActive:null;
  const hand=isSplit?S.bjSplitHands[ai]:S.bjPlayer;
  tx('bj','hit',{s:isSplit?ai:0});
  if(isSplit)S.bjSplitAnimFrom[ai]=hand.length;
  else S.bjAnimFrom=hand.length;
  S.bjDealerAnimFrom=ANIM_NONE;
  // Soft Landing: protect the first hit of each hand (and each split sub-hand). length===2 ⇒ no prior
  // hit (you can't hit-then-split, and a double ends the hand), so this fires exactly once per hand.
  if(getMod('bj_safe_hit')&&hand.length===2)_bjSafeHitSwap(hand);
  hand.push(_bjDraw());
  sndCard(100);
  const pv=hVal(hand);
  // At 21+ the player can't act; auto-advance after a short delay so the card is visible.
  if(pv>=21){_bjAfterCard(isSplit?bjAdvanceSplit:bjRevealDealer);}
  else{
    // Add the card and update the total. If the elements are missing, redraw everything from S so
    // the card still shows. The save has to come after the screen update, so this doesn't use
    // mutate().
    patchOrRender([isSplit?DOM.bjActiveHand:DOM.bjPlayerHand, isSplit?DOM.bjActiveVal:DOM.bjPlayerVal], (handEl, valEl) => {
      handEl.insertAdjacentHTML('beforeend', cardHTML(hand[hand.length-1], 'lg', '', 0.1, true));
      valEl.textContent = hValDisplay(hand);
      _bjSyncActBtns(); // legality changed (Double/Split die after a hit) but the buttons stay in the DOM
      saveState(); // boundary-ok: save must follow the DOM patch (see comment above)
    });
  }
}

// Player finishes their turn.
function bjStand(){
  if(!bjCanAct().stand)return; // ONE eligibility check, same one the Stand button's disabled attr reads
  tx('bj','stand',{s:S.bjSplit?S.bjSplitActive:0});
  _bjResolving=true;
  // Remember that the player is done, so a refresh now carries on with the dealer's turn. After a
  // stand the cards look the same as before it, so nothing else would show it.
  mutate(() => { S.bjActed=true; }); // persists immediately
  _bjDefer(S.bjSplit?bjAdvanceSplit:bjRevealDealer, BJ_RESUME_MS);
}

// Double the bet and receive exactly one more card.
function bjDouble(){
  // Same check the Double button uses. It already covers having enough chips and holding only two
  // cards.
  if(!bjCanAct().double)return;
  if(S.bjSplit){
    const i=S.bjSplitActive;
    tx('bj','double',{s:i});
    S.bjSplitAnimFrom[i]=S.bjSplitHands[i].length;
    S.bjDealerAnimFrom=ANIM_NONE; // don't re-deal the dealer upcard on the post-double render (matches bjHit/bjSplit)
    debit(S.bjSplitBets[i],'bj-split-double');S.bjSplitBets[i]*=2;
    S.bjSplitDoubled[i]=true;
    updateChipDisplay();
    S.bjSplitHands[i].push(_bjDraw());
    sndCard(100);
    S.bjActed=true; // a double ends the hand, so a refresh now goes to the dealer's turn
    _bjAfterCard(bjAdvanceSplit);
  }else{
    tx('bj','double',{s:0});
    S.bjAnimFrom=S.bjPlayer.length;
    S.bjDealerAnimFrom=ANIM_NONE; // don't re-deal the dealer upcard on the post-double render (matches bjHit/bjSplit)
    debit(S.bjBet,'bj-double');S.bjBet*=2;
    S.bjDoubled=true;
    updateChipDisplay();
    S.bjPlayer.push(_bjDraw());
    S.bjActed=true; // a double ends the hand, so a refresh now goes to the dealer's turn
    _bjAfterCard(bjRevealDealer);
  }
}

// Splits a pair into two separate hands. Supports re-splitting.
function bjSplit(){
  // Same check the Split button uses.
  if(!bjCanAct().split)return;
  if(S.bjSplit){
    const ai=S.bjSplitActive,bet=S.bjSplitBets[ai];
    tx('bj','split',{s:ai});
    debit(bet,'bj-resplit');
    // splitResplit (the shared state machine) owns the array-shape transition; live keeps its own
    // AnimFrom (display-only) in step, splicing the same slot the same way.
    const{hands,bets,doubled,done}=splitResplit(S.bjSplitHands,S.bjSplitBets,S.bjSplitDoubled,S.bjSplitDone,ai,_bjDraw);
    S.bjSplitHands=hands;S.bjSplitBets=bets;S.bjSplitDoubled=doubled;S.bjSplitDone=done;
    S.bjSplitAnimFrom.splice(ai,1,0,0);
    render(); updateChipDisplay();
  }else{
    // Splitting stakes a second hand at the full original bet, so it requires full coverage:
    // same rule as double-down (bjCanAct().double). Coverage + pair/wild-split legality both
    // already checked above via bjCanAct().split.
    tx('bj','split',{s:0});
    debit(S.bjBet,'bj-split');
    // splitInit (the shared state machine) owns the initial-split array shape.
    const{hands,bets,doubled,done}=splitInit(S.bjPlayer,S.bjBet,_bjDraw);
    S.bjSplit=true;
    S.bjSplitHands=hands;S.bjSplitActive=0;S.bjSplitBets=bets;
    S.bjSplitResults=[];S.bjSplitDone=done;S.bjSplitDoubled=doubled;
    S.bjSplitAnimFrom=[0,0];
    render(); updateChipDisplay();
  }
  S.bjDealerAnimFrom=ANIM_NONE;
  sndCard(100);sndCard(500);
  bjCheckSplitHand();
}

// After a split hand gets its second card, move on right away if it's already at 21. A blackjack
// gets a slightly longer pause than a plain 21.
function bjCheckSplitHand(){
  const hand=S.bjSplitHands[S.bjSplitActive];
  if(!splitIsActionable(hand)){
    if(isBJ(hand)){
      _bjResolving=true;S.bjCelebrating=true;_noAnim=true;render();
      sndCard(100);sndCard(500);
      runReveal({steps:[{at:1000,do:sndBigWin}],finishAt:1000+BJ_CELEBRATE_MS,signal:()=>S.bjCelebrating,
        onFinish:()=>{S.bjCelebrating=false;_bjResolving=false;bjAdvanceSplit();}});
    }else{_bjAfterCard(bjAdvanceSplit);}
  }else{_noAnim=true;render();}
}

// Moves play to the next split hand, or to the dealer if all hands are done.
function bjAdvanceSplit(){
  S.bjActed=false; // this sub-hand's action is consumed; the next sub-hand (if any) is freshly playable
  // splitAdvance picks the next hand. This part deals its second card and handles the pauses and
  // sounds.
  const{done,active,allDone}=splitAdvance(S.bjSplitDone,S.bjSplitActive);
  S.bjSplitDone=done;
  if(!allDone){
    S.bjSplitActive=active;
    const nextHand=S.bjSplitHands[active];
    if(nextHand.length===1){
      S.bjSplitAnimFrom[active]=1;
      nextHand.push(_bjDraw());
    }
    sndCard(100);sndCard(500);
    bjCheckSplitHand();
  }
  else bjRevealDealer();
}

// Draws all of the dealer's cards at once. They are shown one at a time later. Returns where each
// new card sits in S.bjDealer.
function _bjDrawDealerHits(){
  const standAt=getMod('bj_dealer_stand')||17;
  const hitAts=[];
  while(hVal(S.bjDealer)<standAt){
    S.bjDealer.push(_bjDraw());
    hitAts.push(S.bjDealer.length-1);
  }
  return hitAts;
}
// Reveals the dealer's hole card, then hits every BJ_HIT_MS until standing (17+), via runReveal.
function bjRevealDealer(){
  S.bjDealerReveal=true;
  S.bjActed=false; // consumed: from here the dealer-reveal branch owns refresh recovery
  S.bjDealerAnimFrom=1; // animate the hole card reveal
  S.bjAnimFrom=ANIM_NONE;S.bjSplitAnimFrom=S.bjSplitAnimFrom.map(()=>ANIM_NONE);
  _noAnim=true;render();
  sndCard(100);
  // Nothing else draws from the shoe while the dealer plays, so it's safe to take every card now
  // and only animate them one by one.
  const hitAts=_bjDrawDealerHits();
  const steps=hitAts.map((at,k)=>({at:(k+1)*BJ_HIT_MS,do:()=>{
    S.bjDealerAnimFrom=at; // only animate this card
    _noAnim=true;render();
    sndCard(100);
  }}));
  const finishAt=(hitAts.length+1)*BJ_HIT_MS+BJ_RESOLVE_MS;
  runReveal({steps,finishAt,signal:()=>S.bjDealerReveal,
    onFinish:()=>{S.bjDealerReveal=false;bjResolve(true);}});
}

// ─── BLACKJACK RESULTS ──────────────────────────────────────────────────────
// Works out who won a hand and by how much. PURE: changes nothing outside itself. The bet was
// already taken at the deal, so `delta` is the profit or loss and the caller pays out.
//   wm      win multiplier. Can be a fraction on Lucky suit days, so wins are rounded.
//   bjMult  what a blackjack pays (normally 1.5)
//   ddm     extra multiplier for a won double
function resolveBJHand({pv, pBJ, dv, dBJ, bet, wm, bjMult, ddm}){
  if(pBJ&&dBJ)     return {result:'push',      delta:0};
  if(pBJ)          return {result:'blackjack', delta:Math.floor(bet*bjMult*wm)};
  if(pv>21)        return {result:'bust',      delta:-bet};
  if(dv>21||pv>dv) return {result:'win',       delta:Math.round(bet*wm*ddm)};
  if(pv===dv)      return {result:'push',      delta:0};
  return {result:'lose', delta:-bet};
}
// A split sub-hand can't be a natural blackjack (21 after a split is an ordinary 21), so there is no
// blackjack branch; `spm` is the wild-split winning multiplier.
function resolveBJSplitHand({pv, dv, bet, wm, ddm, spm}){
  if(pv>21)        return {result:'bust', delta:-bet};
  if(dv>21||pv>dv) return {result:'win',  delta:Math.round(bet*wm*ddm*spm)};
  if(pv===dv)      return {result:'push', delta:0};
  return {result:'lose', delta:-bet};
}

// ─── SPLIT HANDS ────────────────────────────────────────────────────────────
// The rules for splitting: who can act, what a split does, and which hand is next. The game and the
// server's score check both use these. PURE: they take the hands and return new ones.
//
// splitCanAct: whether the current hand can split again or double. On wildSplit days any two cards
// can be split, not only pairs.
function splitCanAct(hands, bets, active, chips, wildSplit){
  const hand=hands[active];
  const isPair=hand.length===2&&(hand[0].r===hand[1].r||!!wildSplit);
  return {
    canResplit: isPair&&hands.length<4&&chips>=bets[active],
    canDouble:  hand.length===2&&chips>=bets[active],
  };
}

// What the player can do right now, for split and normal hands alike. The buttons and the click
// handlers both use this, so a button is only enabled when clicking it would work.
function bjCanAct(){
  const locked=S.bjPhase!=='play'||S.bjDealerReveal||_bjResolving;
  const isSplit=S.bjSplit;
  const ai=isSplit?S.bjSplitActive:0;
  const hands=isSplit?S.bjSplitHands:[S.bjPlayer];
  const bets=isSplit?S.bjSplitBets:[S.bjBet];
  const hand=hands[ai];
  const pv=hVal(hand),bust=pv>21,done21=pv===21;
  const isInitial=hand.length===2;
  const{canResplit,canDouble:canDbl}=splitCanAct(hands,bets,ai,S.chips,getMod('bj_wild_split'));
  return {
    hit:    !locked&&!bust&&!done21,
    stand:  !locked&&!done21,
    double: !locked&&!bust&&!done21&&isInitial&&canDbl,
    split:  !locked&&!done21&&isInitial&&canResplit,
    locked,
  };
}
// splitInit: the first split. The first hand gets a second card now, and the other waits for its
// turn.
function splitInit(pair, bet, draw){
  return {
    hands: [[pair[0], draw()], [pair[1]]],
    bets: [bet, bet],
    doubled: [false, false],
    done: [false, false],
  };
}
// Splits the current hand in two. This one gets its second card now, and the new one gets its card
// when its turn comes. Returns new arrays.
function splitResplit(hands, bets, doubled, done, active, draw){
  const [c0,c1]=hands[active];
  const newHands=hands.slice(); newHands.splice(active,1,[c0,draw()],[c1]);
  const newBets=bets.slice(); newBets.splice(active,1,bets[active],bets[active]);
  const newDoubled=doubled.slice(); newDoubled.splice(active,1,false,false);
  const newDone=done.slice(); newDone.splice(active,1,false,false);
  return {hands:newHands, bets:newBets, doubled:newDoubled, done:newDone};
}
// splitAdvance: marks this hand done and finds the next one. Returns {done, active, allDone}. When
// allDone is true, it's the dealer's turn.
function splitAdvance(done, active){
  const newDone=done.slice(); newDone[active]=true;
  const next=newDone.indexOf(false);
  return {done:newDone, active: next===-1?active:next, allDone: next===-1};
}
// True if a split hand still needs a decision, meaning it's under 21. Deal its second card before
// asking.
function splitIsActionable(hand){ return hVal(hand)<21; }

// The payout for a finished hand. PURE: returns a list of payouts for applyLedger. The bet was
// taken at the deal, so a win returns the bet plus profit, a push returns the bet, and a loss
// returns nothing.
function bjAward(result, bet, delta){
  if(result==='blackjack') return [mkCredit(bet+delta, 'bj-blackjack')];
  if(result==='win')       return [mkCredit(bet+delta, 'bj-win')];
  if(result==='push')      return [mkCredit(bet,       'bj-push')];
  return [];
}
// Per sub-hand Ledger for a split: no blackjack branch (a split hand can't be a natural).
function bjAwardSplit(result, bet, delta){
  if(result==='win')  return [mkCredit(bet+delta, 'bj-split-win')];
  if(result==='push') return [mkCredit(bet,       'bj-split-push')];
  return [];
}
// Today's blackjack rules. `mod` looks up a modifier value. PURE. First Ace and Soft Landing aren't
// here because they change the cards, not the payouts.
function bjRulesFor(mod){
  return {
    payout:      mod('bj_payout') || 1.5,        // blackjack payout ratio
    standAt:     mod('bj_dealer_stand') || 17,   // dealer draws below this total
    doubleBonus: !!mod('bj_double_bonus'),       // a successful double pays 2× profit
    wildSplit:   !!mod('bj_wild_split'),         // split any two; split wins pay 2×
    twoHands:    !!mod('bj_two_hands'),           // Double Vision: deal two starting hands, pick one
  };
}
function bjRules(){ return bjRulesFor(getMod); } // live snapshot: the only getMod read for BJ rules

function bjResolve(dealerDrawn=false){
  // Only settle a hand once. Several timers and the refresh code can all end up here, and a second
  // run would pay the player twice.
  if(S.bjPhase!=='play')return;
  const R=bjRules(); // the day's BJ rule bundle (same shape the engine builds from _engMod)
  if(!dealerDrawn){S.bjDealerAnimFrom=1;}
  while(hVal(S.bjDealer)<R.standAt)S.bjDealer.push(_bjDraw());
  const dv=hVal(S.bjDealer),dBJ=isBJ(S.bjDealer);
  const wm=winMult();
  const acct=liveAcct();
  if(S.bjSplit){
    let totalDelta=0;
    const spm=R.wildSplit?2:1; // wild split: winning hands pay 2× profit
    const handResults=S.bjSplitHands.map((hand,i)=>{
      const bet=S.bjSplitBets[i];
      const ddm=R.doubleBonus&&S.bjSplitDoubled[i]?2:1; // double-down profit multiplier
      const {result,delta}=resolveBJSplitHand({pv:hVal(hand),dv,bet,wm:wm*suitBoostFor(getMod,hand),ddm,spm});
      applyLedger(acct,bjAwardSplit(result,bet,delta));
      totalDelta+=delta;return{result,delta,bet};
    });
    S.bjSplitResults=handResults;
    S.bjResult={result:'split',delta:totalDelta};
    S.bjHistory.push(mkOutcome('bj',totalDelta,'split',{bet:S.bjSplitBets.reduce((a,b)=>a+b,0),player:S.bjSplitHands.map(h=>[...h]),dealer:[...S.bjDealer]}));
  }else{
    const bjMult = R.payout;
    const ddm=R.doubleBonus&&S.bjDoubled?2:1; // double-down profit multiplier
    const {result,delta}=resolveBJHand({pv:hVal(S.bjPlayer),pBJ:isBJ(S.bjPlayer),dv,dBJ,bet:S.bjBet,wm:wm*suitBoostFor(getMod,S.bjPlayer),bjMult,ddm});
    applyLedger(acct,bjAward(result,S.bjBet,delta));
    S.bjResult={result,delta};
    S.bjHistory.push(mkOutcome('bj',delta,result,{bet:S.bjBet,player:[...S.bjPlayer],dealer:[...S.bjDealer]}));
  }
  S.bjHand++;catchBust('bj',S.bjHand);S.bjPhase='result';navRender(); // crossfade play → result panel
  updateChipDisplay();
  const {result:_bjr,delta:_bjd}=S.bjResult;
  if(S.bjSplit?_bjd>0:_bjr==='win')setTimeout(sndBigWin,400);
}

// ─── BLACKJACK RENDER ─────────────────────────────────────────
// Renders the hand-val div for result screens. Handles bust class/text and the BJ case.
function _handValDiv(val, style='', cls='') {
  return `<div class="hand-val ${val>21?'bust':cls}"${style?` style="${style}"`:''}>${val}${val>21?' BUST':cls==='bj'?' BJ!':''}</div>`;
}
function bjDealerHTML(){
  // While the dealer's cards are being shown, count only the ones on screen so the total goes up
  // with each card.
  const shown = S.bjDealerReveal
    ? S.bjDealer.slice(0, Math.min(S.bjDealerAnimFrom, S.bjDealer.length - 1) + 1)
    : S.bjDealer;
  const dv=hVal(shown);
  const valHTML = S.bjDealerReveal
    ? `<div class="hand-val ${dv>21?'bust':''}">${hValDisplay(shown)}${dv>21?' BUST':''}</div>`
    : `<div class="hand-val hand-val-ghost" style="visibility:hidden">&nbsp;</div>`;
  return S.bjDealerReveal
    ?`<div class="sec">Dealer${dv>21?' · BUST':''}</div>
      <div class="hand">${renderCards(S.bjDealer,'lg',S.bjDealerAnimFrom,0.85,0.1)}</div>
      ${valHTML}`
    :`<div class="sec">Dealer Shows${peekRevealed()?` · <span style="color:var(--gold-hi);font-size:.7rem">${icon('eye')} Peeked</span>`:''}</div>
      <div class="dealer-hand-row">
        <div class="hand">${cardHTML(S.bjDealer[0],'lg','',S.bjDealerAnimFrom<=0?0.9:0,S.bjDealerAnimFrom<=0)} ${peekRevealed()?cardHTML(S.bjDealer[1],'lg','box-shadow:0 0 0 3px var(--gold-hi)',0,false):cardHTML('back','lg')}</div>
        ${peekBtnHTML()}
      </div>
      ${valHTML}`;
}

// Draws Hit, Stand, Double and Split. bjCanAct() decides which are enabled.
function bjActionBtns(){
  const{hit,stand,double,split}=bjCanAct();
  const wildSplit=getMod('bj_wild_split');
  const done21=hVal(S.bjSplit?S.bjSplitHands[S.bjSplitActive]:S.bjPlayer)===21;
  // The glow points out a good split. It can stay on briefly while the buttons are locked, which is
  // fine because it's only decoration.
  const splitLit=wildSplit&&split&&!done21&&!S.bjDealerReveal;
  return`<div id="${DOM.bjActBtns}" class="act-btns">
    <button class="act-btn" onclick="bjHit()" ${hit?'':'disabled'}>Hit</button>
    <button class="act-btn" onclick="bjStand()" ${stand?'':'disabled'}>Stand</button>
    <button class="act-btn" onclick="bjDouble()" ${double?'':'disabled'}>Double</button>
    <button class="act-btn${splitLit?' btn-peek-glow':''}" onclick="bjSplit()" ${split?'':'disabled'}>${wildSplit?'Split 2×':'Split'}</button>
  </div>`;
}

// Updates which buttons are enabled after a card is added without a full redraw. The order must
// match bjActionBtns(): Hit, Stand, Double, Split.
function _bjSyncActBtns(){
  const row=document.getElementById(DOM.bjActBtns);
  if(!row)return;
  const{hit,stand,double,split}=bjCanAct();
  [hit,stand,double,split].forEach((ok,i)=>{ if(row.children[i]) row.children[i].disabled=!ok; });
}

function peekBtnHTML(){
  const limit=getMod('peek');
  if(!limit||S.peeksUsed>=limit) return '';
  const left=limit-S.peeksUsed;
  return `<div id="${DOM.peekBtnWrap}"><button class="btn-peek-glow" onclick="doPeek()" style="background:var(--btn-face);border:1px solid var(--btn-line);color:var(--ink);padding:8px 16px;border-radius:3px;font-size:1.25rem;font-weight:700;cursor:pointer;touch-action:manipulation;line-height:1.15;white-space:nowrap">${icon('magnifying-glass')} Peek<span style="display:block;font-size:1rem;font-weight:400">${left} left today</span></button></div>`;
}

// The current hand index for the active dealer-card screen, or -1 if peek doesn't apply here.
function _peekHand(){ return S.screen==='bj'?S.bjHand:S.screen==='uth'?S.uthHand:-1; }

// True only when the peek was used on THIS exact game+hand. Keeps the revealed
// hole card from leaking onto later hands or the other game.
function peekRevealed(){
  if(!getMod('peek')||!S.peekAt) return false;
  return S.peekAt.game===S.screen && S.peekAt.hand===_peekHand();
}

function doPeek(){
  const limit=getMod('peek');
  if(!limit||S.peeksUsed>=limit) return;
  mutate(() => { // persist the peek usage before touching the DOM below
    S.peeksUsed++;
    S.peekAt={game:S.screen,hand:_peekHand()};
  });
  const btn=document.getElementById(DOM.peekBtnWrap);
  if(btn) btn.style.display='none';
  const glow='box-shadow:0 0 0 3px var(--gold-hi)';
  if(S.screen==='bj'){
    const sec=document.getElementById(DOM.bjDealerSection);
    if(sec){
      const lbl=sec.querySelector('.sec');
      if(lbl) lbl.innerHTML=`Dealer Shows · <span style="color:var(--gold-hi);font-size:.7rem">${icon('eye')} Peeked</span>`;
      const hand=sec.querySelector('.hand');
      if(hand&&hand.children.length>=2){
        const old=hand.children[1];
        old.insertAdjacentHTML('afterend',cardHTML(S.bjDealer[1],'lg',glow,0.1,true));
        old.remove();
        sndCard(100);
      }
      return;
    }
  } else {
    const lbl=document.getElementById(DOM.uthDealerSec);
    const hand=document.getElementById(DOM.uthDealerHand);
    if(lbl&&hand&&hand.children.length>=1){
      lbl.innerHTML=`Dealer · <span style="color:var(--gold-hi);font-size:.7rem">${icon('eye')} Peeked</span>`;
      const old=hand.children[0];
      old.insertAdjacentHTML('beforebegin',cardHTML(S.uthDealer[0],'md',glow,0.1,true));
      old.remove();
      sndCard(100);
      return;
    }
  }
  _noAnim=true;render();
}

function screenBJ(){
  const ph=S.bjPhase;
  if(ph==='bet'){
    const aios=getMod('all_in_or_skip');
    return`${hdr('Blackjack · Hand '+(S.bjHand+1)+' of 3')}
    <div class="panel">
      ${gameDots(S.bjHistory,S.bjHand,S.bjPhase)}
      <div class="divider"></div>
      ${aios
        ?`<div class="sec" style="text-align:center"><span class="sec-game-prefix">Blackjack · </span>All In or Skip · Wins Pay 2×</div>
          ${aiosRow('allIn();bjDeal()', 'bjSkip()')}`
        :(()=>{
          const bjMult=getMod('bj_payout')||1.5;
          const payTxt=bjMult===1.5?'3 to 2':bjMult===2?'2 to 1':bjMult===3?'3 to 1':`${bjMult}×`;
          const standAt=getMod('bj_dealer_stand')||17;
          return `<div class="sec" style="text-align:center"><span class="sec-game-prefix">Blackjack · </span>Place Your Bet</div>
          <div class="bj-bet-table">
            <div class="bj-bet-slot-row">
              <div class="bj-bet-slot-lbl">Dealer</div>
              <div class="bj-bet-slots"><div class="card-slot"></div><div class="card-slot"></div></div>
            </div>
            <div class="felt-rules">
              <div class="felt-rule-line">Blackjack pays ${payTxt}</div>
              <div class="felt-rule-line">Dealer must draw to ${standAt-1} and stand on all ${standAt}s</div>
            </div>
            <div class="bj-bet-slot-row">
              <div class="bj-bet-slot-lbl">Your hand</div>
              <div class="bj-bet-slots"><div class="card-slot"></div><div class="card-slot"></div></div>
            </div>
          </div>
          ${chipSel(maxBet(),S.bjBet)}
          <button id="${DOM.dealBtn}" class="btn-gold" style="margin-top:6px" onclick="bjDeal()" ${S.bjBet===0?'disabled':''}>Deal ${icon('shuffle',{cls:'btn-icon-gap'})}</button>`;})()}
    </div>`;
  }
  if(ph==='pick'){
    // Double Vision: the two hands are shown side by side, with a button for each below. The bottom
    // of the screen matches a normal hand, so the bet box doesn't move.
    const [A,B]=S.bjCandidates||[[],[]];
    const cand=(hand)=>`<div style="text-align:center">
      <div class="hand bj-pick-cards" style="justify-content:center">${renderCards(hand,'sm',0,0.4,0.1)}</div>
      <div class="bj-pick-val">${hValDisplay(hand)}</div>
    </div>`;
    const pickBtn=(hand,i,lbl)=>`<button class="act-btn primary bj-pick-btn" onclick="bjPickHand(${i})">
      <span class="bj-pick-btn-lbl">${lbl}</span><span class="bj-pick-btn-val">${hValDisplay(hand)}</span>
    </button>`;
    return `${hdr('Blackjack · Hand '+(S.bjHand+1)+' of 3')}
<div class="panel" style="display:flex;flex-direction:column">
  ${gameDots(S.bjHistory,S.bjHand,S.bjPhase)}
  <div class="divider"></div>
  <div id="${DOM.bjDealerSection}" class="vband" style="text-align:center">${bjDealerHTML()}</div>
  <div class="divider"></div>
  <div class="vband" style="text-align:center">
    <div class="sec">Pick a Hand</div>
    <div class="bj-pick-row">${cand(A)}${cand(B)}</div>
  </div>
  <div class="divider"></div>
  <div>
    ${gameControls(betInlay('Bet', cfmt(S.bjBet)), `<div class="act-btns">${pickBtn(A,0,'Hand 1')}${pickBtn(B,1,'Hand 2')}</div>`)}
  </div>
</div>`;
  }
  if(ph==='play'){
    if(S.bjSplit){
      const ai=S.bjSplitActive;
      const activeHand=S.bjSplitHands[ai];
      const pv=hVal(activeHand),bust=pv>21,done21=pv===21,pvStr=S.bjDealerReveal?String(pv):hValDisplay(activeHand);
      const af=S.bjSplitAnimFrom[ai]??0;
      return `${hdr('Blackjack · Hand '+(S.bjHand+1)+' of 3')}
<div class="panel" style="display:flex;flex-direction:column">
        ${gameDots(S.bjHistory,S.bjHand,S.bjPhase)}
        <div class="divider"></div>
        <div id="${DOM.bjDealerSection}" class="vband" style="text-align:center">${bjDealerHTML()}</div>
        <div class="divider"></div>
        <div class="vband">
        ${S.bjSplitHands.length>1?`<div class="bj-split-aside">
          ${S.bjSplitHands.map((hand,i)=>{if(i===ai)return'';const hv=hVal(hand);const isDone=S.bjSplitDone[i];return`<div style="text-align:center;opacity:${isDone?0.55:0.8}">
            <div class="sec bj-split-lbl">Hand ${i+1} (${cfmt(S.bjSplitBets[i])})</div>
            <div class="hand hand-fan" style="justify-content:center">${renderCards(hand,'sm')}</div>
            <div class="bj-split-val" style="color:${hv>21?'var(--lose-felt)':'var(--cream)'}">${hv}${hv>21?' BUST':''}</div>
          </div>`;}).join('')}
        </div>`:''}
        <div class="bj-split-active" style="text-align:center;">
          <div class="sec bj-active-lbl">Hand ${ai+1} <span class="bj-active-bet">· Bet ${cfmt(S.bjSplitBets[ai])}</span></div>
          <div id="${DOM.bjActiveHand}" class="hand">${renderCards(activeHand,'lg',af,0.4,0.1)}</div>
          ${S.bjCelebrating||isBJ(activeHand)
            ?`<div style="${S.bjDealerReveal?'':'animation:fadein .4s .6s ease both'}"><div class="bj-celebrate-txt">Blackjack!</div></div>`
            :`<div id="${DOM.bjActiveVal}" class="hand-val ${bust?'bust':done21?'bj':''}">${bust?pvStr+' BUST':done21?'21!':pvStr}</div>`}
        </div>
        </div>
        <div class="divider"></div>
        <div style="margin-top:auto;">
          ${gameControls(betInlay('Total Bet', cfmt(S.bjSplitBets.reduce((a,b)=>a+b,0))), (S.bjCelebrating||done21)?'':bjActionBtns())}
        </div>
</div>`;
    }
    const pv=hVal(S.bjPlayer),bust=pv>21,done21=pv===21,pvStr=S.bjDealerReveal?String(pv):hValDisplay(S.bjPlayer);
    return `${hdr('Blackjack · Hand '+(S.bjHand+1)+' of 3')}
<div class="panel" style="display:flex;flex-direction:column">
  ${gameDots(S.bjHistory,S.bjHand,S.bjPhase)}
  <div class="divider"></div>
  <div id="${DOM.bjDealerSection}" class="vband" style="text-align:center">${bjDealerHTML()}</div>
  <div class="divider"></div>
  <div class="vband" style="text-align:center">
    <div class="sec">Your Hand</div>
    <div id="${DOM.bjPlayerHand}" class="hand">${renderCards(S.bjPlayer,'lg',S.bjAnimFrom,0.4,0.1)}</div>
    ${(S.bjCelebrating||isBJ(S.bjPlayer))
      ?`<div style="${S.bjDealerReveal?'':'animation:fadein .4s .6s ease both'}">
          <div class="bj-celebrate-txt">Blackjack!</div>
          ${isBJ(S.bjPlayer)?`<div style="font-size:1rem;color:var(--cream);margin-top:6px">Pays 3 · 2</div>`:''}
        </div>`
      :`<div id="${DOM.bjPlayerVal}" class="hand-val ${bust?'bust':done21?'bj':''}">${bust?pvStr+' BUST':done21?'21!':pvStr}</div>`}
  </div>
  <div class="divider"></div>
  <div>
    ${gameControls(betInlay('Bet', cfmt(S.bjBet)), (S.bjCelebrating||done21)?'':bjActionBtns())}
  </div>
</div>`;
  }
  // result
  const res=S.bjResult;
  const {text:btnText, action:btnAction} = resultAdvanceBtn(S.bjHand>=3, NEXT_SCREEN['bj']);

  if(S.bjSplit){
    const dv=hVal(S.bjDealer);
    // 'BJ' (not 'Blackjack') so the label never wraps in the tight 3-/4-across grid.
    const RES_LBL2={win:'Win!',push:'Push',bust:'Bust',lose:'Lose',blackjack:'BJ'};
    const splitNet=S.bjSplitResults.reduce((a,r)=>a+r.delta,0);
    return `${hdr('Blackjack · Split Result')}
    ${_resultPanel(
      gameDots(S.bjHistory,S.bjHand,S.bjPhase), splitNet,
      splitNet>0?'You Win!':splitNet<0?'You Lose!':'Push', netNote('bj',S.bjHand),
      `<div class="bj-sr-dealer">
        <div class="sec sec-sm">Dealer</div>
        <div class="hand" style="justify-content:center">${renderCards(S.bjDealer,'sm',S.bjDealerAnimFrom,0.75,0.15)}</div>
        ${_handValDiv(dv,'font-size:1.6rem')}
      </div>
      <div class="divider"></div>
      <div class="bj-sr-hands" style="display:flex;flex-wrap:${S.bjSplitHands.length===4?'wrap':'nowrap'};justify-content:space-evenly;gap:8px;margin-bottom:14px">
        ${S.bjSplitHands.map((hand,i)=>{const r=S.bjSplitResults[i];const hv=hVal(hand);return`<div style="text-align:center;${S.bjSplitHands.length===4?'flex:0 0 calc(50% - 8px);min-width:0':'flex:1'}">
          <div class="sec" style="font-size:1rem">Hand ${i+1}: <span style="color:${colFelt(r.delta)}">${RES_LBL2[r.result]||r.result}</span></div>
          <div style="font-size:1rem;color:${colFelt(r.delta)};margin-bottom:4px">${csign(r.delta)}${suitNote(r.delta,hand)}</div>
          <div class="hand hand-fan" style="justify-content:center">${renderCards(hand,'sm')}</div>
          ${_handValDiv(hv,'font-size:1.4rem')}
        </div>`;}).join('')}
      </div>`,
      btnAction, btnText, 'bj-split-result sr-'+S.bjSplitHands.length
    )}`;
  }
  const dv=hVal(S.bjDealer), pv=hVal(S.bjPlayer);
  const bjMult = getMod('bj_payout') || 1.5;
  const RES_LBL={win:'You Win!',blackjack:'Blackjack!',push:'Push',bust:'You Bust!',lose:'You Lose!'};
  // Name the loss for what it is when the dealer turned over a natural blackjack (the casino peek),
  // so the player understands why the hand ended before they could act.
  const headline = res.result === 'blackjack' && bjMult === 2 ? `Mega Blackjack! ${icon('diamond',{fill:true})}`
    : res.result === 'lose' && isBJ(S.bjDealer) ? 'Dealer Blackjack'
    : RES_LBL[res.result];
  return `${hdr('Blackjack · Result')}
  ${_resultPanel(
    gameDots(S.bjHistory, S.bjHand, S.bjPhase), res.delta,
    headline, suitNote(res.delta,S.bjPlayer)+netNote('bj',S.bjHand),
    `<div style="display:flex;flex-direction:column;gap:16px;align-items:center;margin-bottom:14px">
      ${renderBJResultDealer(dv, 0)}
      <div class="gold-divider"></div>
      ${renderBJResultPlayer(pv, res.result)}
    </div>`,
    btnAction, btnText
  )}`;
}

function renderBJResultDealer(dv, dOff) {
  return `<div style="text-align:center">
        <div class="sec sec-sm">Dealer</div>
        <div class="hand">${renderCards(S.bjDealer,'sm',S.bjDealerAnimFrom,0.75,dOff+0.05)}</div>
        ${_handValDiv(dv, 'font-size:1.6rem')}
      </div>`;
}

function renderBJResultPlayer(pv, result) {
  return `<div style="text-align:center">
        <div class="sec sec-sm">You</div>
        <div class="hand">${renderCards(S.bjPlayer,'sm')}</div>
        ${_handValDiv(pv, 'font-size:1.6rem', result==='blackjack'?'bj':'')}
      </div>`;
}
