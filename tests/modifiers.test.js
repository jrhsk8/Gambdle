// ─── CYCLE_ORDER integrity ────────────────────────────────────────────────────

describe('CYCLE_ORDER', () => {
  it('every key exists in PRESET_MODIFIERS', () => {
    for (const k of CYCLE_ORDER) {
      assert(k in PRESET_MODIFIERS, `CYCLE_ORDER key "${k}" not found in PRESET_MODIFIERS`);
    }
  });

  it('no duplicate keys', () => {
    const seen = new Set();
    for (const k of CYCLE_ORDER) {
      assert(!seen.has(k), `CYCLE_ORDER has duplicate key "${k}"`);
      seen.add(k);
    }
  });

  it('has at least one entry of each game type', () => {
    const types = new Set(CYCLE_ORDER.map(k => PRESET_MODIFIERS[k].type));
    assert(types.has('bj'), 'CYCLE_ORDER should include a bj modifier');
    assert(types.has('uth'), 'CYCLE_ORDER should include a uth modifier');
    assert(types.has('roulette'), 'CYCLE_ORDER should include a roulette modifier');
  });
});

// ─── DAILY_MODIFIERS integrity ────────────────────────────────────────────────

describe('DAILY_MODIFIERS', () => {
  it('string values reference valid PRESET_MODIFIERS keys', () => {
    for (const [date, val] of Object.entries(DAILY_MODIFIERS)) {
      if (typeof val === 'string') {
        assert(val in PRESET_MODIFIERS, `DAILY_MODIFIERS[${date}] = "${val}" not in PRESET_MODIFIERS`);
      }
    }
  });

  it('date keys are valid YYYYMMDD integers', () => {
    for (const date of Object.keys(DAILY_MODIFIERS)) {
      const n = parseInt(date, 10);
      assert(String(n) === date, `key "${date}" is not a plain integer`);
      const year = Math.floor(n / 10000);
      const month = Math.floor((n % 10000) / 100);
      const day = n % 100;
      assert(year >= 2026, `${date}: year ${year} is before 2026`);
      assert(month >= 1 && month <= 12, `${date}: invalid month ${month}`);
      assert(day >= 1 && day <= 31, `${date}: invalid day ${day}`);
    }
  });
});

// ─── CYCLE_ORDER alternation ───────────────────────────────────────────────────

describe('CYCLE_ORDER alternation', () => {
  const isR = k => PRESET_MODIFIERS[k].type === 'roulette';
  it('no two roulette days are ever adjacent (cyclic)', () => {
    for (let i = 0; i < CYCLE_ORDER.length; i++) {
      const a = CYCLE_ORDER[i], b = CYCLE_ORDER[(i + 1) % CYCLE_ORDER.length];
      assert(!(isR(a) && isR(b)), `roulette days adjacent at slot ${i + 1}: ${a} & ${b}`);
    }
  });
  it('adjacent non-roulette pairs are each a DIFFERENT gameplay type', () => {
    const N = CYCLE_ORDER.filter(k => !isR(k)).length;
    const R = CYCLE_ORDER.length - N;
    let pairs = 0;
    for (let i = 0; i < CYCLE_ORDER.length; i++) {
      const a = CYCLE_ORDER[i], b = CYCLE_ORDER[(i + 1) % CYCLE_ORDER.length];
      if (!isR(a) && !isR(b)) {
        pairs++;
        assert(PRESET_MODIFIERS[a].type !== PRESET_MODIFIERS[b].type,
          `same-type non-roulette days adjacent at slot ${i + 1}: ${a} & ${b}`);
      }
    }
    // With no two roulette days adjacent (prior test) and R < N, every roulette day is separated
    // by at least one non-roulette day, so non-roulette adjacencies are exactly N - R.
    assert(pairs === N - R, `expected exactly ${N - R} non-roulette adjacencies, got ${pairs}`);
  });
});

// ─── Pocket Change: modifier config ───────────────────────────────────────────

describe('Pocket Change — modifier config', () => {
  it('preset fields', () => {
    const m = PRESET_MODIFIERS.pocket_change;
    assert(m, 'pocket_change preset missing');
    assertEqual(m.type, 'cross', 'type');
    assertEqual(m.title, 'Pocket Change', 'title');
    assertEqual(m.chip_div, 100, 'chip_div');
    assertEqual(m.min_chips, 100, 'min_chips (drives borrow=1 + bust-below-1)');
    assert(!/—/.test(m.title + m.desc + m.devNote), 'no em dashes in player-facing copy');
  });
  it('retired from the cycle, with its two played days pinned so archives still resolve it', () => {
    assert(!CYCLE_ORDER.includes('pocket_change'), 'pocket_change removed from CYCLE_ORDER');
    assert(PRESET_MODIFIERS.pocket_change, 'preset retained for Archive replay + dev menu');
    assertEqual(DAILY_MODIFIERS[20260808], 'pocket_change', 'Day 96 pinned');
    assertEqual(DAILY_MODIFIERS[20260915], 'pocket_change', 'Day 134 pinned');
    assertEqual(cycledModKey(20), 'double_pay', 'its slot in the old order went to Blackjack Bonus');
    assertEqual(DAILY_MODIFIERS[20260617], 'uth_sixth_card', 'Jun 17 launches Sixth Sense, not Pocket Change');
  });
  it('Jun 15 (Day 42) frozen at its pre-reorder cycle value before the reshuffle', () => {
    assertEqual(DAILY_MODIFIERS[20260615], 'r_group_25_36', 'Day 42 freeze pin');
  });
});

// ─── New single-game mods + retirements: config ───────────────────────────────
// Sixth Sense / Suited Up (UTH) and Double Vision / Soft Landing (BJ) are in the cycle.
// Raise the Roof, Loose Blind, and Comeback are retired: removed from CYCLE_ORDER, but their
// presets stay so Archive replay and the dev menu can still show them. The Jun 17-24 showcase
// pins all 8 single-game mods to consecutive days.

