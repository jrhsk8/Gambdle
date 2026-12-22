// ─── Module boundary check ────────────────────────────────────────────────────
// The src/ files are plain <script> globals (no bundler), so nothing technically
// stops one file from reaching into another's internals. This check makes the
// boundaries real: MANIFEST below declares each file's public API, and anything
// a file declares at top level that is NOT in its export list is file-private.
// The check fails when:
//   • a src file references another file's private identifier
//   • two files declare the same top-level identifier (silent global clobber)
//   • a manifest entry drifts (export no longer declared, or a file is missing)
//
// Tests are exempt on purpose: they call test-only hooks like _doReload and _forceMobile.
// To publish a new cross-file function, add it to its file's export list here.
// Runs first in `npm test` (tests/harness/run.js); standalone: node tests/harness/check-boundaries.js

const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', '..', 'src');

// Public API per file. Generated from actual cross-file usage at the time of the
// module split (v1.28) and maintained by hand since.
const MANIFEST = {
  'audio.js': ['_safePlay', 'playMp3', 'sndBigWin', 'sndCard', 'sndChip', 'sndShuffle'],
  'bet.js': ['addToBet', 'allInAmount', 'betGuard', 'clearedBet', 'ladderMaxStake', 'maxFor', 'minStakeFor'],
  'bj.js': ['_bjResumeAfterRefresh', 'bjAward', 'bjAwardSplit', 'bjRulesFor', 'bjSplit', 'peekBtnHTML', 'peekRevealed', 'resetBJHand', 'resolveBJHand', 'resolveBJSplitHand', 'screenBJ', 'splitAdvance', 'splitCanAct', 'splitInit', 'splitIsActionable', 'splitResplit'],
  'core.js': [
    'ANIM_NONE', 'BORROW_AMOUNT', 'DEV_OVERRIDE', 'GAME1', 'GAME1_OPTIONS', 'GAME2',
    'GAME2_OPTIONS', 'GAME_META', 'GAME_VERSION', 'GAMES', 'NEXT_SCREEN', 'RED_S', 'S', 'START_CHIPS',
    'START_DATE_UTC', 'SUPABASE_ANON_KEY', 'SUPABASE_HEADERS', 'SUPABASE_URL', '_PHOENIX_OFFSET_MS',
    '_backlogSeed', '_canShowBorrow', '_effectiveBorrowAmount', '_lbTopPct', '_ls', '_nextDailySeed',
    '_testActive', 'applyLedger', 'applyPlayersChoice', 'buildDeck', 'card', 'computeStreak', 'credit', 'debit',
    'getActiveSeed', 'getDailySeed', 'liveSeed', '_seedDayIndex', 'getDayNum', 'getDeviceId', 'getMod', 'getNetTier',
    'getRngSeed', 'getStateKey', 'getTier', 'cVal', 'hVal', 'hValSoft', 'hValDisplay', 'isBJ', 'isChipBusted',
    'LEDGER_REASONS', 'ledgerEntry', 'liveAcct', 'loadState', 'mkCredit', 'mkDebit', 'mkRng', 'mutate', 'next', 'normalizeModRef',
    'pendingPlayersChoice', 'profileStats', 'resolveDayMod', 'saveState', 'shuffle', 'suitedConnectorDeal',
    'UNLOCKS', 'winMult', 'winMultFor', 'suitBoostFor', 'safetyNetPay', 'catchBust',
  ],
  'deal.js': ['DEAL', 'bjSegStart', 'buildDeal'],
  'dom-ids.js': ['DOM'],
  'record.js': ['_normalizeRounds', 'gameHistory', 'gameNet', 'mkOutcome', 'recalcChips', 'tx', 'txLog'],
  'engine.js': ['_replaySafeHitSwap', 'auditOutcome', 'bjFirstAceSwap', 'bjSplitStep', 'replayConfigHorizon', 'replayDayMods', 'replayRngSeed', 'replayRun', 'uthHandCards'],
  'seedcheck.js': ['screenSeedCheck'],
  'dev.js': [
    '_doReload', '_drawLayoutDebug', 'devApplyMod', 'devLadder', 'devReset', 'devSetGame', 'devSpin',
    'devToggleLayoutDebug', 'devToggleUnlocks', 'fetchDevStats', 'fetchDevices', 'fetchRetention',
    'screenDevStats', 'screenDevices', 'screenRetention', 'toggleTestSeed',
  ],
  'flow.js': [
    '_enterFirstSlot', '_nextHand', 'netNote', 'suitNote', '_noAnim', '_noLegalBet', '_resultPanel', '_skipHand',
    '_skipUnbettable', '_submitBorrow', '_submitClient', '_unstickBetPhase', 'advanceTo', 'goTo',
    'navRender', 'render', 'restoreHistory', 'resultAdvanceBtn', 'startGame', 'updateChipDisplay', 'watchForUpdates', '_fitModBanner',
  ],
  'game.js': [],
  'gametext.js': [
    'ABOUT_GAMBDLE', 'DONATE', 'suitSpans', 'INFO_SECTIONS', 'POPUP_ENABLED', 'POPUP_MESSAGES', 'STATUS_HINT',
    'TUTORIAL_OFF_NOTE', 'TUTORIAL_TIPS', 'WHATS_NEW', 'buildShareText', 'STATUS_PHASE_HINT',
  ],
  'icons.js': ['icon'],
  'symbols.js': ['SYMBOLS', 'SYMBOL_LINE', 'finishArt', 'addArtShading', 'symbolHTML'],
  'friends.js': ['_friendChartOn', 'openInviteLink', 'showFriendChart', 'showFriends', 'toggleFriendChart'],
  'ladder.js': [
    'LADDER_MULTS', 'ladCall', 'ladCallCorrect', 'ladCashOut', 'ladderAward', 'ladderMode', 'ladMaxStake',
    'ladPotAt', 'ladRankVal', 'ladStakeCommit', 'resetLadderRun', 'resolveLadder', 'screenLadder',
  ],
  'menus.js': ['applyPrefs', 'closeDropdowns', 'getPref', 'setPref', 'showActiveModInfo', 'toggleMenu', 'togglePref', 'showFeedbackDialog', 'toggleStyle',
  ],
  'net.js': ['sbConfigured', 'sbFetch', 'sbJson'],
  'modifiers.js': ['CYCLE_ORDER', 'cycledModKey', 'DAILY_MODIFIERS', 'DAILY_SEED_OVERRIDES', 'PRESET_MODIFIERS'],
  'poker-eval.js': ['bestOf7', 'cardNum', 'handScore', 'rankPoker'],
  'poker.js': ['pkDeal', 'pkDraw', 'pkSkip', 'screenPoker', 'toggleHold'],
  'reveal.js': ['runReveal'],
  'roulette.js': ['_resolveSpinNumber', '_rouletteAudio', 'evalBetModsFor', 'rBetsZone', 'roulettePresetBets', 'rSelBox', 'rSpin', 'resolveRoulette', 'rouletteAward', 'screenRoulette', 'spinFromRandom', 'spinModsFor', 'startWheelAnim'],
  'screens.js': [
    'fetchScoreDistribution', 'screenBorrow', 'screenChoice', 'screenIntro', 'screenResults',
    'submitAndFetchLeaderboard',
  ],
  'ui.js': [
    '_refreshShareBox', 'aiosRow', 'allIn', 'betInlay', 'betInlaySum', 'canBetOn', 'cardHTML', 'cfmt', 'cfmtK',
    'chipDispDiv', 'chipScale', 'chipSel', 'copyText', 'col', 'colFelt', 'csign', 'doShare', 'fmt', 'fmtK', 'gameControls',
    'gameDots', 'hdr', 'maxBet', 'modBannerHTML', 'nextBtn', 'patchBetUI', 'patchEl', 'patchGroup',
    'patchOrRender', 'patchZones', 'renderCards', 'sign', 'toast',
  ],
  'uth.js': [
    'UTH_CARD_INTERVAL_MS', 'resetUTHHand', 'resolveUTH', 'screenUTH',
    'uthAward', 'uthPayTableHTML', 'uthPayTableHead', 'uthRaiseMultsFor', 'uthRulesFor',
  ],
  'windows.js': [
    '_isMobile', '_openInfoModal', '_openWindow', '_reapplyDragPos', '_recenterBtnHTML',
    '_runTutorial', '_testTutorial', '_updateBalloonPosition', 'devToggleTestTutorial',
    'initWindowDrag', 'openModal', 'showAbout', 'showDonate', 'showInfo', 'showPopup', 'showProfile',
    'snapWindowToOrigin', 'toggleTutorial', 'dismissPopup',
  ],
};

