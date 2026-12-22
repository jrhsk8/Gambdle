// ─── FRIENDS ────────────────────────────────────────────────────────────────
// Friend groups: the Friends window, invite links, and the friends chart on the results screen.
//
// There are no accounts or names. A group is a 6-letter code, and each member picks a symbol (see
// symbols.js) that nobody else in the group has. The server knows a member by their device ID and
// never shows it to anyone. The phone only remembers which codes it joined, in `gambdle_groups`.
// The database side is supabase/friends.sql.

const FRIEND_URL = 'https://gambdle.net/friend?c=';
const FRIEND_MAX_GROUPS = 3; // also enforced by the server
const _FRIEND_ERRORS = {
  taken:    'Someone just took that symbol. Pick another.',
  full:     'That group is full (20 people).',
  missing:  "That group doesn't exist. Check the code.",
  too_many: `You can be in ${FRIEND_MAX_GROUPS} groups at once. Leave one first.`,
};
const _FRIEND_OFFLINE = "Couldn't reach the server. Try again in a moment.";

// What the Friends window is showing.
//   view   'home' (no group yet), 'pick' (choosing a symbol) or 'board'
//   code   the group in view, or null while making a new one
//   board  the last answer from friend_board for that group
//   picked the symbol chosen but not confirmed yet
let _fr = { view: 'home', code: null, board: null, picked: null, msg: '', busy: false };

// ─── SAVED GROUPS ───────────────────────────────────────────────────────────

function myGroups() {
  try {
    const g = JSON.parse(_ls.getItem('gambdle_groups') || '[]');
    return Array.isArray(g) ? g.filter(_validGroupCode) : [];
  } catch (_e) { return []; }
}
function _saveGroups(codes) { _ls.setItem('gambdle_groups', JSON.stringify([...new Set(codes)])); }
const _validGroupCode = c => typeof c === 'string' && /^[A-HJ-NP-Z2-9]{6}$/.test(c);
// Accepts a code or a whole invite link. Returns the code, or null.
function _readGroupCode(text) {
  const c = String(text || '').trim().replace(/^.*[?&](c|friend)=/i, '').slice(0, 6).toUpperCase();
  return _validGroupCode(c) ? c : null;
}

// ─── SERVER ─────────────────────────────────────────────────────────────────

const _friendCall = (fn, body) =>
  sbJson('/rest/v1/rpc/' + fn, { method: 'POST', body: { ...body, p_fingerprint: getDeviceId() }, timeout: 8000 });
const _fetchBoard = code => _friendCall('friend_board', { p_code: code, p_seed: getDailySeed() });

// ─── THE FRIENDS WINDOW ─────────────────────────────────────────────────────

// Opens the window. With a code, goes to that group, or to picking a symbol if not in it yet.
function showFriends(code) {
  closeDropdowns();
  const at = code || (myGroups().includes(_fr.code) ? _fr.code : myGroups()[0]) || null;
  _fr = { view: at ? 'board' : 'home', code: at, board: null, picked: null, msg: '', busy: false };
  openModal({ key: 'friends', title: 'Friends', content: '<div id="friends-body"></div>', boxStyle: 'max-width:440px' });
  _paintFriends();
  if (at) return _loadBoard();
}

async function _loadBoard() {
  const code = _fr.code, board = await _fetchBoard(code);
  if (_fr.code !== code || _fr.view === 'home') return; // moved on while it was loading
  if (!board) _fr.msg = _FRIEND_OFFLINE;
  else if (board.error) {
    // The group is gone: everyone left it.
    _saveGroups(myGroups().filter(c => c !== code));
    _fr = { ..._fr, view: 'home', code: null, msg: _FRIEND_ERRORS[board.error] || _FRIEND_OFFLINE };
  } else {
    _fr.board = board; _fr.msg = '';
    if (board.me) _saveGroups([...myGroups(), code]);
    else { _saveGroups(myGroups().filter(c => c !== code)); _fr.view = 'pick'; }
  }
  _paintFriends();
}

function friendTab(code) { _fr = { ..._fr, view: 'board', code, board: null, picked: null, msg: '' }; _paintFriends(); return _loadBoard(); }
function friendNew() { _fr = { ..._fr, view: 'pick', code: null, board: null, picked: null, msg: '' }; _paintFriends(); }
function friendChangeSymbol() { _fr = { ..._fr, view: 'pick', picked: _fr.board.me, msg: '' }; _paintFriends(); }
function friendBack() { _fr = { ..._fr, view: _fr.board?.me ? 'board' : 'home', msg: '' }; if (_fr.view === 'home' && myGroups().length) return friendTab(myGroups()[0]); _paintFriends(); }
function friendPick(key) { _fr.picked = key; _fr.msg = ''; _paintFriends(); }