describe('new single-game mods + retirements — config', () => {
  const NEW = [
    ['uth_sixth_card',  'Sixth Sense',   'uth', 'uth_sixth_card'],
    ['uth_suited_conn', 'Suited Up',     'uth', 'uth_suited_conn'],
    ['bj_two_hands',    'Double Vision', 'bj',  'bj_two_hands'],
    ['bj_safe_hit',     'Soft Landing',  'bj',  'bj_safe_hit'],
  ];
  for (const [key, title, type, flag] of NEW) {
    it(`${key}: preset fields + in cycle + no em dashes`, () => {
      const m = PRESET_MODIFIERS[key];
      assert(m, `${key} preset exists`);
      assertEqual(m.type, type, 'type');
      assertEqual(m.title, title, 'title');
      assertEqual(m[flag], true, `${flag} flag set`);
      assert(CYCLE_ORDER.includes(key), `${key} in CYCLE_ORDER`);
      assert(!/—/.test(m.title + m.desc + m.devNote), 'no em dashes in player-facing copy');
    });
  }
  it('cycle is 43 long with 17 roulette / 26 non-roulette', () => {
    assertEqual(CYCLE_ORDER.length, 43, 'cycle length');
    const r = CYCLE_ORDER.filter(k => PRESET_MODIFIERS[k].type === 'roulette').length;
    assertEqual(r, 17, 'roulette count');
    assertEqual(CYCLE_ORDER.length - r, 26, 'non-roulette count');
  });
  it('retires Raise the Roof, Loose Blind, and Comeback from the cycle but keeps their presets', () => {
    for (const k of ['uth_double_play', 'uth_blind_extended', 'comeback']) {
      assert(!CYCLE_ORDER.includes(k), `${k} removed from CYCLE_ORDER`);
      assert(PRESET_MODIFIERS[k], `${k} preset retained for Archive replay + dev menu`);
    }
  });
  it('pins the 8-mod showcase across Jun 17-24 (new then roulette)', () => {
    assertEqual(DAILY_MODIFIERS[20260617], 'uth_sixth_card',  'Jun 17 Day 44');
    assertEqual(DAILY_MODIFIERS[20260618], 'r_group_even',    'Jun 18 Day 45');
    assertEqual(DAILY_MODIFIERS[20260619], 'bj_safe_hit',     'Jun 19 Day 46');
    assertEqual(DAILY_MODIFIERS[20260620], 'r_group_odd',     'Jun 20 Day 47');
    assertEqual(DAILY_MODIFIERS[20260621], 'uth_suited_conn', 'Jun 21 Day 48');
    assertEqual(DAILY_MODIFIERS[20260622], 'r_group_red',     'Jun 22 Day 49');
    assertEqual(DAILY_MODIFIERS[20260623], 'bj_two_hands',    'Jun 23 Day 50');
    assertEqual(DAILY_MODIFIERS[20260624], 'r_group_black',   'Jun 24 Day 51');
  });
});

// ─── Safety Net and the Lucky suits ───────────────────────────────────────────

describe('Safety Net and Lucky suits: config', () => {
  const NEW = ['safety_net', 'lucky_spades', 'lucky_hearts', 'lucky_clubs', 'lucky_diamonds'];
  const _dayOf = seed => Math.floor((Date.UTC(Math.floor(seed / 10000), Math.floor(seed / 100) % 100 - 1, seed % 100) - START_DATE_UTC) / 86400000) + 1;
  it('were added to the order without dropping anything', () => {
    const before = OLD_CYCLES[OLD_CYCLES.length - 1].order;
    assertEqual(before.length, 38);
    for (const k of before) assert(CYCLE_ORDER.includes(k), `${k} still in the order`);
    assertDeepEqual(CYCLE_ORDER.filter(k => !before.includes(k)), NEW);
  });
  it('are spread out, at least 7 days apart', () => {
    const at = NEW.map(k => CYCLE_ORDER.indexOf(k)).sort((a, b) => a - b);
    at.forEach((p, i) => assert((i ? p - at[i - 1] : p + CYCLE_ORDER.length - at[at.length - 1]) >= 7, `gap before slot ${p + 1}`));
  });
  it('the new order starts on Dec 23, 2026 and carries on from the old one', () => {
    assertEqual(_dayOf(20261223), CYCLE_FROM);
    assertEqual(cycledModKey(CYCLE_FROM - 1), 'bj_double_bonus', 'Dec 22, the last day of the old order');
    assertEqual(cycledModKey(CYCLE_FROM), 'r_double_ball', 'Dec 23 is what the old order had too');
    assertEqual(cycledModKey(CYCLE_FROM + 1), 'players_choice_bj', 'and Dec 24');
    assertEqual(cycledModKey(_dayOf(20261225)), 'safety_net', 'Dec 25');
    assertEqual(cycledModKey(CYCLE_FROM + 43), 'r_double_ball', 'repeats after 43 days');
  });
  it('days already played keep their modifier', () => {
    assertEqual(cycledModKey(_dayOf(20261117)), 'r_group_13_24');
    assertEqual(cycledModKey(_dayOf(20261214)), 'r_group_black');
    assertEqual(replayDayMods(20261210, null).title, 'Odd One Out', 'the score check agrees');
  });
  it('no em dashes in the text', () => {
    for (const k of NEW) assert(!/—/.test(PRESET_MODIFIERS[k].desc + PRESET_MODIFIERS[k].more), k);
  });
});

// ─── Parity/color force-group mods: config ────────────────────────────────────
// Even Money, Odd One Out, Seeing Red, and In the Black. The alternation tests above already prove the reshuffle
// keeps roulette days non-adjacent.

describe('parity/color force-group mods — config', () => {
  const CASES = [
    ['r_group_even',  'Even Money',   'even'],
    ['r_group_odd',   'Odd One Out',  'odd'],
    ['r_group_red',   'Seeing Red',   'red'],
    ['r_group_black', 'In the Black', 'black'],
  ];
  for (const [key, title, grp] of CASES) {
    it(`${key}: preset fields + group def + no em dashes`, () => {
      const m = PRESET_MODIFIERS[key];
      assert(m, `${key} preset exists`);
      assertEqual(m.type, 'roulette', 'type');
      assertEqual(m.title, title, 'title');
      assertEqual(m.r_force_group, grp, 'r_force_group');
      assertEqual(m.r_max_bets, 3, 'r_max_bets');
      assert(R_GROUP_INFO[grp], `R_GROUP_INFO['${grp}'] defined`);
      assert(!/—/.test(m.title + m.desc + m.devNote), 'no em dashes in player-facing copy');
    });
  }
});

// ─── Player's Choice variants: modifier config ────────────────────────────────

describe("Player's Choice variants", () => {
  const VARIANTS = ['players_choice', 'players_choice_payout', 'players_choice_wild',
                    'players_choice_bj', 'players_choice_uth', 'players_choice_roul'];
  const NEW = VARIANTS.filter(k => k !== 'players_choice');

  it('every variant is a choice preset offering 3 distinct, non-choice options', () => {
    for (const k of VARIANTS) {
      const m = PRESET_MODIFIERS[k];
      assert(m, `${k} preset missing`);
      assertEqual(m.type, 'choice', `${k}.type`);
      assert(Array.isArray(m.choices) && m.choices.length === 3, `${k} must offer 3 choices`);
      assertEqual(new Set(m.choices).size, 3, `${k} choices must be distinct`);
      for (const c of m.choices) {
        assert(PRESET_MODIFIERS[c], `${k} offers unknown modifier "${c}"`);
        assert(!PRESET_MODIFIERS[c].choices, `${k} choice "${c}" cannot itself be a Player's Choice`);
      }
      assert(!/—/.test(m.title + m.desc + m.devNote), `${k}: no em dashes in player-facing copy`);
    }
  });

  it('single-game variants offer three options of one game type', () => {
    const cases = { players_choice_bj: 'bj', players_choice_uth: 'uth', players_choice_roul: 'roulette' };
    for (const [k, type] of Object.entries(cases)) {
      const types = PRESET_MODIFIERS[k].choices.map(c => PRESET_MODIFIERS[c].type);
      assert(types.every(t => t === type), `${k} options should all be ${type}, got ${types.join(',')}`);
    }
  });

  it('mixed variants offer one option from each game (bj, uth, roulette)', () => {
    for (const k of ['players_choice', 'players_choice_payout', 'players_choice_wild']) {
      const types = PRESET_MODIFIERS[k].choices.map(c => PRESET_MODIFIERS[c].type).sort();
      assertEqual(types.join(','), 'bj,roulette,uth', `${k} should span bj/uth/roulette`);
    }
  });

  it('all variants are in the cycle, with no two choice days adjacent', () => {
    for (const k of NEW) assert(CYCLE_ORDER.includes(k), `${k} not in CYCLE_ORDER`);
    for (let i = 0; i < CYCLE_ORDER.length; i++) {
      const a = CYCLE_ORDER[i], b = CYCLE_ORDER[(i + 1) % CYCLE_ORDER.length];
      assert(!(PRESET_MODIFIERS[a].type === 'choice' && PRESET_MODIFIERS[b].type === 'choice'),
        `two Player's Choice days adjacent at slot ${i + 1}: ${a} & ${b}`);
    }
  });
});

