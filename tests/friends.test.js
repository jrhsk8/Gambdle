// ─── Friend groups ────────────────────────────────────────────────────────────
// The parts of src/friends.js that don't need the server, plus the symbols. The database side
// (supabase/friends.sql) can't run here.

function withGroups(codes, fn) {
  const saved = _ls.getItem('gambdle_groups'), chart = _ls.getItem('gambdle_chart'), fr = _fr;
  codes === null ? _ls.removeItem('gambdle_groups') : _ls.setItem('gambdle_groups', typeof codes === 'string' ? codes : JSON.stringify(codes));
  try { return fn(); } finally {
    saved === null ? _ls.removeItem('gambdle_groups') : _ls.setItem('gambdle_groups', saved);
    chart === null ? _ls.removeItem('gambdle_chart') : _ls.setItem('gambdle_chart', chart);
    _fr = fr;
  }
}
const _member = (symbol, today, extra = {}) => ({ symbol, today, done: today != null, me: false, week: 0, streak: 0, ...extra });

describe('Friends: symbols', () => {
  it('there are 20, each with a name and a picture', () => {
    const keys = Object.keys(SYMBOLS);
    assertEqual(keys.length, 20, 'one for each person in a full group');
    for (const k of keys) {
      assert(/^[a-z]+$/.test(k), `${k} is a plain key`);
      assert(SYMBOLS[k].name && SYMBOLS[k].art.includes('<'), k);
    }
    assertEqual(new Set(keys.map(k => SYMBOLS[k].name)).size, 20, 'no two share a name');
  });
  it('an unknown symbol draws an empty box and does not crash', () => {
    assert(symbolHTML('from-the-future').startsWith('<svg'));
  });
});

describe('Friends: codes and saved groups', () => {
  it('reads a code from what people paste', () => {
    assertEqual(_readGroupCode('K7QX2M'), 'K7QX2M');
    assertEqual(_readGroupCode(' k7qx2m '), 'K7QX2M');
    assertEqual(_readGroupCode('https://gambdle.net/friend?c=K7QX2M'), 'K7QX2M');
    assertEqual(_readGroupCode('https://gambdle.net/?friend=k7qx2m&x=1'), 'K7QX2M');
    for (const bad of ['', null, 'K7QX2', 'K7QX0M', 'K7QXIM', '<b>hey</b>']) assertEqual(_readGroupCode(bad), null, String(bad));
  });
  it('ignores a damaged save', () => {
    withGroups('{oops', () => assertDeepEqual(myGroups(), []));
    withGroups(['K7QX2M', 5, '<img>'], () => assertDeepEqual(myGroups(), ['K7QX2M']));
  });
});

describe('Friends: window', () => {
  it('greys taken symbols, but not your own', () => {
    _fr = { view: 'pick', code: 'K7QX2M', board: { me: 'star', members: [_member('spade', null), _member('star', null, { me: true })] }, picked: 'star', msg: '', busy: false };
    const el = document.createElement('div'); el.innerHTML = _friendPickHTML('');
    assertDeepEqual([...el.querySelectorAll('.fr-sym:disabled')].map(b => b.title), ['Spade (taken)']);
    assert(el.textContent.includes('Change to Star'));
  });
  it("hides today's scores until the player has finished", () => {
    withGroups(['K7QX2M'], () => {
      _fr = { view: 'board', code: 'K7QX2M', picked: null, msg: '', busy: false, board: { me: 'star', done: false,
        members: [_member('spade', null, { done: true, week: 900 }), _member('star', null, { me: true })] } };
      const html = _friendBoardHTML('');
      assert(html.includes('>Done<') && html.includes('>Not yet<'));
      assert(html.includes('once you finish'));
    });
  });
});

describe('Friends: results chart', () => {
  it('shows everyone at first, then remembers the last choice', () => {
    const real = fetchScoreDistribution;
    fetchScoreDistribution = () => {};
    try {
      withGroups(['K7QX2M'], () => {
        _ls.removeItem('gambdle_chart');
        assert(!_friendChartOn(), 'everyone by default, even in a group');
        toggleFriendChart();
        assert(_friendChartOn(), 'switched to friends'); assertEqual(_ls.getItem('gambdle_chart'), 'friends', 'saved');
        toggleFriendChart();
        assert(!_friendChartOn(), 'and back'); assertEqual(_ls.getItem('gambdle_chart'), 'everyone', 'saved');
      });
    } finally { fetchScoreDistribution = real; }
  });
  it('needs a group, and never shows on archive days', () => {
    withGroups(null, () => { _ls.setItem('gambdle_chart', 'friends'); assert(!_friendChartOn(), 'no group'); });
    withGroups(['K7QX2M'], () => {
      _ls.setItem('gambdle_chart', 'friends');
      const saved = _backlogSeed;
      _setBacklogSeedForTest(20260801);
      try { assert(!_friendChartOn(), 'archive day'); } finally { _setBacklogSeedForTest(saved); }
    });
  });
  it('shows the top 8 and always keeps the player', () => {
    const all = Object.keys(SYMBOLS).slice(0, 12).map((k, i) => _member(k, 5000 - i * 100, { me: i === 10 }));
    const bars = _friendBars(all);
    assertEqual(bars.length, 8);
    assert(bars[7].me, 'the player takes the last place');
    assertEqual(_friendBars(all.slice(0, 3)).length, 3);
  });
});
