// 
// GAMBDLE RUN MODIFIERS CONFIGURATION
// 
// HOW IT WORKS:
// - Every day automatically gets a modifier via CYCLE_ORDER (cycling by day number).
// - To override a specific date, add an entry to DAILY_MODIFIERS (YYYYMMDD key).
//   Use a PRESET_MODIFIERS key string, or a full object for a one-off rule.
// - Dev override: devApplyMod() stores to localStorage, reloads; cleared on load.
// 
// AVAILABLE MODIFIER KEYS:
// - bj_payout: 2.0          BJ payout multiplier (default 1.5)
// - bj_dealer_stand: 15     Dealer stands on this value instead of 17
// - bj_double_bonus: true   Successful double-downs pay 2× profit
// - bj_first_ace: true      Player's first card each BJ hand is always an Ace
// - bj_wild_split: true     Any two cards can be split (max 4 hands); split wins pay 2×
// - bj_two_hands: true      BJ: dealt two starting hands each hand; pick one to play (naturals auto-pick). Fresh deck per hand
// - bj_safe_hit: true       BJ: your first hit each hand (and each split hand) can't bust; swaps in the nearest safe card
// - min_chips: 50           Minimum chip requirement
// - chip_div: 100           Show chips at 1/100 scale (a 10-chip stack that scores ×100); display-only,
//                           the internal balance/score/leaderboard stay full-scale. Pair with min_chips: 100.
// - peek: 3                 Number of free dealer hole-card peeks per day (one per hand)
// - comeback: true          Below starting chips (1000)? Wins pay 2×
// - uth_blind_boost: 2.0    Blind bonus payouts multiplier
// - uth_blind_extended: true Blind pays on two pair and three of a kind
// - uth_double_play: true   Raising pays 2:1 instead of 1:1
// - uth_hard_qualify: true  Dealer needs two pair or better to qualify
// - uth_pocket_aces: true   Player hole cards are AA every round (fresh deck each hand)
// - uth_river_monster: true Hold'em: the river card is dealt face-up before the bet
// - uth_time_travel: true   Hold'em: once/day, re-deal the flop or the turn+river
// - uth_three_hole: true    Hold'em: player gets a 3rd hole card; best 5 of 8 plays (dealer keeps 2)
// - uth_sixth_card: true    Hold'em: a private 6th community card (only you use it) flips with the river; best 5 of 8 plays
// - uth_suited_conn: true   Hold'em: your hole cards are forced to a suited connector (lower card 7+), varying per hand
// - all_in_or_skip: true    Each hand/spin: go all in or skip. Wins pay 2×
// - r_double_ball: true     Two balls spin; a bet wins if either ball lands on it
// - r_payout_mult: 2.0      All roulette wins pay this multiple
// - r_number_pay: 50        Straight number bets pay this (default 35)
// - r_hot_number: 16        The straight-up pocket that gets the hot-pocket boost (0 = Hot Zero, 16 = Sweet Sixteen)
// - r_hot_boost: 10         Likelihood multiplier for r_hot_number vs a fair wheel : 10 ⇒ it lands 10× its normal 1/37 (≈27%)
// - r_color_double: true    Red and Black bets pay 2:1
// - r_color_boost: 66       Player's single Red/Black bet wins this % of the time (dynamic to whichever
//                           color they pick); a non-color bet spins fair. Pair with r_max_bets: 1.
// - r_force_group: '1_12'   Winning pocket is guaranteed to fall in this R_GROUP_INFO group (one of
//                           '1_12'/'13_24'/'25_36'/'1_18'/'19_36'/'even'/'odd'/'red'/'black')
// - r_max_bets: 3           Max roulette bets per spin (default 6)
// - r_respin: true          After spin, choose to keep the result or re-spin once
// - ladder_free: 250        The Ladder bonus round after roulette; free house-money entry of
//                           this many chips (crash costs nothing, cash out keeps the full pot)
// - safety_net: 250         Going bust in Blackjack or Hold'em gives this many chips back, once a day
// - suit_bonus: '♠'         Wins pay 25% more for each card of this suit in the player's hand
//                           (Hold'em: hole cards only). Roulette is unaffected.
// - more: '...'             Extra explanation, shown when the player clicks the modifier banner
// - choices: [k1,k2,k3]     Player's Choice: offer these 3 preset keys; the player picks one
//                           before the run and it becomes the active modifier for the day.

