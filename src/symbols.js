// ─── FRIEND SYMBOLS ─────────────────────────────────────────────────────────
// The pictures players pick instead of a name in a friend group. Drawn for the game on a 32 by 32
// grid. The key is what the server stores, so never rename one. A new symbol also has to be added to
// the list in supabase/friends.sql.

// ─── SHADING ────────────────────────────────────────────────────────────────
// Pictures here and in icons.js are drawn with flat colours and a black SYMBOL_LINE. finishArt() then
// gives them the soft Windows XP look: each shape is shaded from light to dark, and its outline
// becomes a thin, darker version of its own colour.
const SYMBOL_LINE = 'stroke="#1a1814" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"';

// Moves a colour towards white (k above 0) or black (k below 0).
function _tint(hex, k) {
  const to = k > 0 ? 255 : 0;
  return '#' + [1, 3, 5].map(i => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - Math.abs(k)) + to * Math.abs(k)).toString(16).padStart(2, '0')).join('');
}
const _shades = new Set();
function finishArt(art) {
  return art
    // a shape with an outline
    .replaceAll(SYMBOL_LINE, '@line')
    .replace(/@line([^>]*?)fill="(#[0-9a-f]{6})"/g, (_, rest, c) => {
      _shades.add(c);
      return `stroke="${_tint(c, -0.55)}" stroke-width="1.1" stroke-linejoin="round" stroke-linecap="round"${rest}fill="url(#sh${c.slice(1)})"`;
    })
    .replaceAll('@line', SYMBOL_LINE.replace('1.8', '1.2'))
    // a thick line drawn over a black one: thin the black edge and tint it to match
    .replace(/stroke="#1a1814" stroke-width="([\d.]+)"([^>]*\/>\s*<(?:path|circle)[^>]*?stroke="(#[0-9a-f]{6})" stroke-width="([\d.]+)")/g,
      (all, w, rest, c, inner) => +w > +inner ? `stroke="${_tint(c, -0.55)}" stroke-width="${+inner + 1.8}"${rest}` : all);
}
// The shading itself, once per colour, in a hidden SVG the pictures refer to.
function addArtShading() {
  document.body.insertAdjacentHTML('afterbegin', `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>${[..._shades].map(c =>
    `<linearGradient id="sh${c.slice(1)}" x2="0.25" y2="1"><stop stop-color="${_tint(c, 0.3)}"/><stop offset=".45" stop-color="${c}"/><stop offset="1" stop-color="${_tint(c, -0.22)}"/></linearGradient>`).join('')}
    <linearGradient id="chip-edge" x2="0" y2="1"><stop stop-color="#fff" stop-opacity=".3"/><stop offset=".4" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".38"/></linearGradient>
    <linearGradient id="chip-ring" x2="0" y2="1"><stop stop-color="#000" stop-opacity=".55"/><stop offset=".55" stop-color="#000" stop-opacity=".3"/><stop offset="1" stop-color="#fff" stop-opacity=".25"/></linearGradient>
    <radialGradient id="chip-dome" cy=".22" r=".85"><stop stop-color="#fff" stop-opacity=".34"/><stop offset=".45" stop-color="#fff" stop-opacity=".04"/><stop offset="1" stop-color="#000" stop-opacity=".3"/></radialGradient></defs></svg>`);
}