function friendEnterCode() {
  const code = _readGroupCode(document.getElementById('friends-code')?.value);
  if (!code) { _fr.msg = 'Codes are 6 letters and numbers.'; _paintFriends(); return; }
  return friendTab(code);
}

// Makes the group, joins it or changes symbol, depending on what is in view.
async function friendConfirm() {
  if (!_fr.picked || _fr.busy) return;
  _fr.busy = true; _paintFriends();
  const res = await _friendCall('friend_join', { p_code: _fr.code, p_symbol: _fr.picked });
  _fr.busy = false;
  if (!res || !res.code) {
    _fr.msg = (res && _FRIEND_ERRORS[res.error]) || _FRIEND_OFFLINE;
    if (res && res.error === 'taken') { _fr.picked = null; return _loadBoard().then(() => { _fr.view = 'pick'; _fr.msg = _FRIEND_ERRORS.taken; _paintFriends(); }); }
    _paintFriends();
    return;
  }
  _saveGroups([...myGroups(), res.code]);
  _fr = { ..._fr, view: 'board', code: res.code, board: null, picked: null, msg: '' };
  _paintFriends();
  await _loadBoard();
  if (S.screen === 'results') fetchScoreDistribution();
}

async function friendLeave() {
  const btn = document.getElementById('friends-leave');
  if (btn && !btn.dataset.sure) { btn.dataset.sure = '1'; btn.textContent = 'Leave for good?'; return; } // asks once
  const code = _fr.code;
  const res = await _friendCallOk('friend_leave', { p_code: code });
  if (!res) { _fr.msg = _FRIEND_OFFLINE; _paintFriends(); return; }
  _saveGroups(myGroups().filter(c => c !== code));
  showFriends();
  if (S.screen === 'results') fetchScoreDistribution();
}
// friend_leave returns nothing, so this only says whether it worked.
async function _friendCallOk(fn, body) {
  const res = await sbFetch('/rest/v1/rpc/' + fn, { method: 'POST', body: { ...body, p_fingerprint: getDeviceId() }, timeout: 8000 });
  return !!(res && res.ok);
}

function copyInvite() { copyText(FRIEND_URL + _fr.code, 'Invite link copied!'); }

// ─── DRAWING THE WINDOW ─────────────────────────────────────────────────────

function _paintFriends() {
  const el = document.getElementById('friends-body');
  if (!el) return;
  const msg = _fr.msg ? `<div class="fr-msg">${_fr.msg}</div>` : '';
  el.innerHTML = (_fr.view === 'pick' ? _friendPickHTML : _fr.view === 'board' ? _friendBoardHTML : _friendHomeHTML)(msg);
}

function _friendHomeHTML(msg) {
  return `<p class="fr-lead">See how your friends did each day. Make a group, send them the link, and everyone picks a symbol.</p>
    <button class="btn-gold fr-wide" onclick="friendNew()">Make a group</button>
    <div class="fr-or">Got a code?</div>
    <div class="fr-code">
      <input id="friends-code" class="fr-input" maxlength="60" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="e.g. K7QX2M" onkeydown="if(event.key==='Enter')friendEnterCode()">
      <button class="act-btn" onclick="friendEnterCode()">Join</button>
    </div>${msg}`;
}

function _friendPickHTML(msg) {
  const b = _fr.board, waiting = _fr.code && !b;
  const taken = new Set((b?.members || []).filter(m => !m.me).map(m => m.symbol));
  const name = _fr.picked ? SYMBOLS[_fr.picked].name : '';
  const title = b?.me ? 'Change your symbol' : _fr.code ? `Join group ${_fr.code}` : 'New group';
  const btn = !_fr.picked ? 'Pick a symbol' : _fr.busy ? 'One moment…' : b?.me ? `Change to ${name}` : _fr.code ? `Join as ${name}` : `Start as ${name}`;
  return `<div class="fr-head">${title}</div>
    <p class="fr-lead">Your friends will see this instead of a name.</p>
    <div class="fr-grid">${Object.keys(SYMBOLS).map(k => `<button class="fr-sym${k === _fr.picked ? ' on' : ''}" ${taken.has(k) || waiting ? 'disabled' : ''} title="${SYMBOLS[k].name}${taken.has(k) ? ' (taken)' : ''}" onclick="friendPick('${k}')">${symbolHTML(k)}</button>`).join('')}</div>
    ${msg}
    <div class="act-btns fr-btns">
      <button class="act-btn" onclick="friendBack()">Back</button>
      <button class="act-btn primary" ${_fr.picked && !_fr.busy ? '' : 'disabled'} onclick="friendConfirm()">${btn}</button>
    </div>`;
}