const PRESET_MODIFIERS = {
  // Blackjack
  double_pay:      { type: 'bj',      title: "Blackjack Bonus",      desc: "Blackjacks pay 3:1 instead of 3:2",              bj_payout: 3.0,                              devNote: '' },
  easy_dealer:     { type: 'bj',      title: "Easy Dealer",          desc: "Blackjack: Dealer stands on 15 instead of 17",   bj_dealer_stand: 15,                         devNote: '' },
  bj_double_bonus: { type: 'bj',      title: "Quadruple Down",       desc: "Blackjack: Successful double downs pay 2x profit", bj_double_bonus: true,                     devNote: '' },
  high_stakes:     { type: 'bj',      title: "High Stakes",          desc: "Blackjack: Minimum chips requirement is 100",     min_chips: 100,                              devNote: '' },
  bj_first_ace:    { type: 'bj',      title: "Ace Up Your Sleeve",   desc: "Blackjack: Your first card each hand is always an Ace", bj_first_ace: true,                  devNote: 'Yall were losing way too much so I had to throw you a bone' },
  bj_wild_split:   { type: 'bj',      title: "Big Splitter",          desc: "Blackjack: Split any two cards. Split wins pay double.", bj_wild_split: true,                 devNote: 'Someone should do the math on how often you should split here. It\'s a very interesting problem' },
  bj_two_hands:    { type: 'bj',      title: "Double Vision",        desc: "Blackjack: Dealt two hands each round. Pick one to play.", bj_two_hands: true,                devNote: 'You see both starting hands and the dealer upcard, then keep one. A natural blackjack is picked for you.' },
  bj_safe_hit:     { type: 'bj',      title: "Soft Landing",         desc: "Blackjack: Your first hit each hand won't bust you.",   bj_safe_hit: true,                    devNote: 'If your first hit would bust, you draw the nearest card that keeps you at 21 or under. Doubles are not protected.' },
  // UTH
  uth_blind_boost:    { type: 'uth',  title: "Big Blind",            desc: "Hold'em: Blind payouts are doubled",              uth_blind_boost: 2.0,                        devNote: '' },
  uth_blind_extended: { type: 'uth',  title: "Loose Blind",          desc: "Hold'em: Blind pays on two pair and up",          uth_blind_extended: true,                    devNote: '' },
  uth_double_play:    { type: 'uth',  title: "Raise the Roof",       desc: "Hold'em: Raises pay double",                     uth_double_play: true,                       devNote: '' },
  uth_hard_qualify:   { type: 'uth',  title: "Tough Table",          desc: "Hold'em: Dealer needs two pair or better to win", uth_hard_qualify: true,                      devNote: '' },
  uth_pocket_aces:    { type: 'uth',  title: "Pocket Aces",          desc: "Hold'em: Your hole cards are Aces every round",   uth_pocket_aces: true,                       devNote: 'Yall were losing way too much so I had to throw you a bone' },
  uth_river_monster:  { type: 'uth',  title: "River Monster",        desc: "Hold'em: River card revealed immediately after you bet", uth_river_monster: true,              devNote: '' },
  uth_time_travel:    { type: 'uth',  title: "Time Travel",          desc: "Hold'em: Re-deal the flop or turn+river once today", uth_time_travel: true,                    devNote: '' },
  uth_three_hole:     { type: 'uth',  title: "Triple Threat",        desc: "Hold'em: You get 3 hole cards instead of 2",      uth_three_hole: true,                        devNote: 'Your best 5 of 8 cards play. The dealer still only gets 2.' },
  uth_sixth_card:     { type: 'uth',  title: "Sixth Sense",          desc: "Hold'em: Get a 6th card only you can use", uth_sixth_card: true,  devNote: 'Your best 5 of 8 cards play. You bet the hand blind to it, then it flips face up with the river.' },
  uth_suited_conn:    { type: 'uth',  title: "Suited Up",            desc: "Hold'em: Your hole cards are always suited connectors, 7 or higher", uth_suited_conn: true,              devNote: 'Each hand gets a different suited connector (lower card 7+), the same sequence for everyone.' },
  // Cross-game
  peek:            { type: 'cross',   title: "Dealer Peek",          desc: "Blackjack & Hold'em: 3 total peeks at a dealer card",  peek: 3,                                     devNote: '' },
  comeback:        { type: 'cross',   title: "Comeback",             desc: "Wins pay 2x if you are below 1000 chips",         comeback: true,                              devNote: '' },
  all_in_or_skip:  { type: 'cross',   title: "Martingale",           desc: "All wins are doubled. You can only go all in.",   all_in_or_skip: true,                        devNote: '' },
  ladder_day:      { type: 'cross',   title: "The Ladder",           desc: "Bonus game after roulette with a free entry", ladder_free: 250, devNote: 'Hi-lo streak climb, shared sequence for everyone. Crash costs nothing, cash out keeps the full pot.' },
  safety_net:      { type: 'cross',   title: "Safety Net",           desc: "Go bust before roulette and get 250 chips back, once.", more: "It pays out after a Blackjack or Hold'em hand that leaves you with nothing. If you go bust again you can still borrow.", safety_net: 250, devNote: '' },
  // Lucky suits: one modifier per suit.
  lucky_spades:    { type: 'cross',   title: "Lucky Spades",          desc: "Wins pay 25% more for each ♠ you hold", more: "Every ♠ in your Blackjack hand counts. In Hold'em only your two hole cards count. Roulette pays as normal.", suit_bonus: '♠', devNote: '' },
  lucky_hearts:    { type: 'cross',   title: "Lucky Hearts",          desc: "Wins pay 25% more for each ♥ you hold", more: "Every ♥ in your Blackjack hand counts. In Hold'em only your two hole cards count. Roulette pays as normal.", suit_bonus: '♥', devNote: '' },
  lucky_diamonds:  { type: 'cross',   title: "Lucky Diamonds",        desc: "Wins pay 25% more for each ♦ you hold", more: "Every ♦ in your Blackjack hand counts. In Hold'em only your two hole cards count. Roulette pays as normal.", suit_bonus: '♦', devNote: '' },
  lucky_clubs:     { type: 'cross',   title: "Lucky Clubs",           desc: "Wins pay 25% more for each ♣ you hold", more: "Every ♣ in your Blackjack hand counts. In Hold'em only your two hole cards count. Roulette pays as normal.", suit_bonus: '♣', devNote: '' },
  // No longer used for new days: with only 10 chips on screen, a loan wasn't enough to bet in
  // Hold'em. Kept because two past days used it.
  pocket_change:   { type: 'cross',   title: "Pocket Change",        desc: "Play with just 10 chips. Your final score is multiplied by 100.", chip_div: 100, min_chips: 100, devNote: 'Your chips wear the grey 10-chip look but each is worth 1. Internal balance/score/integrity all stay full-scale, so only the readouts shrink.' },
  // Player's Choice: the player picks one of three modifiers before starting. Each version offers a
  // different three, either one per game or all for the same game. `choices` must be exactly three
  // real modifiers, which is checked at the bottom of this file.
  players_choice:        { type: 'choice', title: "Player's Choice",   desc: "Pick one of three modifiers to play today",               choices: ['bj_first_ace', 'uth_pocket_aces', 'r_hot_zero'],         devNote: 'Same three options for everyone.' },
  players_choice_payout: { type: 'choice', title: "Big Spender",       desc: "Pick one of three payout boosts to play today",           choices: ['double_pay', 'uth_double_play', 'r_double_all'],         devNote: '' },
  players_choice_wild:   { type: 'choice', title: "Wild Card",         desc: "Pick one of three high-variance modifiers to play today", choices: ['bj_wild_split', 'uth_three_hole', 'r_double_ball'],      devNote: '' },
  players_choice_bj:     { type: 'choice', title: "House Rules",       desc: "Blackjack: pick one of three blackjack modifiers today",  choices: ['bj_first_ace', 'easy_dealer', 'bj_wild_split'],          devNote: '' },
  players_choice_uth:    { type: 'choice', title: "Hold'em Pick",      desc: "Hold'em: pick one of three Hold'em modifiers today",      choices: ['uth_pocket_aces', 'uth_double_play', 'uth_time_travel'], devNote: '' },
  players_choice_roul:   { type: 'choice', title: "Croupier's Choice", desc: "Roulette: pick one of three roulette modifiers today",    choices: ['r_hot_zero', 'r_color_lock', 'r_double_ball'],           devNote: '' },
  // Roulette
  r_double_all:   { type: 'roulette', title: "Double Payout",        desc: "Roulette: All wins are doubled. One bet max.",    r_payout_mult: 2.0, r_max_bets: 1,          devNote: '' },
  r_double_ball:  { type: 'roulette', title: "Double Ball",          desc: "Roulette: Two balls spin. Win if either lands on your bet.", r_double_ball: true,             devNote: '' },
  r_hot_numbers:  { type: 'roulette', title: "Hot Numbers",          desc: "Roulette: Straight number bets pay 50:1",         r_number_pay: 50,                            devNote: '' },
  r_hot_zero:     { type: 'roulette', title: "Hot Zero",             desc: "Roulette: Zero is 10x more likely to hit",        r_hot_number: 0, r_hot_boost: 10,            devNote: 'Raises the chance of your number hitting from 2.7% to exactly 27%' },
  r_sweet_sixteen:{ type: 'roulette', title: "Sweet Sixteen",        desc: "Roulette: 16 is 10x more likely to hit",          r_hot_number: 16, r_hot_boost: 10,           devNote: 'Raises the chance of your number hitting from 2.7% to exactly 27%' },
  r_color_double: { type: 'roulette', title: "Color Bonus",          desc: "Roulette: Red/Black pay double. One bet max.", r_color_double: true, r_max_bets: 1,  devNote: '' },
  r_color_lock:   { type: 'roulette', title: "Wait, how?",           desc: "Roulette: Red/Black each win 2/3 of the time. One bet max.", r_color_boost: 66, r_max_bets: 1, devNote: 'Pick a color and it wins 66% instead of the usual 48.6%. Bet a number or anything else and the wheel plays fair.' },
  r_multi_bet:    { type: 'roulette', title: "Multi Bet",            desc: "Roulette: Place up to 10 bets",                   r_max_bets: 10,                              devNote: '' },
  r_respin:       { type: 'roulette', title: "Second Chance",        desc: "Roulette: One free re-spin",                      r_respin: true,                              devNote: '' },
  r_group_1_12:   { type: 'roulette', title: "Dozen I",              desc: "Roulette: Winning number will be from 1-12.",     r_force_group: '1_12',  r_max_bets: 3,      devNote: '' },
  r_group_13_24:  { type: 'roulette', title: "Dozen II",             desc: "Roulette: Winning number will be from 13-24.",    r_force_group: '13_24', r_max_bets: 3,      devNote: '' },
  r_group_25_36:  { type: 'roulette', title: "Dozen III",            desc: "Roulette: Winning number will be from 25-36.",    r_force_group: '25_36', r_max_bets: 3,      devNote: '' },
  r_group_1_18:   { type: 'roulette', title: "Low Numbers",          desc: "Roulette: Winning number will be from 1-18.",     r_force_group: '1_18',  r_max_bets: 3,      devNote: '' },
  r_group_19_36:  { type: 'roulette', title: "High Numbers",         desc: "Roulette: Winning number will be from 19-36.",    r_force_group: '19_36', r_max_bets: 3,      devNote: '' },
  r_group_even:   { type: 'roulette', title: "Even Money",           desc: "Roulette: Winning number will be even.",          r_force_group: 'even',  r_max_bets: 3,      devNote: '' },
  r_group_odd:    { type: 'roulette', title: "Odd One Out",          desc: "Roulette: Winning number will be odd.",           r_force_group: 'odd',   r_max_bets: 3,      devNote: '' },
  r_group_red:    { type: 'roulette', title: "Seeing Red",           desc: "Roulette: Winning number will be red.",           r_force_group: 'red',   r_max_bets: 3,      devNote: '' },
  r_group_black:  { type: 'roulette', title: "In the Black",         desc: "Roulette: Winning number will be black.",         r_force_group: 'black', r_max_bets: 3,      devNote: '' },
};

