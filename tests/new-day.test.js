// Moving an old tab on to the new day (flow.js) and the day being fixed at page load (core.js).
// tests/harness/day-rollover.js plays the same situations through in a real page.

describe('_shouldStartNewDay', () => {
  it('stays on the same day', () => {
    for (const s of ['intro', 'bj', 'results']) assertEqual(_shouldStartNewDay(0, s, true), false, s);
  });
  it('never goes back a day if the clock changes', () => assertEqual(_shouldStartNewDay(-1, 'intro', true), false));
  it("yesterday's run can still be finished", () => {
    for (const s of ['bj', 'uth', 'roulette', 'ladder', 'borrow', 'choice']) assertEqual(_shouldStartNewDay(1, s, false), false, s);
  });
  it('yesterday moves on from the intro, and from results once the score is in', () => {
    assertEqual(_shouldStartNewDay(1, 'intro', false), true);
    assertEqual(_shouldStartNewDay(1, 'results', true), true);
    assertEqual(_shouldStartNewDay(1, 'results', false), false);
  });
  it('anything older always moves on', () => {
    for (const s of ['bj', 'results', 'borrow']) assertEqual(_shouldStartNewDay(2, s, false), true, s);
  });
});

describe('the day is fixed when the page loads', () => {
  it('getDailySeed does not change when the clock passes midnight', () => {
    const orig = Date.now, before = getDailySeed(), next = _nextDailySeed();
    try {
      Date.now = () => orig() + 86400000;
      assertEqual(getDailySeed(), before);
      assertEqual(_nextDailySeed(), next, 'a loan is still due the day after the run');
      assertEqual(_seedDayIndex(liveSeed()) - _seedDayIndex(before), 1);
    } finally { Date.now = orig; }
  });
  it('the next day is one day later', () => assertEqual(_seedDayIndex(_nextDailySeed()) - _seedDayIndex(getDailySeed()), 1));
});

describe('result colours on the green table', () => {
  it('colFelt picks win, lose and push', () => {
    assertEqual(colFelt(5), 'var(--win-felt)'); assertEqual(colFelt(-5), 'var(--lose-felt)'); assertEqual(colFelt(0), 'var(--cream)');
  });
});