// ─── Modifier behavior: gameplay effects of active modifiers ────────────────

// Runs fn with S.forcedMod set, then restores the full state. Thin wrapper over
// tests/harness/game-harness.js withGame(), which snapshots and restores all of S.
registerGameBuilder('mod', ({ mod, chipOverride }) => {
  S.forcedMod = mod;
  if (chipOverride !== undefined) S.chips = chipOverride;
});
function withMod(mod, chipOverride, fn) {
  withGame('mod', { mod, chipOverride }, fn);
}

// ─── getMod() priority and lookup ────────────────────────────────────────────

describe('getMod — override mechanisms', () => {
  // Per-preset key/value coverage lives in the data-driven describe at the bottom
  // of this file. These tests verify the three override forms (string, object,
  // empty object) the test suite relies on for state isolation.

  it('forcedMod string: returns value for matching key', () => {
    withMod('double_pay', undefined, () => {
      assertEqual(getMod('bj_payout'), 3.0);
    });
  });

  it('forcedMod object: reads arbitrary inline key/value', () => {
    withMod({ bj_payout: 5.0 }, undefined, () => {
      assertEqual(getMod('bj_payout'), 5.0);
    });
  });

  it('empty object forcedMod neutralizes all keys (used to clear daily modifier)', () => {
    withMod({}, undefined, () => {
      assertEqual(getMod('bj_payout'), null);
      assertEqual(getMod('uth_blind_boost'), null);
      assertEqual(getMod('comeback'), null);
    });
  });
});

// ─── winMult() ───────────────────────────────────────────────────────────────

describe('winMult', () => {
  it('returns 1 with no modifier', () => {
    withMod({}, undefined, () => {
      assertEqual(winMult(), 1);
    });
  });

  it('all_in_or_skip: always returns 2 regardless of chip count', () => {
    withMod('all_in_or_skip', 2000, () => assertEqual(winMult(), 2, 'above 1000'));
    withMod('all_in_or_skip', 1000, () => assertEqual(winMult(), 2, 'at 1000'));
    withMod('all_in_or_skip', 1,    () => assertEqual(winMult(), 2, 'at 1 chip'));
  });

  it('comeback: returns 2 when chips are strictly below 1000', () => {
    withMod('comeback', 999,  () => assertEqual(winMult(), 2, '999 chips'));
    withMod('comeback', 1,    () => assertEqual(winMult(), 2, '1 chip'));
  });

  it('comeback: returns 1 when chips are at or above 1000', () => {
    withMod('comeback', 1000, () => assertEqual(winMult(), 1, 'exactly 1000'));
    withMod('comeback', 1001, () => assertEqual(winMult(), 1, '1001 chips'));
    withMod('comeback', 2500, () => assertEqual(winMult(), 1, 'high roller'));
  });

  it('other modifiers do not affect winMult', () => {
    withMod('double_pay', undefined, () => assertEqual(winMult(), 1, 'double_pay'));
    withMod('r_hot_numbers', undefined, () => assertEqual(winMult(), 1, 'r_hot_numbers'));
    withMod('uth_blind_boost', undefined, () => assertEqual(winMult(), 1, 'uth_blind_boost'));
  });
});

// ─── uthBlindDelta with modifiers ────────────────────────────────────────────

describe('uthBlindDelta — uth_blind_boost', () => {
  it('uth_blind_boost doubles every payout tier', () => {
    withMod('uth_blind_boost', undefined, () => {
      assertEqual(uthBlindDelta(9, 100), 100000, 'Royal Flush 500x × 2');
      assertEqual(uthBlindDelta(8, 100), 10000,  'Straight Flush 50x × 2');
      assertEqual(uthBlindDelta(7, 100), 2000,   'Quads 10x × 2');
      assertEqual(uthBlindDelta(6, 100), 600,    'Full House 3x × 2');
      assertEqual(uthBlindDelta(5, 100), 300,    'Flush 1.5x × 2');
      assertEqual(uthBlindDelta(4, 100), 200,    'Straight 1x × 2');
    });
  });

  it('uth_blind_boost does not pay below Straight', () => {
    withMod('uth_blind_boost', undefined, () => {
      assertEqual(uthBlindDelta(3, 100), 0, 'trips still nothing');
      assertEqual(uthBlindDelta(0, 100), 0, 'high card still nothing');
    });
  });
});

describe('uthBlindDelta — uth_blind_extended', () => {
  it('pays on Three of a Kind (1x blind)', () => {
    withMod('uth_blind_extended', undefined, () => {
      assertEqual(uthBlindDelta(3, 100), 100);
      assertEqual(uthBlindDelta(3, 50),  50);
    });
  });

  it('pays on Two Pair (0.5x blind, ceiled)', () => {
    withMod('uth_blind_extended', undefined, () => {
      assertEqual(uthBlindDelta(2, 100), 50);
      assertEqual(uthBlindDelta(2, 51),  Math.ceil(51 * 0.5), 'odd blind rounds up');
    });
  });

  it('still pays nothing on One Pair or High Card', () => {
    withMod('uth_blind_extended', undefined, () => {
      assertEqual(uthBlindDelta(1, 100), 0, 'one pair');
      assertEqual(uthBlindDelta(0, 100), 0, 'high card');
    });
  });

  it('higher tiers still pay normal amounts', () => {
    withMod('uth_blind_extended', undefined, () => {
      assertEqual(uthBlindDelta(4, 100), 100,  'straight still 1x');
      assertEqual(uthBlindDelta(6, 100), 300,  'full house still 3x');
      assertEqual(uthBlindDelta(9, 100), 50000,'royal flush still 500x');
    });
  });
});

describe('uthBlindDelta — boost + extended combined', () => {
  it('boost applies on top of extended tiers', () => {
    withMod({ uth_blind_boost: 2.0, uth_blind_extended: true }, undefined, () => {
      assertEqual(uthBlindDelta(3, 100), 200, 'trips: 1x × 2 boost = 200');
      assertEqual(uthBlindDelta(2, 100), 100, 'two pair: 0.5x × 2 boost = 100');
      assertEqual(uthBlindDelta(4, 100), 200, 'straight: 1x × 2 boost = 200');
    });
  });
});

// ─── bj_wild_split ───────────────────────────────────────────────────────────

// Built on the shared tests/harness/game-harness.js withGame(): a full-S snapshot/restore per call.
registerGameBuilder('splitMod', ({ mod, overrides }) => {
  S.forcedMod = mod;
  Object.assign(S, overrides);
});
function withSplitMod(mod, overrides, fn) {
  withGame('splitMod', { mod, overrides }, fn);
}

