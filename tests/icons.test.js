describe('icon()', () => {
  it('returns an <svg> for a known icon', () => {
    const html = icon('cards');
    assert(html.startsWith('<svg'), 'is an svg');
    assert(html.includes('class="ic '), 'has .ic class');
    assert(html.includes('aria-hidden="true"'), 'decorative');
  });
  it('uses a friend symbol when there is no icon of that name', () => {
    assert(icon('crown').startsWith('<svg'), 'crown comes from symbols.js');
  });
  it('applies an extra class', () => {
    assert(icon('cards', {cls:'big'}).includes('class="ic big"'), 'extra class present');
  });
  it('returns empty string for an unknown icon', () => {
    assertEqual(icon('does-not-exist'), '');
  });
  it('every icon the game asks for exists', () => {
    for (const t of CHIP_TIERS) assert(icon(t.icon), `tier icon ${t.icon}`);
    for (const n of ['cards','spade','target','ladder','lifebuoy','shuffle','eye','gear','user','envelope','lock','star','flame','skull','coins','diamond','x-circle','magnifying-glass','lightbulb','clipboard-text','speaker-simple-high','speaker-simple-x','chip','dice','chart-bar','cowboy-hat'])
      assert(icon(n), n);
  });
});
