// ─── Seed-to-day-number formula ───────────────────────────────────────────────
// Mirrors core.js getActiveDayNum / getDayNum logic, tested in isolation.

const _START_DATE_UTC = Date.UTC(2026, 4, 5); // May 5 2026

function _seedToDayNum(seed) {
  const y = Math.floor(seed / 10000);
  const m = Math.floor((seed % 10000) / 100) - 1;
  const d = seed % 100;
  return Math.floor((Date.UTC(y, m, d) - _START_DATE_UTC) / 86400000) + 1;
}

describe('seedToDayNum — known values', () => {
  it('May 5 2026 (20260505) is Day 1', () => {
    assertEqual(_seedToDayNum(20260505), 1);
  });

  it('May 6 2026 (20260506) is Day 2', () => {
    assertEqual(_seedToDayNum(20260506), 2);
  });

  it('May 28 2026 (20260528) is Day 24', () => {
    assertEqual(_seedToDayNum(20260528), 24);
  });

  it('May 29 2026 (20260529) is Day 25', () => {
    assertEqual(_seedToDayNum(20260529), 25);
  });

  it('June 4 2026 (20260604) is Day 31', () => {
    assertEqual(_seedToDayNum(20260604), 31);
  });

  it('consecutive days increment by 1', () => {
    for (let d = 5; d < 30; d++) {
      const seed1 = 20260500 + d;
      const seed2 = 20260500 + d + 1;
      assertEqual(_seedToDayNum(seed2) - _seedToDayNum(seed1), 1, `day ${d} → ${d+1}`);
    }
  });

  it('always returns a positive integer for seeds >= 20260505', () => {
    const seeds = [20260505, 20260506, 20260528, 20260604, 20270101];
    for (const s of seeds) {
      const n = _seedToDayNum(s);
      assert(Number.isInteger(n) && n >= 1, `seed ${s} → day ${n}`);
    }
  });
});

// ─── CYCLE_ORDER wrap ─────────────────────────────────────────────────────────

describe('CYCLE_ORDER cycle wrap', () => {
  it('the first order runs from Day 1 and repeats every 38 days', () => {
    const { order } = OLD_CYCLES[0];
    assertEqual(cycledModKey(1), order[0], 'Day 1');
    assertEqual(cycledModKey(38), order[37], 'Day 38 is the last slot');
    assertEqual(cycledModKey(39), order[0], 'Day 39 wraps');
  });

  it('every day gets a real modifier, with no gap between the orders', () => {
    for (let day = 1; day <= CYCLE_FROM + 100; day++) assert(cycledModKey(day) in PRESET_MODIFIERS, `Day ${day}`);
    let next = 1;
    for (const c of OLD_CYCLES) { assertEqual(c.from, next); next = c.to + 1; }
    assertEqual(CYCLE_FROM, next, 'the current order starts the day after the last old one');
  });

  it('every slot comes up once in each round of the current order', () => {
    const seen = new Set(CYCLE_ORDER.map((_, i) => cycledModKey(CYCLE_FROM + i)));
    assertEqual(seen.size, CYCLE_ORDER.length);
  });
});

// ─── getActiveDayNum() runtime ────────────────────────────────────────────────

describe('getActiveDayNum — runtime', () => {
  it('returns a positive integer', () => {
    const n = getActiveDayNum();
    assert(Number.isInteger(n) && n >= 1, `getActiveDayNum() = ${n}`);
  });

  it('matches seedToDayNum applied to getActiveSeed()', () => {
    assertEqual(getActiveDayNum(), _seedToDayNum(getActiveSeed()));
  });

  it('today gets a real modifier from the order', () => {
    assert(cycledModKey(getActiveDayNum()) in PRESET_MODIFIERS, `today: ${cycledModKey(getActiveDayNum())}`);
  });
});

// ─── DAILY_MODIFIERS override in getMod ───────────────────────────────────────

describe('getMod — DAILY_MODIFIERS override', () => {
  it('explicit DAILY_MODIFIERS entry overrides cycle for that seed', () => {
    const curSeed = getActiveSeed();
    const savedEntry = DAILY_MODIFIERS[curSeed];
    const savedForced = S.forcedMod;
    S.forcedMod = null;
    DAILY_MODIFIERS[curSeed] = 'double_pay';
    try {
      assertEqual(getMod('bj_payout'), 3.0, 'double_pay.bj_payout');
      assertEqual(getMod('r_payout_mult'), null, 'unrelated key absent');
    } finally {
      if (savedEntry !== undefined) DAILY_MODIFIERS[curSeed] = savedEntry;
      else delete DAILY_MODIFIERS[curSeed];
      S.forcedMod = savedForced;
    }
  });

  it('S.forcedMod takes priority over DAILY_MODIFIERS', () => {
    const curSeed = getActiveSeed();
    const savedEntry = DAILY_MODIFIERS[curSeed];
    DAILY_MODIFIERS[curSeed] = 'double_pay'; // bj_payout=3.0
    S.forcedMod = { bj_payout: 5.0 };        // should win
    try {
      assertEqual(getMod('bj_payout'), 5.0, 'forcedMod wins over DAILY_MODIFIERS');
    } finally {
      if (savedEntry !== undefined) DAILY_MODIFIERS[curSeed] = savedEntry;
      else delete DAILY_MODIFIERS[curSeed];
      S.forcedMod = null;
    }
  });

  it('removing DAILY_MODIFIERS entry falls back to cycle', () => {
    const curSeed = getActiveSeed();
    const savedEntry = DAILY_MODIFIERS[curSeed];
    const savedForced = S.forcedMod;
    delete DAILY_MODIFIERS[curSeed]; // remove override
    S.forcedMod = null;
    try {
      const cycleKey = cycledModKey(getActiveDayNum());
      const expected = PRESET_MODIFIERS[cycleKey].bj_payout ?? null;
      assertEqual(getMod('bj_payout'), expected !== undefined ? expected : null);
    } finally {
      if (savedEntry !== undefined) DAILY_MODIFIERS[curSeed] = savedEntry;
      S.forcedMod = savedForced;
    }
  });
});