// A two-card hand pair + dealer bust setup used in multiple tests.
const _splitSetup = {
  screen:'bj', bjPhase:'play',
  bjSplit:true, bjSplitActive:0,
  bjSplitHands:[[card('7','s'),card('5','h')],[card('8','d'),card('6','c')]],
  bjSplitBets:[100,100], bjSplitResults:[], bjSplitDone:[true,true],
  bjSplitDoubled:[false,false], bjSplitAnimFrom:[0,0],
  bjDealer:[card('K','s'),card('Q','h'),card('3','d')], // 23 = dealer bust, won't draw
  bjIdx:10, bjHand:0, bjHistory:[], bjResult:null,
  bjBet:200, bjPlayer:[], bjDealerReveal:true, bjDealerAnimFrom:0, bjCelebrating:false,
  chips:1000,
};

describe('bjResolve — bj_wild_split doubles split win profit', () => {
  it('each winning split hand pays 2× profit (dealer bust scenario)', () => {
    withSplitMod('bj_wild_split', _splitSetup, () => {
      bjResolve(true);
      // Each win: delta = bet(100) * wm(1) * ddm(1) * spm(2) = 200. Two hands = 400.
      assertEqual(S.bjResult.delta, 400, 'two winning splits of 100 should pay 400 with 2× modifier');
    });
  });

  it('without modifier, same split wins pay standard 1× profit', () => {
    withSplitMod({}, _splitSetup, () => {
      bjResolve(true);
      assertEqual(S.bjResult.delta, 200, 'without modifier, two wins of 100 = 200 total');
    });
  });

  it('split losses are not affected by bj_wild_split', () => {
    withSplitMod('bj_wild_split', {
      ..._splitSetup,
      bjSplitHands:[[card('7','s'),card('5','h')],[card('8','d'),card('3','c')]], // 12, 11
      bjDealer:[card('K','s'),card('8','h')], // 18, stands
    }, () => {
      bjResolve(true);
      assertEqual(S.bjResult.delta, -200, 'two losing splits of 100 = -200 regardless of modifier');
    });
  });

  it('getMod bj_wild_split returns true', () => {
    withMod('bj_wild_split', undefined, () => {
      assertEqual(getMod('bj_wild_split'), true);
    });
  });
});

// ─── Modifier key coverage ────────────────────────────────────────────────────

describe('getMod — known modifier keys read correctly', () => {
  const cases = [
    ['easy_dealer',        'bj_dealer_stand',    15],
    ['bj_double_bonus',    'bj_double_bonus',    true],
    ['bj_first_ace',       'bj_first_ace',       true],
    ['bj_wild_split',      'bj_wild_split',      true],
    ['high_stakes',        'min_chips',          100],
    ['uth_hard_qualify',   'uth_hard_qualify',   true],
    ['uth_double_play',    'uth_double_play',    true],
    ['uth_pocket_aces',    'uth_pocket_aces',    true],
    ['r_hot_zero',         'r_hot_number',       0],
    ['r_hot_zero',         'r_hot_boost',        10],
    ['r_respin',           'r_respin',           true],
    ['r_multi_bet',        'r_max_bets',         10],
    ['r_double_all',       'r_payout_mult',      2.0],
  ];

  for (const [preset, key, expected] of cases) {
    it(`${preset} → ${key} = ${JSON.stringify(expected)}`, () => {
      withMod(preset, undefined, () => {
        assertEqual(getMod(key), expected);
      });
    });
  }
});

// ─── Modifier behavioral tests ────────────────────────────────────────────────
// These exercise the gameplay effect, not just getMod() lookup.

// uth_pocket_aces: uthDeal must produce a hole hand of two Aces.
describe('uth_pocket_aces — hole cards are Aces', () => {
  const _paSnap = JSON.stringify({...S, pkHeld:[...S.pkHeld]});
  const _paRestore = () => { const r=JSON.parse(_paSnap); r.pkHeld=new Set(r.pkHeld); Object.assign(S,r); };

  it('uthDeal with modifier deals two Aces to player', () => {
    S.forcedMod = 'uth_pocket_aces';
    Object.assign(S, { screen:'uth', uthPhase:'bet', uthAnte:100, uthHand:0, chips:1000 });
    try {
      uthDeal();
      assertEqual(S.uthHole.length, 2, 'should deal exactly 2 hole cards');
      assertEqual(S.uthHole[0].r, 'A', 'first hole card should be Ace');
      assertEqual(S.uthHole[1].r, 'A', 'second hole card should be Ace');
    } finally { _paRestore(); }
  });

  it('without modifier, uthDeal uses the daily deck (not guaranteed Aces)', () => {
    S.forcedMod = {};
    Object.assign(S, { screen:'uth', uthPhase:'bet', uthAnte:100, uthHand:0, chips:1000 });
    try {
      uthDeal();
      assertEqual(S.uthHole.length, 2);
      // Can't assert NOT Aces (could happen by chance), so just check the daily deck path was used.
      assert(S.uthHole[0] === DEAL.uthDeck[0], 'should use DEAL.uthDeck[0] as first hole card');
      assert(S.uthHole[1] === DEAL.uthDeck[1], 'should use DEAL.uthDeck[1] as second hole card');
    } finally { _paRestore(); }
  });
});

// uth_three_hole: Triple Threat deals a third hole card from the deck's unused tail (27 + hand).
describe('uth_three_hole — Triple Threat third hole card', () => {
  const _thSnap = JSON.stringify({...S, pkHeld:[...S.pkHeld]});
  const _thRestore = () => { const r=JSON.parse(_thSnap); r.pkHeld=new Set(r.pkHeld); Object.assign(S,r); };

  it('uthDeal deals 3 hole cards; third comes from tail index 27, rest of layout unchanged', () => {
    S.forcedMod = 'uth_three_hole';
    Object.assign(S, { screen:'uth', uthPhase:'bet', uthAnte:100, uthHand:0, chips:1000 });
    try {
      uthDeal();
      assertEqual(S.uthHole.length, 3, 'should deal exactly 3 hole cards');
      assert(S.uthHole[0] === DEAL.uthDeck[0], 'first hole card unchanged');
      assert(S.uthHole[1] === DEAL.uthDeck[1], 'second hole card unchanged');
      assert(S.uthHole[2] === DEAL.uthDeck[27], 'third hole card comes from the unused tail (index 27)');
      assertEqual(S.uthDealer.length, 2, 'dealer still gets exactly 2 cards');
      assert(S.uthDealer[0] === DEAL.uthDeck[2], 'dealer cards keep their offsets');
      assert(S.uthComm[0] === DEAL.uthDeck[4], 'community cards keep their offsets');
    } finally { _thRestore(); }
  });

  it('hand 2 draws its third card from tail index 28 (never reuses a dealt card)', () => {
    S.forcedMod = 'uth_three_hole';
    Object.assign(S, { screen:'uth', uthPhase:'bet', uthAnte:100, uthHand:1, chips:1000 });
    try {
      uthDeal();
      assertEqual(S.uthHole.length, 3);
      assert(S.uthHole[2] === DEAL.uthDeck[28], 'third hole card comes from tail index 28');
    } finally { _thRestore(); }
  });

  it('uthResolve scores the player on best 5 of 8 (third hole card wins the hand)', () => {
    S.forcedMod = 'uth_three_hole';
    Object.assign(S, {
      screen:'uth', uthPhase:'turn', uthAnte:100, uthRaise:50, uthRaiseMult:1,
      uthHole:  [card('2','c'), card('7','d'), card('A','h')],  // A♥ pairs the board Ace
      uthDealer:[card('K','s'), card('Q','d')],                 // dealer ends with high card
      uthComm:  [card('A','s'), card('5','h'), card('9','c'), card('J','d'), card('3','h')],
      chips:1000, uthHand:0, uthHistory:[],
    });
    try {
      uthResolve();
      const hist = S.uthHistory[0];
      assertEqual(hist.result, 'win', 'pair of Aces via the third hole card should win');
      assertEqual(hist.playerBest.cat, 1, 'player best hand is One Pair');
      assert(hist.playerBest.cards.some(c => c.r === 'A' && c.s === '♥'), 'best hand uses the third hole card');
    } finally { _thRestore(); }
  });

  it('without the modifier, uthDeal still deals exactly 2 hole cards', () => {
    S.forcedMod = {};
    Object.assign(S, { screen:'uth', uthPhase:'bet', uthAnte:100, uthHand:0, chips:1000 });
    try {
      uthDeal();
      assertEqual(S.uthHole.length, 2, 'should deal exactly 2 hole cards');
    } finally { _thRestore(); }
  });
});

