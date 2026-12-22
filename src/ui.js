// Shared drawing helpers: numbers, cards, buttons, bet controls and sharing, plus ways to update
// part of the screen without redrawing it. See .claude/ARCHITECTURE.md.

// ─── UI HELPERS ───────────────────────────────────────────
const fmt=n=>n.toLocaleString();
// Shortens big numbers: 1500 is 1.5k, 100000 is 100k, 1250000 is 1.25m. Below 1,000 is shown in
// full.
function fmtK(n){
  const a=Math.abs(n);
  if(a<1000) return fmt(n);
  const sgn=n<0?'-':'';
  let div=a<1e6?1e3:1e6, unit=a<1e6?'k':'m';
  let v=Math.round(a/div*100)/100;
  if(unit==='k'&&v>=1000){ v=Math.round(v/1000*100)/100; unit='m'; } // 999,999 becomes 1m, not 1000k
  const s=Number.isInteger(v)?String(v):v.toFixed(2).replace(/0+$/,'').replace(/\.$/,'');
  return sgn+s+unit;
}
const sign=n=>n>=0?'+'+fmt(n):fmt(n);
const col=n=>n>0?'#0b7326':n<0?'#b81c1c':'#000';
// The same for text straight on the green table, where the colours above are too dark to read.
const colFelt=n=>n>0?'var(--win-felt)':n<0?'var(--lose-felt)':'var(--cream)';

// ─── CHIP DISPLAY (chip_div modifier) ───────────────────────────────────────
// Some days show chips at a fraction of their real value, e.g. 1000 chips shown as 10. Only what's
// on screen changes. Balances, payouts and scores always use the real numbers. The results screen
// and lifetime totals show real numbers too.
// cfmt, cfmtK and csign are the scaled versions of fmt, fmtK and sign. On a normal day they are
// identical.
const CHIP_SCALE_SCREENS = new Set(['intro','bj','uth','poker','roulette','ladder','borrow']);
function chipScale(){ return getMod('chip_div') || 1; }
function chipDispDiv(){ return CHIP_SCALE_SCREENS.has(S.screen) ? chipScale() : 1; }
// Formats a chip amount for display. `short` uses k and m, and `sign` adds a + to positive numbers.
function chipDisp(n, { short=false, sign=false } = {}){
  const d=chipDispDiv();
  const v = d===1 ? n : Math.round(n/d*100)/100;
  if(short) return fmtK(v);
  const s=v.toLocaleString(undefined,{maximumFractionDigits:2});
  return sign && v>=0 ? '+'+s : s;
}
function cfmt(n){ return chipDisp(n); }
function cfmtK(n){ return chipDisp(n,{short:true}); }
function csign(n){ return chipDisp(n,{sign:true}); }

// Maps suit symbols to CSS classes for coloring (red suits get a different color than black).
const SUIT_CLS={'♠':'suit-s','♥':'suit-h','♦':'suit-d','♣':'suit-c'};
function cardHTML(c,sz='md',ex='',dl=0,anim=true){
  if(c==='back')return`<div class="card ${sz} back" style="${ex}"></div>`;
  const cl=(RED_S.has(c.s)?'red':'blk')+' '+(SUIT_CLS[c.s]||'suit-s');
  const ds=anim&&dl?`animation-delay:${dl}s`:'';
  // The invisible character U+FE0E stops iPhones from showing suits as colour emoji. It's only
  // added when drawing. The card's own value doesn't include it.
  const s=c.s+'︎';
  return`<div class="card ${sz} ${cl}${anim?' deal-anim':''}" style="${ds}${ex?';'+ex:''}">
    <div class="ctl"><span class="ct-r" data-r="${c.r}">${c.r}</span><span class="ct-s">${s}</span></div>
    <div class="cbody"><span class="csuit">${s}</span></div>
    <div class="cbr"><span class="ct-r" data-r="${c.r}">${c.r}</span><span class="ct-s">${s}</span></div>
  </div>`;
}