// Deliberate cross-file uses of a private identifier. Keep empty if possible;
// prefer exporting (add to MANIFEST) or renaming over allowlisting.
// Format: 'using-file.js -> name'
const ALLOW = new Set([]);

// Files allowed to call saveState() directly. Everywhere else, mutation must go
// through mutate(fn) (core.js) so the save can never be forgotten.
const SAVESTATE_ALLOW = new Set(['core.js', 'flow.js']);

function stripComments(s) {
  return s
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/[^\n]*/gm, '')
    .replace(/([^:"'`\\])\/\/[^\n]*/g, '$1'); // trailing // comments ("://" in URLs survives)
}

function topLevelDecls(src) {
  const names = new Set();
  for (const line of src.split(/\r?\n/)) {
    let m = line.match(/^(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/);
    if (m) names.add(m[1]);
    m = line.match(/^(?:const|let|var)\s+([A-Za-z_$][\w$]*)/);
    if (m) names.add(m[1]);
  }
  return names;
}

function check() {
  const problems = [];
  const files = fs.readdirSync(SRC).filter(f => f.endsWith('.js')).sort();

  // Manifest coverage both ways.
  for (const f of files) if (!(f in MANIFEST)) problems.push(`${f}: new src file — add it to MANIFEST in tests/harness/check-boundaries.js`);
  for (const f of Object.keys(MANIFEST)) if (!files.includes(f)) problems.push(`MANIFEST lists ${f} but src/${f} does not exist`);

  const decls = {}, stripped = {}, raw = {};
  for (const f of files) {
    const src = fs.readFileSync(path.join(SRC, f), 'utf8');
    raw[f] = src;
    decls[f] = topLevelDecls(src);
    stripped[f] = stripComments(src);
  }

  // Manifest exports must actually be declared in their file.
  for (const [f, names] of Object.entries(MANIFEST)) {
    if (!decls[f]) continue;
    for (const n of names) if (!decls[f].has(n)) problems.push(`${f}: manifest exports "${n}" but it is not declared there`);
  }

  // No top-level identifier may be declared in two files (later script silently clobbers earlier).
  const owner = {};
  for (const f of files) for (const n of decls[f]) {
    if (owner[n]) problems.push(`"${n}" is declared at top level in both ${owner[n]} and ${f}`);
    else owner[n] = f;
  }

  // Side effect: regenerate the symbol index (.claude/SYMBOLS.md) so "where is X
  // defined?" is a one-line lookup instead of a grep across src/. Best-effort:
  // never fails the suite.
  try {
    const lines = [];
    for (const f of files) {
      const exported = new Set(MANIFEST[f] || []);
      for (const n of [...decls[f]].sort()) {
        lines.push(`${n} · ${f} · ${exported.has(n) ? 'public' : 'private'}`);
      }
    }
    lines.sort((a, b) => a.localeCompare(b));
    fs.writeFileSync(path.join(__dirname, '..', '..', '.claude', 'SYMBOLS.md'),
      '# Symbol index (generated by tests/harness/check-boundaries.js on every `npm test` — do not edit)\n\n' +
      'Every top-level identifier in src/, alphabetical: `name · file · public|private`.\n' +
      'public = in the boundary MANIFEST (usable cross-file); private = file-internal.\n\n' +
      lines.join('\n') + '\n');
  } catch (e) {} // .claude/ missing or unwritable: skip

  // No file may reference another file's private (non-exported) identifier.
  for (const f of files) {
    const exported = new Set(MANIFEST[f] || []);
    for (const n of decls[f]) {
      if (exported.has(n)) continue;
      const re = new RegExp('\\b' + n.replace(/\$/g, '\\$') + '\\b');
      for (const g of files) {
        if (g === f || ALLOW.has(`${g} -> ${n}`)) continue;
        if (re.test(stripped[g])) problems.push(`${g} uses "${n}", which is private to ${f} (export it in the MANIFEST or keep it internal)`);
      }
    }
  }

  // Mutation must flow through mutate(fn) (core.js), which saves exactly once on
  // exit. Bare saveState() calls outside the allowlist can be forgotten or fire
  // mid-mutation, so they're banned everywhere else.
  //
  // Scanned over the RAW source (not stripComments output: block-comment removal
  // collapses newlines and skews the reported line numbers), with a per-line
  // comment tracker instead. An audited exception is suppressed by ending the
  // line with `// boundary-ok: <reason>` · the reason is mandatory.
  const SAVESTATE_RE = /\bsaveState\s*\(/;
  const BOUNDARY_OK_RE = /\/\/\s*boundary-ok:\s*\S/;
  for (const f of files) {
    if (SAVESTATE_ALLOW.has(f)) continue;
    const lines = raw[f].split(/\r?\n/);
    let inBlock = false; // tracks /* ... */ spans across lines
    for (let i = 0; i < lines.length; i++) {
      let code = lines[i];
      if (inBlock) {
        const end = code.indexOf('*/');
        if (end === -1) continue;
        code = code.slice(end + 2);
        inBlock = false;
      }
      // Drop any /* ... */ spans that open on this line (possibly staying open).
      let open;
      while ((open = code.indexOf('/*')) !== -1) {
        const close = code.indexOf('*/', open + 2);
        if (close === -1) { code = code.slice(0, open); inBlock = true; break; }
        code = code.slice(0, open) + code.slice(close + 2);
      }
      const slash = code.indexOf('//');
      const codePart = slash === -1 ? code : code.slice(0, slash);
      if (!SAVESTATE_RE.test(codePart)) continue;
      if (BOUNDARY_OK_RE.test(lines[i])) continue; // audited exception, reason given
      problems.push(`${f}:${i + 1}: bare saveState() call — mutate through mutate(fn) instead (core.js:528), or suppress with \`// boundary-ok: <reason>\``);
    }
  }

  return problems;
}

module.exports = { check };

if (require.main === module) {
  const problems = check();
  if (problems.length) {
    console.error(`❌ MODULE BOUNDARIES: ${problems.length} violation(s)`);
    for (const p of problems) console.error('  • ' + p);
    process.exit(1);
  }
  console.log('✅ MODULE BOUNDARIES: clean');
}