// uth_hard_qualify: dealer needs Two Pair (cat >= 2) instead of Pair (cat >= 1) to qualify.
describe('uth_hard_qualify — dealer qualification threshold', () => {
  const _hqSnap = JSON.stringify({...S, pkHeld:[...S.pkHeld]});
  const _hqRestore = () => { const r=JSON.parse(_hqSnap); r.pkHeld=new Set(r.pkHeld); Object.assign(S,r); };

  // Dealer hand: pair of 7s. Player loses with high card so we record dealerQualifies.
  // Without mod: pair (cat 1) qualifies. With mod: pair does NOT qualify (cat 2 needed).
  // Use community cards that give dealer a pair and player a stronger hand.
  function _runQualifyHand(mod) {
    S.forcedMod = mod;
    Object.assign(S, {
      screen:'uth', uthPhase:'turn', uthAnte:100, uthRaise:0, uthRaiseMult:0,
      uthHole:  [card('K','s'), card('K','h')],         // pair of Kings (player wins)
      uthDealer:[card('7','d'), card('2','c')],         // dealer base
      uthComm:  [card('7','h'), card('3','s'), card('9','c'), card('J','d'), card('4','h')], // dealer pairs 7s
      chips:1000, uthHand:0, uthHistory:[],
    });
    uthResolve();
  }

  it('without modifier: dealer pair of 7s qualifies (cat=1 ≥ 1)', () => {
    try {
      _runQualifyHand({});
      const hist = S.uthHistory[0];
      assert(hist.dealerQualifies === true, `dealer should qualify; got ${hist.dealerQualifies}`);
    } finally { _hqRestore(); }
  });

  it('with uth_hard_qualify: dealer pair does NOT qualify (cat=1 < 2)', () => {
    try {
      _runQualifyHand('uth_hard_qualify');
      const hist = S.uthHistory[0];
      assert(hist.dealerQualifies === false, `dealer should not qualify; got ${hist.dealerQualifies}`);
    } finally { _hqRestore(); }
  });
});

// peek: doPeek lifecycle. S.peeksUsed counts up to the daily limit (the peek modifier's value).
describe('peek — doPeek lifecycle', () => {
  const _pkSnap = JSON.stringify({...S, pkHeld:[...S.pkHeld]});
  const _pkRestore = () => { const r=JSON.parse(_pkSnap); r.pkHeld=new Set(r.pkHeld); Object.assign(S,r); };

  it('S.peeksUsed increments after doPeek()', () => {
    S.forcedMod = 'peek';
    Object.assign(S, { screen:'bj', peeksUsed:0, peekAt:null, bjDealer:[card('7','d'), card('K','c')] });
    try {
      assertEqual(S.peeksUsed, 0, 'starts at zero');
      doPeek();
      assertEqual(S.peeksUsed, 1, 'increments to 1 after doPeek()');
    } finally { _pkRestore(); }
  });

  it('peekBtnHTML shows the remaining count (3 → 1 left as peeks are used)', () => {
    S.forcedMod = 'peek';
    try {
      Object.assign(S, { peeksUsed:0 });
      assert(peekBtnHTML().includes('3 left'), 'offers 3 with none used');
      Object.assign(S, { peeksUsed:2 });
      assert(peekBtnHTML().includes('1 left'), 'offers 1 with two used');
    } finally { _pkRestore(); }
  });

  it('peekBtnHTML returns empty once the daily limit is reached', () => {
    S.forcedMod = 'peek';
    Object.assign(S, { peeksUsed:3 });
    try {
      assertEqual(peekBtnHTML(), '', 'no button after all 3 peeks used');
    } finally { _pkRestore(); }
  });

  it('peekBtnHTML returns empty without the peek modifier', () => {
    S.forcedMod = {};
    Object.assign(S, { peeksUsed:0 });
    try {
      assertEqual(peekBtnHTML(), '', 'should return empty without modifier');
    } finally { _pkRestore(); }
  });
});

