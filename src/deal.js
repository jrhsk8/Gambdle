// ─── THE DEAL ───────────────────────────────────────────────────────────────
// The day's cards, drawn once when the page loads. Everyone gets the same ones. The server builds
// them again with buildDeal() to check scores.
//
// To force specific cards while testing, turn this on:
const ENABLE_CARD_SEEDING = false; // set to true to enable the overrides below

// ─── TEST & SEEDING ────────────────────────────────────────────
// Hardcoded test scenarios applied when the dev "Test Seed" checkbox is active.
const TEST_CARD_OVERRIDE = {
  bjShoe: [
    card('8','s'), card('8','h'), card('6','d'), card('7','c'),
    card('8','d'),
    card('J','h'),
    card('8','c'),
    card('7','s'),
    card('4','h'),
    card('5','d'),
    card('6','h'),
    card('3','c'),
    card('10','s'),
    card('K','d'),
  ],
  uthHands: [
    { hole:   [card('A','s'), card('A','c')],
      dealer: [card('2','d'), card('7','h')],
      comm:   [card('K','s'), card('Q','c'), card('J','s'), card('J','d'), card('8','h')] },
    { hole:   [card('7','c'), card('2','c')],
      dealer: [card('A','h'), card('K','h')],
      comm:   [card('A','d'), card('K','d'), card('K','c'), card('Q','s'), card('J','h')] },
    { hole:   [card('9','d'), card('8','d')],
      dealer: [card('2','h'), card('5','c')],
      comm:   [card('7','d'), card('6','d'), card('5','d'), card('Q','h'), card('3','c')] },
  ],
  rSpin: 0,
};

// Splices override cards to the front of the shoe, preserving remaining cards in order.
function _applyBjShoeOverride(shoe, cards) {
  if (!cards || !cards.length) return shoe;
  const pool = [...shoe];
  for (const oc of cards) {
    const i = pool.findIndex(c => c.r === oc.r && c.s === oc.s);
    if (i !== -1) pool.splice(i, 1);
  }
  return [...cards, ...pool];
}

// Places override hands at their fixed offsets in the UTH deck (9 cards per hand).
function _applyUthDeckOverride(deck, hands) {
  if (!hands || !hands.length) return deck;
  const placed = new Map();
  const pool = [...deck];
  for (let h = 0; h < 3; h++) {
    const spec = hands[h];
    if (!spec) continue;
    const off = h * 9;
    const slots = [
      ...(spec.hole   || []).slice(0, 2),
      ...(spec.dealer || []).slice(0, 2),
      ...(spec.comm   || []).slice(0, 5),
    ];
    for (let i = 0; i < slots.length; i++) {
      if (!slots[i]) continue;
      placed.set(off + i, slots[i]);
      const pi = pool.findIndex(c => c.r === slots[i].r && c.s === slots[i].s);
      if (pi !== -1) pool.splice(pi, 1);
    }
  }
  const newDeck = [];
  let pi = 0;
  for (let i = 0; i < 52; i++) newDeck.push(placed.has(i) ? placed.get(i) : pool[pi++]);
  return newDeck;
}

// Two spare decks at the end of the blackjack shoe, for the rare player who splits enough to run
// out. They use a separate random sequence, so they don't change anyone's normal cards.
function _extendBjShoe(seed){
  const rng2=mkRng((seed^0x9e3779b9)>>>0);
  return shuffle(buildDeck(),rng2).concat(shuffle(buildDeck(),rng2));
}

// Builds every card for the day from its seed. PURE: changes nothing outside itself.
// Never reorder these steps: blackjack shoe, poker decks, Hold'em deck, then Ladder cards. They
// share one random sequence, so moving or adding a draw changes everything after it.
//
// Each blackjack hand starts at its own spot in the shoe, so splitting or hitting in one hand
// doesn't change the next. The shoe has 208 cards, which is far more than three hands can use.
//
// Days before BJ_SEGMENT_CUTOVER were dealt from one continuous shoe. For those bjSegStart returns
// null and callers keep dealing where they left off, so archive days still play as they did.
const BJ_SEGMENT_CUTOVER = 20260620; // first Phoenix day (YYYYMMDD) dealt in per-hand segments
function bjSegStart(shoeLen, hand, seed){
  if(seed < BJ_SEGMENT_CUTOVER) return null;        // pre-cutover stays continuous (see note above)
  return hand * Math.floor(shoeLen / 3);
}

function buildDeal(seed){
  const rng=mkRng(seed);
  const shoe=[];for(let i=0;i<2;i++)shoe.push(...buildDeck());
  const bjShoe=shuffle(shoe,rng).concat(_extendBjShoe(seed)); // base 104 + no-run-dry tail
  // A fresh deck for each 5 Card Poker hand. Keep these shuffles even though the game isn't live,
  // because they are part of the shared random sequence.
  const pokerDecks=Array.from({length:3},()=>shuffle(buildDeck(),rng));
  const uthDeck=shuffle(buildDeck(),rng);
  // The Ladder's 8 cards. This must stay the last random draw.
  const ladderCards=shuffle(buildDeck(),rng).slice(0,8);
  return{bjShoe,pokerDecks,uthDeck,ladderCards,rSpinOverride:null};
}

// Builds the day's cards, then applies any test cards. Test cards only replace ones in the main
// 104.
function genDeal(){
  const seed=getRngSeed();
  const deal=buildDeal(seed);
  let bjShoe=deal.bjShoe.slice(0,104);          // base 104, overrides apply here only
  const tail=deal.bjShoe.slice(104);            // no-run-dry tail, re-appended after overrides
  let uthDeck=deal.uthDeck;
  const pokerDecks=deal.pokerDecks, ladderCards=deal.ladderCards;
  let rSpinOverride=null;

  if(_testActive()){
    const ov=TEST_CARD_OVERRIDE;
    bjShoe = _applyBjShoeOverride(bjShoe, ov.bjShoe);
    uthDeck = _applyUthDeckOverride(uthDeck, ov.uthHands);
    if(ov.rSpin!=null)rSpinOverride=ov.rSpin;
  }

  if(ENABLE_CARD_SEEDING){
    const CARD_SEED_OVERRIDE = {
      bjShoe: [
        card('A','s'), card('J','s'), card('K','d'), card('5','c'),
        card('J','s'), card('A','d'), card('2','d'), card('9','c'),
        card('10','s'), card('10','h'), card('Q','d'), card('2','c'),
      ],
      uthHands: [
        { hole:   [card('A','s'), card('K','s')],
          dealer: [card('2','h'), card('7','d')],
          comm:   [card('Q','s'), card('J','s'), card('10','s'), card('3','c'), card('6','d')] },
        null,
        null,
      ],
      rSpin: null,
    };
    bjShoe = _applyBjShoeOverride(bjShoe, CARD_SEED_OVERRIDE.bjShoe);
    uthDeck = _applyUthDeckOverride(uthDeck, CARD_SEED_OVERRIDE.uthHands);
    if(CARD_SEED_OVERRIDE.rSpin != null) rSpinOverride=CARD_SEED_OVERRIDE.rSpin;
  }

  // Add the spare decks after any test cards, so test cards only change the main 104.
  bjShoe=bjShoe.concat(tail);
  return{bjShoe,pokerDecks,uthDeck,ladderCards,rSpinOverride};
}
// DEAL is generated once at page load: the same cards for everyone on the same calendar day.
const DEAL=genDeal();