// Draws cards, optionally sliding in one after another.
//   animFrom  the first card to animate. ANIM_NONE means none, 0 means all.
//   interval, base  seconds between cards, and before the first
//   ex        extra CSS for each card: text, or a function (card, index)
function renderCards(cards, sz, animFrom=ANIM_NONE, interval=0, base=0, ex='') {
  return cards.map((c, i) => {
    const n = i >= animFrom;
    const exStr = typeof ex === 'function' ? ex(c, i) : ex;
    return cardHTML(c, sz, exStr, n ? (i - animFrom) * interval + base : 0, n);
  }).join('');
}

// A betting chip: coloured edge with six pairs of stripes, a pressed-in ring, then a smooth face for the
// number, lit from above. The colours come from the .ch-10 to .ch-1000 rules in styles.css, and the
// shading (chip-…) from addArtShading() in symbols.js.
const CHIP_FACE='<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="31.5" fill="#14120e"/><circle cx="32" cy="32" r="30.6" fill="var(--c-face)"/>'
  +[0,60,120,180,240,300].map(a=>`<g transform="rotate(${a} 32 32)"><path fill="var(--c-mark)" d="M26.16 1.96A30.6 30.6 0 0 1 32 1.4L32 8.5A23.5 23.5 0 0 0 27.52 8.93z"/><path fill="var(--c-stripe)" d="M32 1.4A30.6 30.6 0 0 1 37.84 1.96L36.48 8.93A23.5 23.5 0 0 0 32 8.5z"/></g>`).join('')
  +'<circle cx="32" cy="32" r="30.6" fill="url(#chip-edge)"/><circle cx="32" cy="32" r="24" fill="url(#chip-ring)"/><circle cx="32" cy="32" r="21.8" fill="var(--c-face)"/>'
  +'<circle cx="32" cy="32" r="21.8" fill="url(#chip-dome)"/><circle cx="32" cy="32" r="21.4" fill="none" stroke="#fff" stroke-width=".7" opacity=".28"/></svg>';
// betAmtHTML (optional) overrides the contents of the bet-amount box; when omitted it shows the
// default "Bet <value>" readout (#bv). UTH passes its Ante+Blind+total summary here instead.
function chipSel(maxC,curBet,denoms,extraBtn='',betAmtHTML){
  const div=chipDispDiv();
  // chip_div day: collapse to a single chip worth `div` internally (shown as "1"), wearing the grey
  // 10-chip's look. data-v / addChip stay in internal units, so all the bet-cap math is unchanged.
  const ds = div>1 ? [div] : (denoms||[10,25,50,100,250,500,1000]);
  const btns=ds.map(d=>`<button class="chbtn ${div>1?'ch-10':'ch-'+d}" data-v="${d}" onclick="addChip(${d})" ${curBet+d>maxC?'disabled':''}>${CHIP_FACE}<span>${div>1?d/div:d}</span></button>`).join('');
  // Uses the same HTML as betInlay so the bet box looks identical on every screen. #bv is the
  // number that gets updated as the bet changes.
  const amt=betAmtHTML!=null?betAmtHTML
    :`<span>Bet</span><span id="${DOM.betVal}">${cfmt(curBet)}</span>`;
  // Clear sits to the LEFT of the bet box; All In stays on the right. extraBtn (roulette's Place Bet)
  // rides between the box and All In.
  return`<div class="chip-row">${btns}</div>
  <div class="bet-row">
    <button class="ch-clear" onclick="clearBet()">✕ Clear</button>
    <div class="bet-amt">${amt}</div>
    ${extraBtn}
    <button id="${DOM.allInBtn}" class="ch-allin" onclick="allIn()" ${maxC===0?'disabled':''}>All In</button>
  </div>`;
}