function _friendBoardHTML(msg) {
  const groups = myGroups(), b = _fr.board;
  const tabs = groups.length ? `<div class="fr-tabs">${groups.map((c, i) => `<button class="fr-tab${c === _fr.code ? ' on' : ''}" onclick="friendTab('${c}')">Group ${i + 1}</button>`).join('')}
    ${groups.length < FRIEND_MAX_GROUPS ? '<button class="fr-tab" title="Make or join another group" onclick="friendAdd()">+</button>' : ''}</div>` : '';
  if (!b) return `${tabs}<div class="fr-table fr-wait">${msg || 'Loading…'}</div>`;
  const today = m => m.today != null ? fmt(m.today) : m.done ? 'Done' : 'Not yet';
  const rows = b.members.map(m => `<div class="fr-row${m.me ? ' me' : ''}">
      ${symbolHTML(m.symbol)}<span class="fr-name">${SYMBOLS[m.symbol]?.name || '?'}${m.me ? '<span class="fr-you"> (you)</span>' : ''}</span>
      <span class="${m.today != null ? 'fr-num' : 'fr-dim'}">${today(m)}</span><span>${fmt(m.week)}</span><span>${m.streak}</span>
    </div>`).join('');
  const note = b.members.length === 1 ? 'Just you so far. Send your friends the link.' : b.done ? '' : "Today's scores show once you finish.";
  return `${tabs}
    <div class="fr-table">
      <div class="fr-row fr-th"><span></span><span></span><span>Today</span><span>Week</span><span>Streak</span></div>
      ${rows}
    </div>
    ${note ? `<div class="fr-note">${note}</div>` : ''}${msg}
    <button class="btn-gold fr-wide" onclick="copyInvite()">Copy invite link</button>
    <div class="act-btns fr-btns">
      <button class="act-btn" onclick="friendChangeSymbol()">Change symbol</button>
      <button class="act-btn" id="friends-leave" onclick="friendLeave()">Leave group</button>
    </div>
    <div class="fr-foot">Group code: <b>${_fr.code}</b></div>`;
}
// The + tab: back to the first page, where a group can be made or joined.
function friendAdd() { _fr = { ..._fr, view: 'home', code: null, board: null, msg: '' }; _paintFriends(); }

// ─── INVITE LINKS ───────────────────────────────────────────────────────────
// gambdle.net/friend?c=CODE (friend.html) sends people to the game with ?friend=CODE. Opens the group
// and takes the code out of the address, so a refresh doesn't open it again.
function openInviteLink() {
  const params = new URLSearchParams(location.search);
  const code = _readGroupCode(params.get('friend'));
  if (!params.has('friend')) return;
  history.replaceState(null, '', location.pathname);
  if (code) return showFriends(code);
}

// ─── FRIENDS CHART ON THE RESULTS SCREEN ────────────────────────────────────
// The score chart shows everyone at first. The button beside its title swaps to friends and back, and
// the last choice is remembered for next time.
const _friendChartOn = () => !_backlogSeed && myGroups().length > 0 && _ls.getItem('gambdle_chart') === 'friends';

function toggleFriendChart() {
  if (!myGroups().length) { showFriends(); return; }
  _ls.setItem('gambdle_chart', _friendChartOn() ? 'everyone' : 'friends');
  fetchScoreDistribution();
}

// PURE: who to show, best first and at most `max`. The player always stays in.
function _friendBars(members, max = 8) {
  const top = members.slice(0, max), me = members.find(m => m.me);
  if (me && !top.includes(me)) top[top.length - 1] = me;
  return top;
}

// Loads the group and draws it. `sent` is the score being submitted: the server only shows friends'
// scores once it has yours. Returns false if it couldn't, so the normal chart can be shown instead.
async function showFriendChart(sent) {
  await sent;
  const code = myGroups().includes(_fr.code) ? _fr.code : myGroups()[0];
  const board = await _fetchBoard(code);
  if (!board || !board.me) return false;
  const el = document.getElementById('dist-chart'), title = document.getElementById('dist-title');
  if (!el || !_friendChartOn()) return true;
  title.textContent = 'Your Friends Today';
  if (board.members.length === 1) {
    el.innerHTML = `<button class="act-btn fr-invite" onclick="showFriends('${code}')">Just you so far. Invite friends</button>`;
    return true;
  }
  const bars = _friendBars(board.members);
  const most = Math.max(1, ...bars.map(m => m.today || 0));
  el.innerHTML = `<div class="dist-bars fr-bars" onclick="showFriends('${code}')" title="See the group">${bars.map(m => `
    <div class="dist-bar${m.me ? ' you' : ''}${m.done ? '' : ' fr-none'}" style="height:${m.done ? Math.max((m.today || 0) / most * 100, 5) : 0}%">
      <span class="dist-count">${m.done ? fmtK(m.today || 0) : '…'}</span><span class="dist-lbl">${symbolHTML(m.symbol)}</span>
    </div>`).join('')}</div>`;
  return true;
}