//
// The repeating order of daily modifiers, starting on day CYCLE_FROM. The tests check two rules:
//   1. Never two roulette days in a row.
//   2. Any other two days in a row must be for different games.
// Player's Choice counts as its own kind. 17 of the 43 days are roulette.
//
// To change the order, or add to it: copy the list below into OLD_CYCLES with the last day it was used
// (today), set CYCLE_FROM to tomorrow, then edit it. That way past days in the archive, and the
// server's check of their scores, keep the modifier they were played with.
const CYCLE_FROM = 233; // Dec 23, 2026
const CYCLE_ORDER = [
  'r_double_ball',         // 1  · roulette (Double Ball)
  'players_choice_bj',     // 2  · choice (House Rules)
  'safety_net',            // 3  · cross (Safety Net)
  'r_group_13_24',         // 4  · roulette (Dozen II)
  'players_choice_roul',   // 5  · choice (Croupier's Choice)
  'ladder_day',            // 6  · cross (The Ladder)
  'r_color_double',        // 7  · roulette (Color Bonus)
  'uth_three_hole',        // 8  · uth (Triple Threat)
  'r_group_25_36',         // 9  · roulette (Dozen III)
  'bj_first_ace',          // 10 · bj (Ace Up Your Sleeve)
  'r_sweet_sixteen',       // 11 · roulette (Sweet Sixteen)
  'lucky_spades',          // 12 · cross (Lucky Spades)
  'players_choice_uth',    // 13 · choice (Hold'em Pick)
  'r_group_1_18',          // 14 · roulette (Low Numbers)
  'uth_sixth_card',        // 15 · uth (Sixth Sense)
  'bj_two_hands',          // 16 · bj (Double Vision)
  'r_group_even',          // 17 · roulette (Even Money)
  'double_pay',            // 18 · bj (Blackjack Bonus)
  'r_double_all',          // 19 · roulette (Double Payout)
  'lucky_hearts',          // 20 · cross (Lucky Hearts)
  'uth_time_travel',       // 21 · uth (Time Travel)
  'r_group_19_36',         // 22 · roulette (High Numbers)
  'easy_dealer',           // 23 · bj (Easy Dealer)
  'r_group_red',           // 24 · roulette (Seeing Red)
  'players_choice',        // 25 · choice (Player's Choice)
  'peek',                  // 26 · cross (Dealer Peek)
  'r_hot_zero',            // 27 · roulette (Hot Zero)
  'uth_pocket_aces',       // 28 · uth (Pocket Aces)
  'r_group_odd',           // 29 · roulette (Odd One Out)
  'lucky_clubs',           // 30 · cross (Lucky Clubs)
  'bj_wild_split',         // 31 · bj (Big Splitter)
  'r_respin',              // 32 · roulette (Second Chance)
  'players_choice_payout', // 33 · choice (Big Spender)
  'r_group_black',         // 34 · roulette (In the Black)
  'uth_suited_conn',       // 35 · uth (Suited Up)
  'bj_safe_hit',           // 36 · bj (Soft Landing)
  'r_color_lock',          // 37 · roulette (Wait, how?)
  'lucky_diamonds',        // 38 · cross (Lucky Diamonds)
  'players_choice_wild',   // 39 · choice (Wild Card)
  'r_hot_numbers',         // 40 · roulette (Hot Numbers)
  'uth_river_monster',     // 41 · uth (River Monster)
  'r_group_1_12',          // 42 · roulette (Dozen I)
  'bj_double_bonus',       // 43 · bj (Quadruple Down)
];
// Orders used before, oldest first. Each repeats from day `from` up to and including day `to`.
const OLD_CYCLES = [
  { from: 1, to: 232, order: [
    'r_hot_numbers', 'uth_river_monster', 'r_group_1_12', 'bj_double_bonus', 'r_double_ball',
    'players_choice_bj', 'r_group_13_24', 'players_choice_roul', 'ladder_day', 'r_color_double',
    'uth_three_hole', 'r_group_25_36', 'bj_first_ace', 'r_sweet_sixteen', 'players_choice_uth', 'r_group_1_18',
    'uth_sixth_card', 'bj_two_hands', 'r_group_even', 'double_pay', 'r_double_all', 'uth_time_travel',
    'r_group_19_36', 'easy_dealer', 'r_group_red', 'players_choice', 'peek', 'r_hot_zero', 'uth_pocket_aces',
    'r_group_odd', 'bj_wild_split', 'r_respin', 'players_choice_payout', 'r_group_black', 'uth_suited_conn',
    'bj_safe_hit', 'r_color_lock', 'players_choice_wild',
  ] },
];
// The modifier key a day gets from the repeating order, before any date in DAILY_MODIFIERS.
function cycledModKey(dayNum) {
  const { from, order } = OLD_CYCLES.find(c => dayNum <= c.to) || { from: CYCLE_FROM, order: CYCLE_ORDER };
  const n = order.length;
  return order[((dayNum - from) % n + n) % n];
}

