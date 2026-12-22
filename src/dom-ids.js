// ─── ELEMENT IDS ────────────────────────────────────────────────────────────
// IDs of elements that get updated during a hand. The code that draws an element and the code that
// updates it both use these names, so renaming one here changes both. IDs used only for styling
// stay in the HTML.
const DOM = Object.freeze({
  // Shared bet / header controls (ui.js render → patchBetUI / flow.js)
  dealBtn:          'db',           // primary action button on every bet screen (Deal · Climb · Final Spin)
  betVal:           'bv',           // live bet amount in the bet inlay
  allInBtn:         'ai',           // all-in button
  chipBadge:        'chip-badge',   // chip total in the status bar
  hdrSub:           'hdr-sub',      // header subtitle slot

  // Blackjack
  bjPlayerHand:     'bj-player-hand',
  bjPlayerVal:      'bj-player-val',
  bjActiveHand:     'bj-active-hand',
  bjActiveVal:      'bj-active-val',
  bjDealerSection:  'bj-dealer-section',
  bjActBtns:        'bj-act-btns',
  peekBtnWrap:      'peek-btn-wrap',

  // Ultimate Texas Hold'em
  uthDealerSec:     'uth-dealer-sec',
  uthDealerHand:    'uth-dealer-hand',
  uthCommunityHand: 'uth-community-hand',
  uthPrivSlot:      'uth-priv-slot',
  uthSummary:       'uth-summary',
  uthBetInlay:      'uth-bet-inlay',
  uthPtable:        'uth-ptable',
  uthPtHead:        'uth-pt-head',
  uthActionsUi:     'uth-actions-ui',
  uthDotsContainer: 'uth-dots-container',
  ttBtnWrap:        'tt-btn-wrap',

  // Roulette
  rouletteWheel:    'rwheel',
  rouletteSelBox:   'r-sel-box',
  rouletteBetsZone: 'r-bets-zone',
  placeBetBtn:      'pb-add',

  // The Ladder (six surgically-patched zones: see ladder.js _ladAfterAction)
  ladHead:  'lad-head',
  ladStrip: 'lad-strip',
  ladRead:  'lad-read',
  ladCards: 'lad-cards',
  ladMsg:   'lad-msg',
  ladAct:   'lad-act',

  // 5 Card Poker: a prefix, used as `${DOM.pkHoldWrap}${i}` for the i-th hold-card wrapper
  pkHoldWrap: 'pk-hw-',
});