// peek: reveal scoping. Up to 3 peeks per day, but each revealed hole card
// must only show on the exact game + hand where it was used. Regression tests for:
//   (a) peeking reveals the dealer on every later hand of every game,
//   (b) peeking on BJ hand 2 also reveals the hole card on BJ hand 3,
// plus other edge cases (cross-game leak, no-op guards, persistence, label scoping).
describe('peek — reveal is scoped to the exact game + hand', () => {
  const _snap = JSON.stringify({ ...S, pkHeld: [...S.pkHeld] });
  const _restore = () => { const r = JSON.parse(_snap); r.pkHeld = new Set(r.pkHeld); Object.assign(S, r); };
  // Put S into a peek-active state: modifier on, one peek already used on the given game+hand.
  const _peekedOn = (game, hand) => {
    S.forcedMod = 'peek';
    Object.assign(S, { peeksUsed: 1, peekAt: { game, hand } });
    if (game === 'bj') { S.screen = 'bj'; S.bjHand = hand; }
    else if (game === 'uth') { S.screen = 'uth'; S.uthHand = hand; }
  };

  it('doPeek records the game + hand it was used on (BJ hand index 1)', () => {
    Object.assign(S, { screen: 'bj', bjHand: 1, peeksUsed: 0, peekAt: null,
      bjDealer: [card('7', 'd'), card('K', 'c')] });
    S.forcedMod = 'peek';
    try {
      doPeek();
      assertEqual(S.peeksUsed, 1, 'peeksUsed increments');
      assert(S.peekAt && S.peekAt.game === 'bj' && S.peekAt.hand === 1,
        `peekAt should be {bj,1}, got ${JSON.stringify(S.peekAt)}`);
    } finally { _restore(); }
  });

  it('peekRevealed() is true on the peeked hand', () => {
    _peekedOn('bj', 1);
    try { assertEqual(peekRevealed(), true, 'should reveal on the hand peek was used'); }
    finally { _restore(); }
  });

  // Bug (b): peeking on BJ hand 2 (index 1) must NOT reveal on BJ hand 3 (index 2).
  it('does NOT reveal on a later BJ hand (peek hand 2 → hand 3 stays hidden)', () => {
    _peekedOn('bj', 1);
    try {
      S.bjHand = 2; // advanced to next hand, same game
      assertEqual(peekRevealed(), false, 'later hand must not show the peeked card');
    } finally { _restore(); }
  });

  it('does NOT reveal on an earlier BJ hand either', () => {
    _peekedOn('bj', 1);
    try {
      S.bjHand = 0;
      assertEqual(peekRevealed(), false, 'a different hand index must not reveal');
    } finally { _restore(); }
  });

  // Bug (a): peeking in BJ must not bleed into UTH (or any other game) that day.
  it('does NOT reveal in UTH after peeking in BJ (no cross-game leak)', () => {
    _peekedOn('bj', 0);
    try {
      Object.assign(S, { screen: 'uth', uthHand: 0 });
      assertEqual(peekRevealed(), false, 'UTH must not inherit a BJ peek');
    } finally { _restore(); }
  });

  it('does NOT reveal in BJ after peeking in UTH', () => {
    _peekedOn('uth', 0);
    try {
      Object.assign(S, { screen: 'bj', bjHand: 0 });
      assertEqual(peekRevealed(), false, 'BJ must not inherit a UTH peek');
    } finally { _restore(); }
  });

  it('reveals on the matching UTH hand only', () => {
    _peekedOn('uth', 0);
    try {
      assertEqual(peekRevealed(), true, 'reveals on UTH hand it was used');
      S.uthHand = 1;
      assertEqual(peekRevealed(), false, 'later UTH hand stays hidden');
    } finally { _restore(); }
  });

  it('peekRevealed() is false before any peek (button shown, card hidden)', () => {
    S.forcedMod = 'peek';
    Object.assign(S, { screen: 'bj', bjHand: 0, peeksUsed: 0, peekAt: null });
    try {
      assertEqual(peekRevealed(), false, 'unused peek must not reveal');
      assert(peekBtnHTML() !== '', 'peek button should be offered while unused');
    } finally { _restore(); }
  });

  it('peekRevealed() is false without the peek modifier even if peekAt is set', () => {
    S.forcedMod = {}; // no peek key
    Object.assign(S, { screen: 'bj', bjHand: 1, peeksUsed: 1, peekAt: { game: 'bj', hand: 1 } });
    try { assertEqual(peekRevealed(), false, 'no modifier → never reveal'); }
    finally { _restore(); }
  });

  it('peek button is STILL offered on a later hand while peeks remain (3/day)', () => {
    _peekedOn('bj', 1); // 1 of 3 used
    try {
      S.bjHand = 2;
      assert(peekBtnHTML().includes('2 left'), 'a later BJ hand still offers a peek (2 left)');
      Object.assign(S, { screen: 'uth', uthHand: 0 });
      assert(peekBtnHTML().includes('2 left'), 'the other game still offers a peek too');
    } finally { _restore(); }
  });

  it('peek button disappears once all 3 daily peeks are used', () => {
    _peekedOn('bj', 1);
    Object.assign(S, { peeksUsed: 3 });
    try {
      S.bjHand = 2;
      assertEqual(peekBtnHTML(), '', 'no peek offered after the daily limit');
      Object.assign(S, { screen: 'uth', uthHand: 0 });
      assertEqual(peekBtnHTML(), '', 'limit applies across games');
    } finally { _restore(); }
  });

  it('doPeek is a no-op without the peek modifier (cannot set peekAt)', () => {
    S.forcedMod = {};
    Object.assign(S, { screen: 'bj', bjHand: 0, peeksUsed: 0, peekAt: null });
    try {
      doPeek();
      assertEqual(S.peeksUsed, 0, 'peeksUsed stays 0 without modifier');
      assertEqual(S.peekAt, null, 'peekAt stays null without modifier');
    } finally { _restore(); }
  });

  it('a second peek on a new hand relocates the reveal and counts up', () => {
    _peekedOn('bj', 1); // peeksUsed=1, peekAt={bj,1}
    Object.assign(S, { screen: 'bj', bjHand: 2, bjDealer: [card('7', 'd'), card('K', 'c')] });
    try {
      doPeek(); // peek again on hand index 2
      assertEqual(S.peeksUsed, 2, 'second peek counts up');
      assert(S.peekAt.game === 'bj' && S.peekAt.hand === 2,
        `peekAt moves to the newly peeked hand {bj,2}, got ${JSON.stringify(S.peekAt)}`);
      assertEqual(peekRevealed(), true, 'the new hand reveals');
    } finally { _restore(); }
  });

  it('doPeek stops working after the daily limit is hit', () => {
    _peekedOn('bj', 0);
    Object.assign(S, { screen: 'bj', bjHand: 2, peeksUsed: 3, peekAt: { game: 'bj', hand: 0 },
      bjDealer: [card('7', 'd'), card('K', 'c')] });
    try {
      doPeek(); // over the limit: must be a no-op
      assertEqual(S.peeksUsed, 3, 'count does not exceed the limit');
      assert(S.peekAt.hand === 0, 'peekAt not relocated once exhausted');
    } finally { _restore(); }
  });

  it('peekAt survives a state save round-trip', () => {
    _peekedOn('bj', 1);
    try {
      const round = JSON.parse(JSON.stringify({ ...S, pkHeld: [...S.pkHeld] }));
      assert(round.peekAt && round.peekAt.game === 'bj' && round.peekAt.hand === 1,
        'peekAt must serialize so the reveal survives a refresh');
    } finally { _restore(); }
  });

  // Render-level checks against bjDealerHTML (face-down card carries the "back" class).
  it('bjDealerHTML shows the hole card + Peeked label only on the peeked hand', () => {
    _peekedOn('bj', 1);
    Object.assign(S, { bjDealer: [card('7', 'd'), card('K', 'c')], bjDealerReveal: false });
    try {
      const onHand = bjDealerHTML();
      assert(onHand.includes('Peeked'), 'peeked hand shows the Peeked label');
      assert(!onHand.includes('lg back'), 'peeked hand shows the real second card, not a face-down back');

      S.bjHand = 2; // next hand
      const laterHand = bjDealerHTML();
      assert(!laterHand.includes('Peeked'), 'later hand has no Peeked label');
      assert(laterHand.includes('lg back'), 'later hand keeps the second card face down');
    } finally { _restore(); }
  });
});

// r_multi_bet: max concurrent roulette bets is raised from default (5) to r_max_bets (10).
describe('r_multi_bet — concurrent bet cap', () => {
  it('without modifier, default max is 5', () => {
    S.forcedMod = {};
    try { assertEqual(getMod('r_max_bets') || 5, 5); } finally { S.forcedMod = {}; }
  });
  it('with r_multi_bet, max is 10', () => {
    S.forcedMod = 'r_multi_bet';
    try { assertEqual(getMod('r_max_bets'), 10); } finally { S.forcedMod = {}; }
  });
});