// 
// Date-specific overrides (YYYYMMDD). These take priority over CYCLE_ORDER.
// Use a preset key string or a full modifier object for one-off rules.
const DAILY_MODIFIERS = {
  // ── Historical days (frozen so future CYCLE_ORDER edits don't alter archives) ──
  20260505: 'r_hot_numbers',      // Day 1
  20260506: 'double_pay',         // Day 2
  20260507: 'r_color_double',     // Day 3
  20260508: 'uth_blind_boost',    // Day 4
  20260509: 'r_multi_bet',        // Day 5
  20260510: 'comeback',           // Day 6
  20260511: 'r_double_all',       // Day 7
  20260512: 'easy_dealer',        // Day 8
  20260513: 'r_hot_zero',         // Day 9
  20260514: 'uth_hard_qualify',   // Day 10
  20260515: 'r_group_1_12',       // Day 11
  20260516: 'peek',               // Day 12
  20260517: 'r_group_13_24',      // Day 13
  20260518: 'bj_double_bonus',    // Day 14
  20260519: 'r_group_25_36',      // Day 15
  20260520: 'uth_blind_extended', // Day 16
  20260521: 'r_group_1_18',       // Day 17
  20260522: 'high_stakes',        // Day 18
  20260523: 'r_group_19_36',      // Day 19
  20260524: 'bj_double_bonus',    // Day 20 
  20260525: 'r_respin',           // Day 21
  20260526: 'r_group_1_12',       // Day 22 
  20260527: 'easy_dealer',        // Day 23 
  20260528: 'uth_pocket_aces',    // Day 24
  20260529: 'bj_first_ace',       // Day 25
  20260530: 'r_hot_zero',         // Day 26
  20260531: 'bj_wild_split',      // Day 27
  20260601: 'peek',               // Day 28
  20260602: 'r_double_ball',      // Day 29
  20260603: 'uth_time_travel',    // Day 30
  20260604: 'r_sweet_sixteen',    // Day 31 (overridden for the Sweet Sixteen launch)
  20260605: 'uth_river_monster',  // Day 32
  // Days 33-37 frozen at their pre-Ladder cycle values: appending ladder_day grew the
  // rotation 26 → 27, which would otherwise re-map these unpinned past days in archives.
  20260606: 'r_double_all',        // Day 33
  20260607: 'easy_dealer',         // Day 34
  20260608: 'r_hot_zero',          // Day 35
  20260609: 'uth_time_travel',     // Day 36
  20260610: 'r_group_1_12',        // Day 37
  20260611: 'players_choice',      // Day 38: launch of Player's Choice (same trio every day)
  20260612: 'uth_three_hole',      // Day 39: launch of Triple Threat (3 hole cards)
  20260613: 'r_color_lock',        // Day 40: launch of Loaded Colors (chosen color wins 66%)
  20260614: 'ladder_day',          // Day 41: launch of The Ladder (free 250 hi-lo climb after roulette)
  20260615: 'r_group_25_36',       // Day 42: frozen at its pre-reorder cycle value before the v1.51 CYCLE_ORDER reshuffle
  20260616: 'r_double_ball',       // Day 43
  // Jun 17-24: four roulette days alternating with four new modifiers.
  20260617: 'uth_sixth_card',        // Day 44: Sixth Sense (UTH: private 6th community card)
  20260618: 'r_group_even',          // Day 45:
  20260619: 'bj_safe_hit',         // Day 45: Soft Landing (BJ: first hit can't bust)
  20260620: 'r_group_odd',         // Day 46: Odd One Out (roulette force-group)
  20260621: 'uth_suited_conn',     // Day 47: Suited Up (UTH: forced suited connectors)
  20260622: 'r_group_red',         // Day 48: Seeing Red (roulette force-group)
  20260623: 'bj_two_hands',        // Day 49: Double Vision (BJ: pick one of two hands)
  20260624: 'r_group_black',       // Day 50: In the Black (roulette force-group)
  20260701: 'r_respin',            // Day 58: Second Chance (swapped in for the cycled Pocket Change)
  // ── Pocket Change's only two played days, pinned when it was retired from CYCLE_ORDER so their
  //    archives (and the server replay of their scores) still resolve the mod they were played under.
  20260808: 'pocket_change',       // Day 96
  20260915: 'pocket_change',       // Day 134 (live when the retirement shipped)
};