// Renders the hand-progress pill row. count=2 triggers roulette mode (2 dots: Last Spin + Results).
function gameDots(history, hand, phase, count = 3){
  const isR = count <= 2;
  return`<div class="dots-row">${Array.from({length:count},(_,i)=>{
    const h=history[i];
    const label = isR ? (i === 0 ? 'Last Spin' : 'Final Results') : `Hand ${i+1}`;
    const curIdx=phase==='result'?hand-1:hand;
    const isCur=i===curIdx;
    if(h && !h.skipped && !isCur){const d=h.delta;return`<div class="hand-dot ${d>0?'won':d<0?'lost':'push'}">${label}<span class="dot-detail"> ${csign(d)}</span></div>`;}

    const cls=isCur?'cur':i<hand?'push':'pend';
    let txt = label;
    if(isCur && phase==='result') txt += `<span class="dot-detail"> · Results</span>`;
    else if(isCur && phase==='bet') txt += `<span class="dot-detail"> · Place bet</span>`;
    else if(isCur) txt += `<span class="dot-detail"> · Playing</span>`;
    return`<div class="hand-dot ${cls}">${txt}</div>`;
  }).join('')}</div>`;
}

function hdr(sub){
  let titleText = 'Gambdle';
  if (sub) {
    const parts = sub.split(' · ');
    const main = parts[0];
    const detail = parts.length > 1 ? `<span class="tb-detail"> · ${parts[1]}</span>` : '';
    // "Gambdle · " is hidden on mobile (the status bar already shows it) so the long
    // game name fits the narrow title bar without overflowing horizontally.
    titleText = `<span class="tb-prefix">Gambdle · </span>${main}${detail}`;
  }
  return`<div class="title-bar">
    <span class="tb-title"><span class="tb-icon">♠</span>${titleText}</span>
    <span class="tb-btns">
      <span class="tb-btn" title="Min" onclick="snapWindowToOrigin()">_</span>
      <span class="tb-btn" title="Max" onclick="snapWindowToOrigin()">□</span>
      <span class="tb-btn close" title="Close" onclick="snapWindowToOrigin()">×</span>
    </span>
  </div>
  <div class="menu-bar">
    <span class="mb-item" onclick="toggleMenu('file',this);event.stopPropagation()"><u>F</u>ile</span>
    <span class="mb-item" onclick="toggleMenu('help',this);event.stopPropagation()"><u>H</u>elp</span>
    <span class="mb-item" onclick="showFriends();event.stopPropagation()">F<u>r</u>iends</span>
    <span class="mb-item" onclick="showDonate();event.stopPropagation()"><u>D</u>onate</span>
    ${DEV_OVERRIDE ? `<span class="mb-item" onclick="toggleMenu('dev',this);event.stopPropagation()"><u>D</u>eveloper</span>` : ''}
    <span class="mb-right"><span id="${DOM.chipBadge}" class="chip-badge">${icon('chip')} ${cfmt(S.chips)}</span></span>
  </div>
  <div id="${DOM.hdrSub}" style="display:none">${sub||''}</div>`;
}

// Returns the gold modifier banner HTML, or '' if no modifier is active today.
// Injected into .panel by render() after the screen HTML is built, not part of any screenX() call.
function modBannerHTML(slim=false){
  // The picker screen IS the modifier reveal: don't also stack the banner above it.
  if (S.screen === 'choice') return '';
  const modTitle = getMod('title');
  const modDesc = getMod('desc');
  if (!modTitle) return '';
  // The banner is a button (raised bevel, see LAYOUT.md): clicking opens today's modifier help.
  return `<div class="mod-banner${slim?' mod-banner-slim':''}" onclick="showActiveModInfo()" title="View modifier details">
    <div class="mod-banner-l">
      <div class="mod-banner-label">Today's modifier</div>
      <div class="mod-banner-title">${icon('star')} ${modTitle}</div>
    </div>
    <div class="mod-banner-r">${suitSpans(modDesc||'')}</div>
  </div>`;
}

// ─── CHIPS & BETTING ────────────────────────────────────────────────────────
// The name of the S field that holds the current game's bet, e.g. 'bjBet'.
function curBetRef(){return GAMES[S.screen]?.betKey??'pkBet';}
// The modifier values that affect the bet limit: the Ladder's free entry and the day's minimum bet.
function _liveBetMods(){
  return { ladderFree: ladderMode().detourToday && ladderMode().stake, minChips: getMod('min_chips') || 0 };
}
// Adapter over the pure bet-guard (bet.js): resolve the live chips + active modifiers, hand them to
// betGuard, return just the cap. The per-game cap rules (UTH 2/3, Ladder 25% / free-entry) live there.
function maxBet(){ return betGuard(S.screen, S.chips, _liveBetMods()).max; }
// Can the player place any bet at all in this game? flow.js asks before entering it.
function canBetOn(screen){ return betGuard(screen, S.chips, _liveBetMods()).canBet; }

