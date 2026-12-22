// Labels that tell the player what to do next or what a number means: the roulette buttons and bet
// list, the score chart, the ranking row, and the Style preference.

describe('roulette — the buttons say what is missing', () => {
  // Runs fn on a roulette bet screen with the given pick, chips and placed bets.
  const withBets = (pick, bet, bets, fn) => {
    const keep = { screen: S.screen, rPhase: S.rPhase, rPick: S.rPick, rBet: S.rBet, rBets: S.rBets, chips: S.chips, forcedMod: S.forcedMod };
    try { Object.assign(S, { screen: 'roulette', rPhase: 'bet', rPick: pick, rBet: bet, rBets: bets, chips: 500, forcedMod: {} }); fn(); }
    finally { Object.assign(S, keep); }
  };
  const red = R_BETS.findIndex(b => b.lbl === 'Red');
  it('nothing picked yet', () => withBets(null, 0, [], () => {
    assertEqual(_rPlaceLabel(), 'Pick a tile'); assertEqual(_rSpinLabel(), 'Place a bet to spin'); assertEqual(_rPendingBet(), false);
  }));
  it('a tile but no chips', () => withBets(17, 0, [], () => assertEqual(_rPlaceLabel(), 'Add chips')));
  it('a tile and chips that have not been placed are called out on the spin button', () => withBets(17, 50, [{ pick: red, bet: 50 }], () => {
    assertEqual(_rPlaceLabel(), 'Place Bet'); assertEqual(_rSpinLabel(), 'Spin without #17');
    assert(screenRoulette().includes('btn-gold btn-quiet'), 'spin is not the main button');
  }));
  it('ready to spin', () => withBets(null, 50, [{ pick: red, bet: 50 }], () => {
    assert(_rSpinLabel().startsWith('Spin the Wheel')); assert(!screenRoulette().includes('btn-quiet'));
  }));
  it('six bets placed: a new tile is refused, a tile already bet on is not', () => {
    const six = [1, 2, 3, 4, 5, 6].map(pick => ({ pick, bet: 10 }));
    withBets(17, 50, six, () => { assertEqual(_rPlaceLabel(), 'Bets full'); assertEqual(_rPendingBet(), false); });
    withBets(1, 50, six, () => assertEqual(_rPlaceLabel(), 'Place Bet'));
  });
  it('the bet list reads as words and says how many are left', () => {
    const html = rBetsZone([{ pick: 17, bet: 50 }], 6).replace(/<[^>]+>/g, '');
    assert(html.includes('50 on #17')); assert(html.includes('wins 1,750')); assert(html.includes('You can place 5 more.'));
    assert(rBetsZone([], 6).includes('Bet on up to 6 tiles')); assert(!rBetsZone([{ pick: 17, bet: 50 }], 6, true).includes('more.'));
  });
});

describe('score chart — ranges and the "You" bar', () => {
  const chart = chips => {
    const keep = S.chips, el = document.createElement('div');
    try { S.chips = chips; _renderScoreDist(el, [5, 1, 1, 3, 2, 1, 4]); } finally { S.chips = keep; }
    return el;
  };
  it('labels every bar with the range the server counts', () => {
    assertDeepEqual([...chart(0).querySelectorAll('.dist-lbl')].map(e => e.textContent), ['0-249', '250+', '500+', '1k+', '2k+', '3k+', '4k+']);
  });
  it('marks the right bar at each edge', () => {
    for (const [chips, i] of [[0, 0], [249, 0], [250, 1], [999, 2], [1000, 3], [3999, 5], [4000, 6], [99999, 6]]) {
      const bars = [...chart(chips).querySelectorAll('.dist-bar')];
      assertEqual(bars.findIndex(b => b.classList.contains('you')), i, `${chips} chips`);
      assertEqual(bars[i].querySelector('.dist-you-lbl').textContent, 'You');
    }
  });
});

describe('Style preference', () => {
  it('Windows XP is the default, Classic is a choice, and Reset All goes back', () => {
    const keep = _ls.getItem(PREFS_KEY);
    try {
      _ls.setItem(PREFS_KEY, '{}'); applyPrefs();
      assert(!document.body.classList.contains('style-classic'), 'default');
      setPick('style', 'classic');
      assert(document.body.classList.contains('style-classic'), 'classic on'); assertEqual(getPref('style'), 'classic');
      resetAllPrefs();
      assert(!document.body.classList.contains('style-classic'), 'reset');
    } finally { keep === null ? _ls.removeItem(PREFS_KEY) : _ls.setItem(PREFS_KEY, keep); applyPrefs(); }
  });
  it('the table is green or maroon, never blue', () => {
    assertDeepEqual(PICKER_ITEMS.felt.options.map(o => o.label), ['Green', 'Maroon']);
  });
  it('the "new look" note offers both links', () => {
    assert(WHATS_NEW.body.includes('toggleStyle(this)')); assert(WHATS_NEW.body.includes('showFeedbackDialog()')); assert(WHATS_NEW.body.includes('Preferences → Style'));
  });
});

// ─── Style button in the "what's new" note ────────────────────────────────────
describe('toggleStyle()', () => {
  it('switches to the old look and back, and says what it will do next', () => {
    const saved = getPref('style'), btn = document.createElement('a');
    try {
      setPick('style', 'default');
      toggleStyle(btn);
      assertEqual(getPref('style'), 'classic'); assert(document.body.classList.contains('style-classic'));
      assertEqual(btn.textContent, 'Use the new look');
      toggleStyle(btn);
      assertEqual(getPref('style'), 'default'); assert(!document.body.classList.contains('style-classic'));
      assertEqual(btn.textContent, 'Use the old look');
    } finally { setPref('style', saved); applyPrefs(); }
  });
  it('Reset All goes back to the new look', () => {
    const saved = getPrefs();
    try { setPick('style', 'classic'); resetAllPrefs(); assert(!document.body.classList.contains('style-classic')); }
    finally { _ls.setItem(PREFS_KEY, JSON.stringify(saved)); applyPrefs(); }
  });
});