//
// Use different cards on a given date. Only the cards change, not the modifier or the save.
// Example: 20260528: 20260601 gives May 28 the cards from June 1.
const DAILY_SEED_OVERRIDES = {
  // 20260528: 20260601,
  20260609: 20260103,
  20260614: 20260104,
  20260615: 20250422,
  20260616: 20250425,
  20260617: 20250426,
  // 2026-07-01 seed-check sweep: these 7 days scored 4+/6 combined guaranteed losses (UTH showdown +
  // BJ basic-strategy) under their assigned mod; remapped to 2019 decks that score 0-1/6 instead.
  20260708: 20190111, // was 6/6 (Dealer Peek)
  20260709: 20190114, // was 4/6 (Hot Zero)
  20260714: 20190126, // was 4/6 (Big Spender)
  20260715: 20190215, // was 4/6 (In the Black)
  20260718: 20190218, // was 4/6 (Wait, how?)
  20260721: 20190222, // was 4/6 (River Monster)
  20260722: 20190224, // was 4/6 (Dozen I)
  // Written by `npm run reroll:seeds`, which replaces days where 4 or more of the 6 hands can't be
  // won. Don't edit between the two marker lines.
  // reroll-seeds:begin
  20260928: 91835342, // was 4/6 (Big Spender)
  20260930: 91067294, // was 4/6 (Suited Up)
  20261005: 91920262, // was 4/6 (River Monster)
  20261007: 97941552, // was 4/6 (Quadruple Down)
  20261008: 99448618, // was 5/6 (Double Ball)
  20261023: 91974999, // was 4/6 (Blackjack Bonus)
  20261029: 96247678, // was 4/6 (Player's Choice)
  20261031: 91200424, // was 5/6 (Hot Zero)
  20261103: 98858613, // was 4/6 (Big Splitter)
  20261111: 99542421, // was 4/6 (Hot Numbers)
  20261112: 97861497, // was 4/6 (River Monster)
  20261114: 97044116, // was 4/6 (Quadruple Down)
  20261115: 97646563, // was 4/6 (Double Ball)
  20261118: 92585427, // was 4/6 (Croupier's Choice)
  20261126: 91798392, // was 4/6 (Low Numbers)
  20261128: 90011464, // was 4/6 (Double Vision)
  20261204: 98125524, // was 4/6 (Easy Dealer)
  20261205: 90057210, // was 4/6 (Seeing Red)
  20261206: 99288356, // was 5/6 (Player's Choice)
  20261207: 94081703, // was 4/6 (Dealer Peek)
  20261210: 96596705, // was 4/6 (Odd One Out)
  20261212: 95494447, // was 5/6 (Second Chance)
  20261220: 97363589, // was 4/6 (River Monster)
  20261223: 90828715, // was 4/6 (Double Ball)
  20261226: 91660835, // was 4/6 (Croupier's Choice)
  20270109: 96434063, // was 4/6 (Time Travel)
  20270110: 93860950, // was 4/6 (High Numbers)
  20270111: 91999351, // was 4/6 (Easy Dealer)
  20270117: 99533229, // was 5/6 (Odd One Out)
  20270122: 92685615, // was 4/6 (Big Splitter)
  20270124: 92671981, // was 4/6 (Wait, how?)
  20270126: 93731091, // was 4/6 (Suited Up)
  20270129: 93761539, // was 5/6 (Quadruple Down)
  20270201: 93109338, // was 5/6 (Dozen II)
  20270202: 93224615, // was 4/6 (Croupier's Choice)
  20270203: 94988586, // was 5/6 (The Ladder)
  20270204: 91305571, // was 4/6 (Color Bonus)
  20270205: 98203867, // was 4/6 (House Rules)
  20270207: 96978363, // was 5/6 (Dozen II)
  20270209: 93840796, // was 4/6 (Hold'em Pick)
  20270211: 97864552, // was 5/6 (Sixth Sense)
  20270214: 95871076, // was 5/6 (Blackjack Bonus)
  20270216: 99416371, // was 4/6 (Time Travel)
  20270226: 90428208, // was 4/6 (Second Chance)
  20270228: 91917209, // was 4/6 (In the Black)
  20270304: 90562286, // was 4/6 (Wild Card)
  20270309: 91766388, // was 4/6 (Double Ball)
  20270310: 92952241, // was 5/6 (Suited Up)
  20270311: 99563446, // was 4/6 (Dozen II)
  20270316: 98698591, // was 4/6 (Dozen III)
  20270318: 91126834, // was 4/6 (Sweet Sixteen)
  20270322: 94563139, // was 5/6 (Dozen II)
  20270324: 98790082, // was 5/6 (Blackjack Bonus)
  20270325: 90437302, // was 5/6 (Double Payout)
  20270327: 96394132, // was 4/6 (High Numbers)
  20270328: 98318270, // was 4/6 (Easy Dealer)
  20270329: 90029676, // was 4/6 (Seeing Red)
  20270330: 99288035, // was 4/6 (Player's Choice)
  20270331: 97843667, // was 4/6 (Dealer Peek)
  20270401: 97342703, // was 5/6 (Hot Zero)
  20270403: 91750891, // was 4/6 (Odd One Out)
  20270405: 97216924, // was 4/6 (Second Chance)
  20270408: 90295954, // was 4/6 (Time Travel)
  20270410: 93621453, // was 5/6 (Wait, how?)
  20270411: 96017220, // was 4/6 (Wild Card)
  20270412: 99298773, // was 4/6 (Hot Numbers)
  20270416: 92212681, // was 4/6 (Double Ball)
  20270417: 98091211, // was 4/6 (House Rules)
  20270419: 95682145, // was 5/6 (Croupier's Choice)
  20270421: 96153847, // was 4/6 (Color Bonus)
  20270422: 93064212, // was 4/6 (Triple Threat)
  20270427: 93758697, // was 4/6 (Low Numbers)
  20270503: 93281994, // was 4/6 (Time Travel)
  20270506: 99114504, // was 6/6 (Seeing Red)
  20270510: 97931319, // was 6/6 (Ace Up Your Sleeve)
  20270514: 96905743, // was 5/6 (Big Spender)
  20270522: 96609525, // was 4/6 (Dozen I)
  20270524: 93043949, // was 4/6 (Double Ball)
  20270525: 92243995, // was 4/6 (House Rules)
  20270530: 94795736, // was 4/6 (Triple Threat)
  20270531: 95095916, // was 5/6 (Dozen III)
  20270601: 99817581, // was 4/6 (Second Chance)
  20270603: 95685187, // was 4/6 (Hold'em Pick)
  20270604: 96274116, // was 4/6 (Suited Up)
  20270607: 98889619, // was 4/6 (Even Money)
  20270609: 94036814, // was 4/6 (Double Payout)
  20270610: 91642093, // was 4/6 (Time Travel)
  20270615: 98199403, // was 4/6 (Dealer Peek)
  20270617: 90712643, // was 5/6 (Croupier's Choice)
  20270618: 99169372, // was 4/6 (Odd One Out)
  20270623: 95479945, // was 4/6 (Sweet Sixteen)
  20270627: 92401752, // was 5/6 (Hot Numbers)
  20270629: 91689581, // was 4/6 (Dozen I)
  20270630: 92930207, // was 4/6 (Quadruple Down)
  20270709: 98667881, // was 4/6 (Ace Up Your Sleeve)
  20270710: 96105697, // was 4/6 (Sweet Sixteen)
  20270714: 94592381, // was 4/6 (Second Chance)
  20270715: 94189626, // was 4/6 (Even Money)
  20270716: 92375185, // was 4/6 (Blackjack Bonus)
  20270717: 96376582, // was 4/6 (Suited Up)
  20270718: 93159596, // was 4/6 (Time Travel)
  20270721: 92393262, // was 4/6 (Seeing Red)
  20270723: 99936653, // was 5/6 (Dealer Peek)
  20270725: 91235808, // was 4/6 (Pocket Aces)
  20270729: 93133373, // was 4/6 (Big Spender)
  20270802: 98085599, // was 4/6 (Wait, how?)
  20270805: 98687146, // was 5/6 (River Monster)
  20270806: 91626258, // was 4/6 (Dozen I)
  20270809: 94717882, // was 5/6 (House Rules)
  20270811: 91280346, // was 4/6 (Croupier's Choice)
  20270812: 97144958, // was 4/6 (The Ladder)
  20270815: 96253712, // was 4/6 (Dozen III)
  20270816: 92032289, // was 4/6 (High Numbers)
  20270819: 97763297, // was 4/6 (Low Numbers)
  20270822: 95730112, // was 4/6 (Even Money)
  20270829: 90959970, // was 4/6 (Player's Choice)
  20270831: 99761262, // was 4/6 (Hot Zero)
  20270901: 98501280, // was 4/6 (Lucky Diamonds)
  20270905: 92050864, // was 4/6 (Big Spender)
  20270906: 94374204, // was 4/6 (In the Black)
  20270907: 95997354, // was 4/6 (Double Ball)
  20270908: 97325680, // was 5/6 (Soft Landing)
  20270909: 94820395, // was 5/6 (Wait, how?)
  20270919: 99553533, // was 4/6 (The Ladder)
  20270922: 97807273, // was 4/6 (Double Vision)
  20270923: 95834743, // was 4/6 (Even Money)
  20270927: 97462317, // was 4/6 (Time Travel)
  20271007: 95745968, // was 4/6 (Big Splitter)
  20271023: 99439254, // was 4/6 (Dozen II)
  20271024: 91296626, // was 4/6 (Croupier's Choice)
  20271030: 94730407, // was 5/6 (Sweet Sixteen)
  20271106: 91930348, // was 4/6 (Blackjack Bonus)
  20271108: 95155203, // was 4/6 (Lucky Hearts)
  20271109: 94653230, // was 4/6 (Time Travel)
  20271110: 98090857, // was 5/6 (High Numbers)
  20271113: 92172940, // was 4/6 (Player's Choice)
  20271114: 99192473, // was 6/6 (Dealer Peek)
  20271120: 92655206, // was 4/6 (Second Chance)
  20271123: 95403380, // was 5/6 (Suited Up)
  20271126: 93361684, // was 4/6 (Lucky Diamonds)
  20271127: 96098573, // was 4/6 (Wild Card)
  20271202: 93132268, // was 4/6 (Double Ball)
  20271203: 97140319, // was 4/6 (House Rules)
  20271210: 95676061, // was 4/6 (Dozen III)
  20271212: 96282768, // was 4/6 (Sweet Sixteen)
  20271213: 92464680, // was 4/6 (Lucky Spades)
  20271215: 94562367, // was 4/6 (Low Numbers)
  20271218: 93854086, // was 4/6 (Even Money)
  20271221: 93749492, // was 4/6 (Lucky Hearts)
  // reroll-seeds:end
};