// ─── UPDATING PART OF THE SCREEN ────────────────────────────────────────────
// Never redraw the whole screen during a hand. These helpers update only what changed, and fall
// back to a full redraw if something is missing.
//
// patchOrRender: `target` is an id, an element, or a list of them. With `fn`, runs it on the
// elements and returns true. Without `fn`, returns the elements for the caller to use. If any are
// missing it redraws everything and returns false (or null without `fn`). opts.noAnim stops that
// redraw from replaying the deal animation.
function patchOrRender(target, fn, opts){
  const els = (Array.isArray(target) ? target : [target]).map(x => typeof x === 'string' ? document.getElementById(x) : x);
  if(els.every(Boolean)) return fn ? (fn(...els), true) : els;
  if(opts && opts.noAnim) _noAnim = true;
  render();
  return fn ? false : null;
}
// Replaces the HTML of several elements at once. `map` is {id: function returning HTML}. If any are
// missing, redraws everything and returns false.
function patchZones(map, opts){
  const ids = Object.keys(map);
  if(!ids.every(id => document.getElementById(id))){
    if(opts && opts.noAnim) _noAnim = true;
    render();
    return false;
  }
  for(const id of ids) document.getElementById(id).innerHTML = map[id]();
  return true;
}
// Runs fn on one element if it's on screen, and does nothing if it isn't.
function patchEl(id, fn){
  const el = document.getElementById(id);
  if(el){ fn(el); return true; }
  return false;
}
// patchGroup's missing-element warning only shows in dev mode and tests.
const _patchGroupStrict = () => !!DEV_OVERRIDE || !!(typeof window !== 'undefined' && window.__GAMBDLE_TEST__);
// Updates several elements together. `refs` is {name: id or element}, and fn gets the elements by
// those names. If any are missing, nothing is changed and the whole screen is redrawn, so it never
// ends up half updated. Dev mode logs which one was missing.
function patchGroup(refs, fn, opts){
  const names = Object.keys(refs);
  const els = {};
  const missing = [];
  for(const name of names){
    const target = refs[name];
    const el = typeof target === 'string' ? document.getElementById(target) : target;
    if(el) els[name] = el; else missing.push(name);
  }
  if(missing.length === 0){ fn(els); return true; }
  if(_patchGroupStrict()) console.warn(`patchGroup: missing element(s) [${missing.join(', ')}]; falling back to render()`);
  if(opts && opts.noAnim) _noAnim = true;
  render();
  return false;
}

// Updates chip buttons, bet display, and action button states without a full re-render.
function patchBetUI() {
  const k = curBetRef();
  const bet = S[k];
  const guard = betGuard(S.screen, S.chips, _liveBetMods());
  const max = guard.max;
  // canBet asks whether any bet is possible, for the All In button. isBetValid asks whether the
  // current bet is big enough, for the Deal button.
  const isBetValid = bet >= (getMod('min_chips') || 0);
  const bv=document.getElementById(DOM.betVal);
  // Redraw everything only if there are no bet controls on screen. Hold'em shows #uth-summary where
  // other games have #bv, so a missing #bv alone is fine.
  if(!bv && !document.querySelector('.chbtn')){ render(); return; }
  if(bv) bv.textContent = cfmt(bet);
  document.querySelectorAll('.chbtn').forEach(b => {
    b.disabled = bet + (+b.dataset.v) > max;
  });
  const db=document.getElementById(DOM.dealBtn);
  if(db){
    const maxBets=getMod('r_max_bets')||6;
    // Roulette uses the S.rBets array, not the scalar rBet; Spin button enables when any bet is placed.
    db.disabled=(k==='rBet'?S.rBets.length===0:(bet===0||!isBetValid));
    const pba=document.getElementById(DOM.placeBetBtn);
    if(pba){const pickAlreadyBet=S.rPick!==null&&S.rBets.some(b=>b.pick===S.rPick);pba.disabled=!((S.rBets.length<maxBets||pickAlreadyBet)&&S.rPick!==null&&bet>0);}
  }
  const ai=document.getElementById(DOM.allInBtn);
  if(ai)ai.disabled=!guard.canBet;
  // Each game updates its own extras. This function only handles the shared chip controls.
  GAMES[S.screen]?.patchBet(bet);   // does nothing on screens that aren't games
}