const SYMBOLS = {
  spade:     { name: 'Spade',      art: `<path ${SYMBOL_LINE} fill="#35322b" d="M16 3C13 8 4 12.5 4 19.2c0 3.6 2.6 6 5.7 6 2 0 3.6-.9 4.6-2.4-.2 2.6-1.2 4.4-3.3 5.9h10c-2.1-1.5-3.1-3.3-3.3-5.9 1 1.5 2.6 2.4 4.6 2.4 3.1 0 5.7-2.4 5.7-6C28 12.5 19 8 16 3z"/><path fill="none" stroke="#8d8778" stroke-width="1.6" stroke-linecap="round" d="M8 18c.6-2 2.3-3.8 4.3-5.5"/>` },
  heart:     { name: 'Heart',      art: `<path ${SYMBOL_LINE} fill="#d5332b" d="M16 28C9 22 4 17.5 4 11.8 4 8 6.8 5.2 10.2 5.2c2.4 0 4.6 1.3 5.8 3.5 1.2-2.2 3.4-3.5 5.8-3.5C25.2 5.2 28 8 28 11.8 28 17.5 23 22 16 28z"/><path fill="none" stroke="#ffb3a6" stroke-width="2" stroke-linecap="round" d="M7.5 11.5c.1-1.6 1.2-2.7 2.7-2.8"/>` },
  diamond:   { name: 'Diamond',    art: `<path ${SYMBOL_LINE} fill="#2f7fd0" d="M16 3l10.5 13L16 29 5.5 16z"/><path fill="#7fb8ee" d="M16 6.2V16H8z"/><path fill="#1f5fa6" d="M16 25.8V16h8z"/>` },
  club:      { name: 'Club',       art: `<path ${SYMBOL_LINE} fill="#2f8a4a" d="M16 3.5a6 6 0 0 1 5.3 8.8 6 6 0 1 1-3.7 10.1c.2 2.7 1.2 4.7 3.4 6.3H11c2.2-1.6 3.2-3.6 3.4-6.3a6 6 0 1 1-3.7-10.1A6 6 0 0 1 16 3.5z"/><path fill="none" stroke="#9fdcae" stroke-width="1.8" stroke-linecap="round" d="M12.8 8.8c.3-1.3 1.2-2.2 2.5-2.5"/>` },
  chip:      { name: 'Chip',       art: `<circle ${SYMBOL_LINE} cx="16" cy="16" r="12.5" fill="#2e8b57"/><circle cx="16" cy="16" r="10.3" fill="none" stroke="#fbf5dc" stroke-width="3.6" stroke-dasharray="5.39 5.39"/><circle ${SYMBOL_LINE} cx="16" cy="16" r="7" fill="#256f46"/><path fill="none" stroke="#8fd3a9" stroke-width="1.6" stroke-linecap="round" d="M12 14.5c.7-1.7 2-2.7 3.7-2.9"/>` },
  dice:      { name: 'Dice',       art: `<rect ${SYMBOL_LINE} x="5" y="5" width="22" height="22" rx="4.5" fill="#fffaf0"/><path fill="#d8cfb4" d="M25.9 9v14a3 3 0 0 1-3 3H9.5c9.5-.4 15.5-6 16.4-17z"/><g fill="#c6291f"><circle cx="10.8" cy="10.8" r="2.3"/><circle cx="21.2" cy="10.8" r="2.3"/><circle cx="16" cy="16" r="2.3"/><circle cx="10.8" cy="21.2" r="2.3"/><circle cx="21.2" cy="21.2" r="2.3"/></g>` },
  seven:     { name: 'Lucky 7',    art: `<path ${SYMBOL_LINE} fill="#d5332b" d="M6.5 4.5h19.5v5.2C20.5 15.5 18 21 17.5 28h-7c.5-6.5 3-12 7.2-16.7h-6v2.2H6.5z"/><path fill="none" stroke="#ffb3a6" stroke-width="1.6" stroke-linecap="round" d="M9 7h13.5"/>` },
  cherries:  { name: 'Cherries',   art: `<path fill="none" stroke="#1a1814" stroke-width="4" stroke-linecap="round" d="M10.5 18C11 12 14 8 20 5M21.5 19c.5-5-.2-10-1.5-14"/><path fill="none" stroke="#4a9a3f" stroke-width="1.8" stroke-linecap="round" d="M10.5 18C11 12 14 8 20 5M21.5 19c.5-5-.2-10-1.5-14"/><path ${SYMBOL_LINE} fill="#4fae48" d="M20 5c3-2.5 6.5-2 8.5.5-2.5 2.3-6 2.5-8.5-.5z"/><circle ${SYMBOL_LINE} cx="10" cy="22.5" r="6" fill="#d5332b"/><circle ${SYMBOL_LINE} cx="22" cy="23" r="6" fill="#d5332b"/><path fill="none" stroke="#ffb3a6" stroke-width="1.8" stroke-linecap="round" d="M7 21.5c.3-1.2 1-1.9 2.1-2.1M19 22c.3-1.2 1-1.9 2.1-2.1"/>` },
  bell:      { name: 'Bell',       art: `<circle ${SYMBOL_LINE} cx="16" cy="26" r="3" fill="#b57b1b"/><path ${SYMBOL_LINE} fill="#f0b92e" d="M16 3.5c1.5 0 2.5 1 2.5 2.4 4 1.2 5.7 4.5 5.9 8.6.2 4.3 1 6.3 3.6 8.5v2H4v-2c2.6-2.2 3.4-4.2 3.6-8.5.2-4.1 1.9-7.4 5.9-8.6 0-1.4 1-2.4 2.5-2.4z"/><path fill="none" stroke="#fff0b5" stroke-width="2" stroke-linecap="round" d="M11.2 15c.1-2.8.9-4.6 2.5-5.6"/>` },
  horseshoe: { name: 'Horseshoe',  art: `<path fill="none" stroke="#1a1814" stroke-width="9.6" d="M8.5 27.5C5 16 6.5 7.5 16 7.5S27 16 23.5 27.5"/><path fill="none" stroke="#8fa3b8" stroke-width="6" d="M9 25.9C6 16 7 7.5 16 7.5S26 16 23 25.9"/><g fill="#1a1814"><circle cx="7.7" cy="19" r="1.2"/><circle cx="8.3" cy="13" r="1.2"/><circle cx="12" cy="8.6" r="1.2"/><circle cx="20" cy="8.6" r="1.2"/><circle cx="23.7" cy="13" r="1.2"/><circle cx="24.3" cy="19" r="1.2"/></g>` },
  clover:    { name: 'Clover',     art: `<path fill="none" stroke="#1a1814" stroke-width="4.4" stroke-linecap="round" d="M16 16c.5 5 2 8.5 5 12"/><path fill="none" stroke="#3b9b45" stroke-width="2" stroke-linecap="round" d="M16 16c.5 5 2 8.5 5 12"/><g ${SYMBOL_LINE} fill="#46b04f"><path d="M15.5 15C10 14.5 6.5 12.5 6.5 9c0-2 1.5-3.5 3.5-3.5 1 0 1.8.4 2.3 1C12.5 5 13.5 3.5 15 3.8c1.9.4 2.5 5.2.5 11.2z" transform="rotate(-8 15 15)"/><path d="M15.5 15C10 14.5 6.5 12.5 6.5 9c0-2 1.5-3.5 3.5-3.5 1 0 1.8.4 2.3 1C12.5 5 13.5 3.5 15 3.8c1.9.4 2.5 5.2.5 11.2z" transform="rotate(82 15.7 15.4)"/><path d="M15.5 15C10 14.5 6.5 12.5 6.5 9c0-2 1.5-3.5 3.5-3.5 1 0 1.8.4 2.3 1C12.5 5 13.5 3.5 15 3.8c1.9.4 2.5 5.2.5 11.2z" transform="rotate(172 15.9 15.5)"/><path d="M15.5 15C10 14.5 6.5 12.5 6.5 9c0-2 1.5-3.5 3.5-3.5 1 0 1.8.4 2.3 1C12.5 5 13.5 3.5 15 3.8c1.9.4 2.5 5.2.5 11.2z" transform="rotate(262 15.5 15.7)"/></g>` },
  crown:     { name: 'Crown',      art: `<path ${SYMBOL_LINE} fill="#f0b92e" d="M4 9.5l6 5.5 6-10 6 10 6-5.5-2.5 16h-19z"/><path fill="#c98a1e" d="M6.3 21.2h19.4l-.6 3.6H6.9z"/><circle ${SYMBOL_LINE} cx="16" cy="18" r="2.3" fill="#d5332b"/><circle cx="10" cy="18.7" r="1.5" fill="#2f7fd0"/><circle cx="22" cy="18.7" r="1.5" fill="#2f7fd0"/>` },
  star:      { name: 'Star',       art: `<path ${SYMBOL_LINE} fill="#ffd23c" d="M16 3l3.9 8.4 9.1 1.1-6.7 6.3 1.7 9.1L16 23.4 8 27.9l1.7-9.1L3 12.5l9.1-1.1z"/><path fill="none" stroke="#fff6c9" stroke-width="1.8" stroke-linecap="round" d="M8.5 14.2l5-.7L15.5 9"/>` },
  whale:     { name: 'Whale',      art: `<path fill="none" stroke="#1a1814" stroke-width="4" stroke-linecap="round" d="M12 9.5V6M12 6C11 4 9 3.5 7.5 4.5M12 6c1-2 3-2.5 4.5-1.5"/><path fill="none" stroke="#7cc4f0" stroke-width="1.8" stroke-linecap="round" d="M12 9.5V6M12 6C11 4 9 3.5 7.5 4.5M12 6c1-2 3-2.5 4.5-1.5"/><path ${SYMBOL_LINE} fill="#3f86c9" d="M3 18.5C3 13.5 7 11 12.5 11c6 0 8 4.5 11.3 4.5 1.2 0 1.7-.8 1.7-2-2.3-.3-3.5-2-3.5-4 2 0 3.7.8 4.5 2.3.8-1.5 2-2.3 4-2.3 0 2.5-1 4-2.7 4.5C28.5 21 24 27 14.5 27 7 27 3 23.5 3 18.5z"/><path fill="#d6ebfa" d="M4.2 21c5 1 11 .8 15.3 3.7-1.5.9-3.2 1.3-5 1.3-5.7 0-9.3-2.1-10.3-5z"/><circle cx="8.3" cy="17.3" r="1.4" fill="#1a1814"/>` },
  gold:      { name: 'Gold Bar',   art: `<path ${SYMBOL_LINE} fill="#f0b92e" d="M9 11h12l7 5.5V23l-4.5 2.5H4V19z"/><path fill="#ffe28a" d="M9.3 12h11.4l5.6 4.4-3 1.7H5.6z"/><path ${SYMBOL_LINE} fill="none" d="M4 19h19.5L28 16.5M23.5 19v6.5"/><path fill="none" stroke="#b57b1b" stroke-width="1.6" stroke-linecap="round" d="M9 22.3h9"/>` },
  coins:     { name: 'Coins',      art: `<g ${SYMBOL_LINE}><path fill="#d99a22" d="M4 21v4c0 1.9 4 3.3 8.5 3.3S21 26.9 21 25v-4z"/><ellipse cx="12.5" cy="21" rx="8.5" ry="3.5" fill="#f0b92e"/><path fill="#d99a22" d="M6 15.5V19c0 1.9 4 3.3 8.5 3.3S23 20.9 23 19v-3.5z"/><ellipse cx="14.5" cy="15.5" rx="8.5" ry="3.5" fill="#f0b92e"/><path fill="#d99a22" d="M10 9v3.7c0 1.9 4 3.3 8.5 3.3s8.5-1.4 8.5-3.3V9z"/><ellipse cx="18.5" cy="9" rx="8.5" ry="4" fill="#ffd95e"/></g><path fill="none" stroke="#fff6c9" stroke-width="1.6" stroke-linecap="round" d="M13.5 8.5c1-1 2.7-1.5 4.5-1.6"/>` },
  lemon:     { name: 'Lemon',      art: `<path ${SYMBOL_LINE} fill="#ffe046" d="M4.5 25.5c-1-1.5-.6-2.7.3-3.5C3.5 14 9 6.5 17.5 5.5c2-.2 3.9.1 5.4.7 1.3-1 3-1.2 4.3.1 1.3 1.3 1.1 3 .1 4.3 1.9 5-.1 11.5-5 14.9C17 29 10.5 29 7.3 26.7c-.9.6-2 .2-2.8-1.2z"/><path fill="none" stroke="#fffbd0" stroke-width="2.2" stroke-linecap="round" d="M9 17c1-3.7 3.5-6.2 7-7.2"/><path fill="none" stroke="#d1a612" stroke-width="1.6" stroke-linecap="round" d="M23.8 17c-.8 2.7-2.4 4.7-4.6 6"/>` },
  flame:     { name: 'Flame',      art: `<path ${SYMBOL_LINE} fill="#ef6a1f" d="M17 3c1 5-1 7-3.5 9.5-.8-1-1.2-2-1.2-3.3C8 12.5 5.5 16 5.5 19.5 5.5 25 10 29 16 29s10.5-4 10.5-9.8C26.5 12.5 20 9.5 17 3z"/><path fill="#ffd23c" d="M16.5 13.5c.3 3-1.3 4.3-2.9 5.9-.6-.6-.9-1.2-1-2-1.7 1.5-2.5 3-2.5 4.6 0 3.2 2.6 5.5 5.9 5.5s5.9-2.2 5.9-5.5c0-3.7-3.9-4.7-5.4-8.5z"/>` },
  skull:     { name: 'Skull',      art: `<path ${SYMBOL_LINE} fill="#f6efda" d="M16 3.5C9 3.5 4.5 8 4.5 14c0 3.8 1.7 6.3 4.5 8v4.5c0 1.2.8 2 2 2h9c1.2 0 2-.8 2-2V22c3.3-1.7 5.5-4.2 5.5-8 0-6-4.5-10.5-11.5-10.5z"/><circle cx="11.3" cy="15" r="3.2" fill="#1a1814"/><circle cx="20.7" cy="15" r="3.2" fill="#1a1814"/><path fill="#1a1814" d="M16 18.5l1.8 3h-3.6z"/><path ${SYMBOL_LINE} d="M13 25v3M16 25v3M19 25v3" fill="none"/>` },
  hat:       { name: 'Top Hat',    art: `<path ${SYMBOL_LINE} fill="#35322b" d="M9 5.5c4-1.5 10-1.5 14 0L22 23H10z"/><path fill="#c6291f" d="M9.7 17.5h12.6l-.3 4.5H10z"/><ellipse ${SYMBOL_LINE} cx="16" cy="24" rx="13" ry="3.6" fill="#35322b"/><path fill="#c6291f" d="M10 21.8c3.5 1.3 8.5 1.3 12 0l.1-2H9.9z"/><path fill="none" stroke="#8d8778" stroke-width="1.6" stroke-linecap="round" d="M12 8.5l.4 6"/>` },
};

for (const k in SYMBOLS) SYMBOLS[k].art = finishArt(SYMBOLS[k].art);

// The SVG for a symbol. Size it with CSS (.sym). Unknown keys give an empty box, so a newer symbol
// can't break an old page.
function symbolHTML(key, cls = '') {
  const s = SYMBOLS[key];
  return `<svg class="sym ${cls}" viewBox="0 0 32 32" role="img" aria-label="${s ? s.name : ''}">${s ? s.art : ''}</svg>`;
}