// Validate CYCLE_ORDER entries at load time
[...CYCLE_ORDER, ...OLD_CYCLES.flatMap(c => c.order)].forEach(k => {
  if (!PRESET_MODIFIERS[k]) throw new Error(`modifiers.js: unknown key in CYCLE_ORDER: "${k}"`);
});

// Validate Player's Choice presets: `choices` must list exactly 3 valid, non-choice preset keys
// (no nesting a Player's Choice inside another). Catches config typos at load instead of mid-run.
Object.entries(PRESET_MODIFIERS).forEach(([name, mod]) => {
  if (!mod.choices) return;
  if (!Array.isArray(mod.choices) || mod.choices.length !== 3)
    throw new Error(`modifiers.js: "${name}" must offer exactly 3 choices`);
  mod.choices.forEach(k => {
    const c = PRESET_MODIFIERS[k];
    if (!c) throw new Error(`modifiers.js: "${name}" offers unknown modifier "${k}"`);
    if (c.choices) throw new Error(`modifiers.js: "${name}" choice "${k}" cannot itself be a Player's Choice`);
  });
});

// ─── MODIFIER KEYS ──────────────────────────────────────────────────────────
// Every modifier key that exists, so a typo is caught instead of quietly doing nothing. Add new
// keys here.
//   type  'number', 'bool', or a list of allowed values
//   game  which game reads it
const MODIFIER_SCHEMA = {
  // Blackjack (src/bj.js bjRulesFor + card-forcing reads)
  bj_payout:        { type: 'number', game: 'bj' },
  bj_dealer_stand:  { type: 'number', game: 'bj' },
  bj_double_bonus:  { type: 'bool',   game: 'bj' },
  bj_first_ace:     { type: 'bool',   game: 'bj' },
  bj_wild_split:    { type: 'bool',   game: 'bj' },
  bj_two_hands:     { type: 'bool',   game: 'bj' },
  bj_safe_hit:      { type: 'bool',   game: 'bj' },
  // UTH (src/uth.js uthRulesFor + card-forcing reads)
  uth_blind_boost:    { type: 'number', game: 'uth' },
  uth_blind_extended: { type: 'bool',   game: 'uth' },
  uth_double_play:    { type: 'bool',   game: 'uth' },
  uth_hard_qualify:   { type: 'bool',   game: 'uth' },
  uth_pocket_aces:    { type: 'bool',   game: 'uth' },
  uth_river_monster:  { type: 'bool',   game: 'uth' },
  uth_time_travel:    { type: 'bool',   game: 'uth' },
  uth_three_hole:     { type: 'bool',   game: 'uth' },
  uth_sixth_card:     { type: 'bool',   game: 'uth' },
  uth_suited_conn:    { type: 'bool',   game: 'uth' },
  // Roulette (src/roulette.js spinModsFor / _evalBets / rAddBet)
  r_double_ball:  { type: 'bool',   game: 'roulette' },
  r_payout_mult:  { type: 'number', game: 'roulette' },
  r_number_pay:   { type: 'number', game: 'roulette' },
  r_hot_number:   { type: 'number', game: 'roulette' }, // 0 is a valid value (Hot Zero) · not falsy-skippable
  r_hot_boost:    { type: 'number', game: 'roulette' },
  r_color_double: { type: 'bool',   game: 'roulette' },
  r_color_boost:  { type: 'number', game: 'roulette' },
  r_force_group:  { type: ['1_12', '13_24', '25_36', '1_18', '19_36', 'even', 'odd', 'red', 'black'], game: 'roulette' },
  r_max_bets:     { type: 'number', game: 'roulette' },
  r_respin:       { type: 'bool',   game: 'roulette' },
  // Cross-game (src/core.js winMult/_effectiveBorrowAmount/isChipBusted/suitBoostFor/safetyNetPay, src/bj.js + src/uth.js peek, src/ladder.js)
  min_chips:     { type: 'number', game: 'cross' },
  chip_div:      { type: 'number', game: 'cross' },
  peek:          { type: 'number', game: 'cross' },
  comeback:      { type: 'bool',   game: 'cross' },
  all_in_or_skip:{ type: 'bool',   game: 'cross' },
  ladder_free:   { type: 'number', game: 'cross' },
  safety_net:    { type: 'number', game: 'cross' },
  suit_bonus:    { type: ['♠', '♥', '♦', '♣'], game: 'cross' },
};
// Preset meta fields that aren't gameplay keys: every preset carries some subset of these plus
// its MODIFIER_SCHEMA keys. Anything outside both sets is an unrecognized key (typo).
const _MODIFIER_META_KEYS = ['type', 'title', 'desc', 'more', 'devNote', 'choices'];