// Returns true only when the current screen is in its initial bet phase.
// 'dealing' is a transient lock set by *Deal() before sndShuffle fires; it is
// never saved to localStorage, so a refresh during that window reloads cleanly.
function _inBetPhase(){
  const g=GAMES[S.screen];
  return !!g && S[g.phaseKey]==='bet';
}
// Handles every chip button: works out the new bet, saves it, plays the sound and updates the
// screen. action is 'add' (with ctx.delta), 'clear' or 'allin'.
function applyBetAction(action, ctx){
  if(!_inBetPhase())return;
  const k=curBetRef();
  if(action==='add')        S[k]=addToBet(S[k],ctx.delta,maxBet());
  else if(action==='clear') S[k]=clearedBet();
  else if(action==='allin') S[k]=betGuard(S.screen,S.chips,_liveBetMods()).allIn;
  if(action!=='clear') sndChip();
  patchBetUI();
}
function addChip(d){applyBetAction('add',{delta:d});}
function clearBet(){applyBetAction('clear');}
function allIn(){applyBetAction('allin');}

// ─── SHARED SNIPPET HELPERS ───────────────────────────────────
const nextBtn = (action, text) => `<button class="btn-gold" style="margin-top:12px" onclick="${action}">${text}</button>`;

// ─── BET BOX + GAME CONTROLS ────────────────────────────────────────────────
// The box above the buttons that shows the bet during a hand and the new total afterwards. It stays
// in the same place on every screen. betInlay shows a label and a value. betInlaySum shows one line
// of text, like Hold'em's "Ante · Blind · Raise".
const betInlay = (label, value) => `<div class="bet-amt bet-inlay"><span>${label}</span><span>${value}</span></div>`;
const betInlaySum = (html, id='') => `<div class="bet-amt bet-inlay bet-inlay-center"${id?` id="${id}"`:''}>${html}</div>`;
// The bottom control cluster: the bet inlay box stacked above the main game button(s), width-capped and
// centered to match the Deal / Final Spin button so the controls sit in the same spot on every screen.
const gameControls = (inlayHTML, buttonsHTML) => `<div class="game-controls">${inlayHTML}${buttonsHTML}</div>`;
const aiosRow = (allInOnClick, skipOnClick) => `<div style="display:flex;gap:10px;margin-top:8px">
    <button class="btn-gold" style="flex:2" onclick="${allInOnClick}">All In (${cfmt(S.chips)}) →</button>
    <button class="ch-clear" style="flex:1;padding:17px" onclick="${skipOnClick}">Skip Hand</button>
  </div>`;

// ─── SHARING & UTILS ────────────────────────────────────────────────────────
// Redraws the share text once the ranking is known, so it matches what gets copied. The text itself
// is in gametext.js.
function _refreshShareBox(){
  const box = document.querySelector('.share-box');
  if (box) box.textContent = buildShareText();
}
function doShare(){
  copyText(buildShareText(), 'Copied! 🎲');
}
function copyText(text, done){
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(()=>toast(done)).catch(()=>_fallbackCopy(text, done));
  } else {
    _fallbackCopy(text, done);
  }
}
function _fallbackCopy(text, done){
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none';
  document.body.appendChild(ta);
  ta.focus(); ta.select();
  try { document.execCommand('copy'); toast(done); }
  catch { toast('Copy failed.'); }
  document.body.removeChild(ta);
}
function toast(msg){const t=document.getElementById('toast');t.textContent=msg;t.classList.add('show');setTimeout(()=>t.classList.remove('show'),2200);}
// The Help window text is in gametext.js.