// r_force_group: R_GROUP_INFO membership and boundary integrity.
// Each group must contain its boundary numbers and the union of all dozens/halves must cover 1..36.
describe('r_force_group — group boundary integrity', () => {
  it('1_12 contains 1 and 12 (both boundaries)', () => {
    assert(R_GROUP_INFO['1_12'].nums.has(1),  '1 should be in 1_12');
    assert(R_GROUP_INFO['1_12'].nums.has(12), '12 should be in 1_12');
    assert(!R_GROUP_INFO['1_12'].nums.has(13),'13 should NOT be in 1_12');
    assertEqual(R_GROUP_INFO['1_12'].nums.size, 12);
  });
  it('13_24 contains 13 and 24, excludes 12 and 25', () => {
    assert(R_GROUP_INFO['13_24'].nums.has(13));
    assert(R_GROUP_INFO['13_24'].nums.has(24));
    assert(!R_GROUP_INFO['13_24'].nums.has(12));
    assert(!R_GROUP_INFO['13_24'].nums.has(25));
    assertEqual(R_GROUP_INFO['13_24'].nums.size, 12);
  });
  it('25_36 contains 25 and 36, excludes 24', () => {
    assert(R_GROUP_INFO['25_36'].nums.has(25));
    assert(R_GROUP_INFO['25_36'].nums.has(36));
    assert(!R_GROUP_INFO['25_36'].nums.has(24));
    assertEqual(R_GROUP_INFO['25_36'].nums.size, 12);
  });
  it('1_18 contains 1 and 18, excludes 19 and 0', () => {
    assert(R_GROUP_INFO['1_18'].nums.has(1));
    assert(R_GROUP_INFO['1_18'].nums.has(18));
    assert(!R_GROUP_INFO['1_18'].nums.has(19));
    assert(!R_GROUP_INFO['1_18'].nums.has(0));
    assertEqual(R_GROUP_INFO['1_18'].nums.size, 18);
  });
  it('19_36 contains 19 and 36, excludes 18 and 0', () => {
    assert(R_GROUP_INFO['19_36'].nums.has(19));
    assert(R_GROUP_INFO['19_36'].nums.has(36));
    assert(!R_GROUP_INFO['19_36'].nums.has(18));
    assert(!R_GROUP_INFO['19_36'].nums.has(0));
    assertEqual(R_GROUP_INFO['19_36'].nums.size, 18);
  });
  it('even has 18 pockets incl 2 & 36, excludes odd 1 and 0', () => {
    assert(R_GROUP_INFO['even'].nums.has(2) && R_GROUP_INFO['even'].nums.has(36));
    assert(!R_GROUP_INFO['even'].nums.has(1) && !R_GROUP_INFO['even'].nums.has(0));
    assertEqual(R_GROUP_INFO['even'].nums.size, 18);
  });
  it('odd has 18 pockets incl 1 & 35, excludes even 2 and 0', () => {
    assert(R_GROUP_INFO['odd'].nums.has(1) && R_GROUP_INFO['odd'].nums.has(35));
    assert(!R_GROUP_INFO['odd'].nums.has(2) && !R_GROUP_INFO['odd'].nums.has(0));
    assertEqual(R_GROUP_INFO['odd'].nums.size, 18);
  });
  it('red has 18 pockets incl 1 & 3, excludes black 2 and 0', () => {
    assert(R_GROUP_INFO['red'].nums.has(1) && R_GROUP_INFO['red'].nums.has(3));
    assert(!R_GROUP_INFO['red'].nums.has(2) && !R_GROUP_INFO['red'].nums.has(0));
    assertEqual(R_GROUP_INFO['red'].nums.size, 18);
  });
  it('black has 18 pockets incl 2 & 4, excludes red 1 and 0', () => {
    assert(R_GROUP_INFO['black'].nums.has(2) && R_GROUP_INFO['black'].nums.has(4));
    assert(!R_GROUP_INFO['black'].nums.has(1) && !R_GROUP_INFO['black'].nums.has(0));
    assertEqual(R_GROUP_INFO['black'].nums.size, 18);
  });
  it('every group has a bannedIdx in valid R_BETS range', () => {
    for (const [name, g] of Object.entries(R_GROUP_INFO)) {
      assert(typeof g.bannedIdx === 'number' && g.bannedIdx >= 37 && g.bannedIdx <= 48,
        `${name} bannedIdx ${g.bannedIdx} should be 37..48`);
    }
  });
});

// rBetBlocked: a bet is blocked under a force-group mod when it can never win (no overlap) or always
// wins (covers the whole group: the exact tile OR a superset). Indices: 40=1-12, 42=25-36, 45=Red, 48=19-36.
describe('rBetBlocked — force-group bet blocking', () => {
  const withGroup = (mod, fn) => { const p = S.forcedMod; S.forcedMod = mod; try { fn(); } finally { S.forcedMod = p; } };
  it('non-group mod: nothing is blocked', () => {
    withGroup('r_multi_bet', () => { assert(!rBetBlocked(30), '#30 open'); assert(!rBetBlocked(48), '19-36 open'); });
  });
  it('group 25-36: in-group number open, out-of-group number blocked', () => {
    withGroup('r_group_25_36', () => {
      assert(!rBetBlocked(30), '#30 (in group) should be open');
      assert(rBetBlocked(5),   '#5 (out of group) should be blocked');
    });
  });
  it('group 25-36: exact group + guaranteed superset blocked; partial / no-overlap handled', () => {
    withGroup('r_group_25_36', () => {
      assert(rBetBlocked(42),  '25-36 dozen (exact group) blocked');
      assert(rBetBlocked(48),  '19-36 (covers all of 25-36 → guaranteed) blocked');
      assert(rBetBlocked(40),  '1-12 dozen (no overlap) blocked');
      assert(!rBetBlocked(45), 'Red (partial overlap, uncertain) open');
    });
  });
});

// ─── Pocket Change: chip display scaling (chip_div) ───────────────────────────