// Only run these checks in dev mode and tests. This file loads before core.js, so it can't use
// DEV_OVERRIDE.
const _modifiersStrict = () =>
  (typeof window !== 'undefined') &&
  (new URLSearchParams(window.location.search).get('dev') === 'true' || !!window.__GAMBDLE_TEST__);

// Checks one modifier for unknown keys and wrong value types. `label` is only used in the error
// message.
function _validateModifierShape(mod, label) {
  for (const k of Object.keys(mod)) {
    if (_MODIFIER_META_KEYS.includes(k)) continue;
    const schema = MODIFIER_SCHEMA[k];
    if (!schema) throw new Error(`modifiers.js: "${label}" has unrecognized key "${k}". Typo? Check MODIFIER_SCHEMA.`);
    const v = mod[k];
    if (schema.type === 'number') {
      if (typeof v !== 'number' || !Number.isFinite(v))
        throw new Error(`modifiers.js: "${label}.${k}" should be a finite number, got ${JSON.stringify(v)}`);
    } else if (schema.type === 'bool') {
      if (typeof v !== 'boolean')
        throw new Error(`modifiers.js: "${label}.${k}" should be a boolean, got ${JSON.stringify(v)}`);
    } else if (Array.isArray(schema.type)) {
      if (!schema.type.includes(v))
        throw new Error(`modifiers.js: "${label}.${k}" should be one of [${schema.type.join(', ')}], got ${JSON.stringify(v)}`);
    }
  }
}

// Checks every modifier against the list above, including old ones that are no longer used, because
// archive days still need them. A key that no modifier uses is fine.
if (_modifiersStrict()) {
  Object.entries(PRESET_MODIFIERS).forEach(([name, mod]) => {
    _validateModifierShape(mod, name);
    if (mod.choices) mod.choices.forEach(k => _validateModifierShape(PRESET_MODIFIERS[k], `${name} choice "${k}"`));
  });
  // Unused keys aren't reported, since they do no harm. To find them, search src/ for getMod('KEY')
  // and mod('KEY').
}
