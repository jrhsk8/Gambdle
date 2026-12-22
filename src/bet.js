// ─── BET LIMITS ─────────────────────────────────────────────────────────────
// How much can be bet in each game. Nothing here reads or changes game state, so the game and the
// server's score check can both use it.

// The Ladder caps a staked entry at 25% of the stack, floored at 25 chips and never
// above the whole stack (so a tiny stack can still ante the 25 minimum, all-in).
function ladderMaxStake(chips){ return Math.min(chips, Math.max(25, Math.floor(chips * 0.25))); }

// The most a player can bet.
//   Hold'em: 2/3 of the stack, so there is always enough left to raise.
//   The Ladder: 25% of the stack, or the free entry amount on free days.
//   Everything else: the whole stack.
function maxFor(game, chips, mods = {}){
  if (game === 'ladder') return mods.ladderFree || ladderMaxStake(chips);
  if (game === 'uth')    return Math.floor(chips * 2 / 3);
  return chips;
}

// The smallest stack that can still bet when the day has a minimum bet. Hold'em only allows 2/3 of
// the stack, so a 100 minimum needs 150 chips. Loans are sized with this so a borrower can always
// play. The Ladder isn't covered because it never has a minimum bet.
function minStakeFor(game, minChips){
  if (!minChips) return 0;
  if (game === 'uth') return Math.ceil(minChips * 3 / 2);
  return minChips;
}

// Adds a chip to the bet, keeping it between 0 and max.
function addToBet(current, delta, max){ return Math.max(0, Math.min(current + delta, max)); }

// Clearing the bet always returns to zero.
function clearedBet(){ return 0; }

// All-in stakes the cap. Kept as its own function (rather than an alias of maxFor) so a
// future game or modifier can make all-in diverge from the per-chip cap without touching
// addToBet's clamp.
function allInAmount(game, chips, mods = {}){ return maxFor(game, chips, mods); }

// Everything a bet screen needs: the most you can bet, whether you can bet at all, the all-in
// amount and the "Max bet" label. mods.minChips is the day's minimum, and below it no bet is
// allowed. Don't change the label's HTML without checking the layout tests, which measure it.
function betGuard(game, chips, mods = {}){
  const max = maxFor(game, chips, mods);
  const minChips = mods.minChips || 0;
  return {
    max,
    canBet: max > 0 && max >= minChips,
    allIn: allInAmount(game, chips, mods),
    label: `Max bet: <b>${max.toLocaleString()}</b>`,
  };
}