describe('Pocket Change — chip scaling behavior', () => {
  // Temporarily set S.screen (chipDispDiv gates the divisor by screen), restoring after.
  function withScreen(screen, fn) { const s = S.screen; S.screen = screen; try { fn(); } finally { S.screen = s; } }

  it('cfmt / csign divide by 100 on in-run screens (decimals kept)', () => {
    withMod('pocket_change', undefined, () => withScreen('bj', () => {
      assertEqual(chipScale(), 100, 'chipScale');
      assertEqual(chipDispDiv(), 100, 'chipDispDiv on bj');
      assertEqual(cfmt(1000), '10', 'cfmt(1000)');
      assertEqual(cfmt(150), '1.5', 'cfmt(150): a blackjack on a 1-chip bet');
      assertEqual(csign(150), '+1.5', 'csign(150)');
      assertEqual(csign(-100), '-1', 'csign(-100)');
      assertEqual(cfmt(50), '0.5', 'cfmt(50): half a chip');
    }));
  });

  it('full-scale on the Daily Results screen: that transition IS the x100 reveal', () => {
    withMod('pocket_change', undefined, () => withScreen('results', () => {
      assertEqual(chipDispDiv(), 1, 'results must not divide');
      assertEqual(cfmt(1050), '1,050', 'big-chips shows the recorded score');
      assertEqual(chipScale(), 100, 'chipScale stays 100 so the caption still renders');
    }));
  });

  it('no divisor at all on a normal (no chip_div) day', () => {
    withScreen('bj', () => {
      assertEqual(chipScale(), 1, 'chipScale');
      assertEqual(cfmt(1000), '1,000', 'cfmt == fmt');
      assertEqual(csign(150), '+150', 'csign == sign');
    });
  });

  it('borrow loans 1.5 chips (150 internal, enough for the UTH ante cap); bust floor is 1 chip', () => {
    // 100 internal (1 chip) clears the min_chips floor but not Hold'em's 2/3 ante cap on top of it,
    // which is what stranded borrowers on a dead Deal button. See minStakeFor (bet.js).
    withMod('pocket_change', undefined, () => assertEqual(_effectiveBorrowAmount(), 150, 'borrow = 1.5 chips'));
    withMod('pocket_change', 99,  () => assert(isChipBusted() === true,  'below 1 chip → busted'));
    withMod('pocket_change', 100, () => assert(isChipBusted() === false, 'exactly 1 chip → not busted'));
  });

  it('chipSel renders a single grey 10-chip worth 1 that adds 100 internal', () => {
    withMod('pocket_change', undefined, () => withScreen('bj', () => {
      const html = chipSel(1000, 0);
      const btns = html.match(/<button class="chbtn[^>]*>/g) || [];
      assertEqual(btns.length, 1, 'exactly one chip button');
      assert(/ch-10/.test(btns[0]), 'wears the grey 10-chip look');
      assert(/data-v="100"/.test(btns[0]), 'adds 100 internal');
      assert(/onclick="addChip\(100\)"/.test(btns[0]), 'addChip in internal units');
      assert(/<span>1<\/span>/.test(html), 'chip is labelled 1');
    }));
  });

  it('display scale never touches the score: recalcChips ignores chip_div', () => {
    const base = recalcChips();
    withMod('pocket_change', undefined, () => assertEqual(recalcChips(), base, 'recalcChips unchanged by the mod'));
  });
});

// ─── GAMES[g].rulesFor and MODIFIER_SCHEMA attribution ────────────────────────
// bjRulesFor/uthRulesFor are registered on the Game registry (GAMES.bj.rulesFor,
// GAMES.uth.rulesFor; see the comment on GAMES in core.js). This checks that every
// MODIFIER_SCHEMA key attributed to 'bj' or 'uth' is actually read somewhere in that
// game's rules path, so a key can't get mis-attributed without a test catching it.
// A handful of keys are legitimately read straight off getMod elsewhere in the game's
// file instead of through rulesFor (card-forcing swaps, display-only gates); those are
// the allowlist below, each with why.
describe('GAMES[g].rulesFor ↔ MODIFIER_SCHEMA game attribution', () => {
  // Keys attributed to 'bj'/'uth' in MODIFIER_SCHEMA that rulesFor deliberately does NOT read.
  const ALLOW = {
    bj_first_ace: 'card-forcing swap read directly by bjFirstAceSwap (engine.js) / _bjDraw (bj.js)',
    bj_safe_hit:  'card-forcing swap read directly by _bjSafeHitSwap / _replaySafeHitSwap',
    uth_river_monster: 'display-only gate (_uthCommShown/render) read directly via getMod in uth.js',
    uth_time_travel:   'once-daily-eligibility gate read directly via getMod in uth.js (uthTTButtonHTML + the raise handler)',
  };

  // Calls rulesFor with a mod() that records every key it was asked for, so the test discovers
  // the real read set instead of hand-copying bjRulesFor/uthRulesFor's field list.
  function keysReadBy(rulesFor) {
    const seen = new Set();
    const spy = k => { seen.add(k); return null; };
    rulesFor(spy);
    return seen;
  }

  for (const gk of ['bj', 'uth']) {
    it(`every MODIFIER_SCHEMA key attributed to '${gk}' is read by GAMES.${gk}.rulesFor or allowlisted`, () => {
      assert(typeof GAMES[gk].rulesFor === 'function', `GAMES.${gk}.rulesFor should be registered`);
      const read = keysReadBy(GAMES[gk].rulesFor);
      const owned = Object.entries(MODIFIER_SCHEMA).filter(([, def]) => def.game === gk).map(([k]) => k);
      const missing = owned.filter(k => !read.has(k) && !(k in ALLOW));
      assert(missing.length === 0,
        `${gk}: MODIFIER_SCHEMA keys not read by rulesFor and not allowlisted: ${missing.join(', ')}`);
    });
  }

  it('the allowlist itself only names real MODIFIER_SCHEMA keys (catches stale entries)', () => {
    for (const k of Object.keys(ALLOW)) {
      assert(k in MODIFIER_SCHEMA, `ALLOW references "${k}" which is no longer in MODIFIER_SCHEMA`);
    }
  });
});

// ─── Safety Net and the Lucky suits: payouts ──────────────────────────────────

describe('Lucky suits: payouts', () => {
  const lucky = k => k === 'suit_bonus' ? '♠' : null;
  it('adds 25% per matching card, and nothing on other days', () => {
    assertEqual(suitBoostFor(lucky, [card('K','s'), card('9','h')]), 1.25);
    assertEqual(suitBoostFor(lucky, [card('K','s'), card('9','s'), card('2','s')]), 1.75);
    assertEqual(suitBoostFor(lucky, [card('K','h')]), 1);
    assertEqual(suitBoostFor(() => null, [card('K','s')]), 1);
  });
  it('raises wins only, rounded to whole chips', () => {
    const base = { pBJ: false, dv: 18, dBJ: false, bet: 25, wm: 1.25, bjMult: 1.5, ddm: 1 };
    assertEqual(resolveBJHand({ ...base, pv: 20 }).delta, 31, '25 x 1.25 = 31.25');
    assertEqual(resolveBJHand({ ...base, pv: 17 }).delta, -25, 'a loss costs the same');
    assertEqual(resolveBJHand({ ...base, pv: 21, pBJ: true, bet: 100 }).delta, 187, 'a blackjack rounds down as usual');
  });
  it('Hold\'em rounds each bet on its own so they add up to the total', () => {
    const r = resolveUTH({ cat: 5, score: 9 }, { cat: 1, score: 1 }, 13, 12, 26, { wm: 1.25, blindBoost: 1 });
    assertEqual(r.playDelta, 33); assertEqual(r.anteDelta, 16); assertEqual(r.blindDelta, 23);
    assertEqual(r.delta, 72);
  });
  it('the result note shows on a winning hand only', () => {
    withMod('lucky_hearts', undefined, () => {
      assert(suitNote(50, [card('K','h'), card('9','h')]).includes('+50%'));
      assertEqual(suitNote(-50, [card('K','h')]), '');
      assertEqual(suitNote(50, [card('K','s')]), '');
    });
  });
});

describe('Safety Net: payout', () => {
  const net = k => k === 'safety_net' ? 250 : null;
  it('pays once, and only below 10 chips', () => {
    assertEqual(safetyNetPay(net, 0, false), 250);
    assertEqual(safetyNetPay(net, 9, false), 250);
    assertEqual(safetyNetPay(net, 10, false), 0);
    assertEqual(safetyNetPay(net, 0, true), 0);
    assertEqual(safetyNetPay(() => null, 0, false), 0);
  });
  it('shows on the hand it paid for, on the results screen and in the share text', () => {
    withMod('safety_net', 0, () => {
      S.safetyNet = null;
      catchBust('bj', 2);
      assertEqual(S.chips, 250);
      assert(netNote('bj', 2).includes('+250'));
      assertEqual(netNote('bj', 3), '');
      assertEqual(netNote('uth', 2), '');
      assert(screenResults().includes('Safety Net'));
      assert(buildShareText().includes('Safety Net (+250)'));
    });
  });
});
