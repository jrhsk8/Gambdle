// ─── TIMED REVEALS ──────────────────────────────────────────────────────────
// Runs a list of steps at set times, such as turning cards over one by one, then finishes exactly
// once.
//
//   steps      [{ at: ms, do: function }]
//   onFinish   runs once at the end
//   finishAt   when to finish. Leave out to finish after the last step. null means wait for
//              finish() or the time limit.
//   ceilingMs  time limit: finish by then whatever happens
//   from       start partway through, after a refresh. Earlier steps are skipped.
//   signal     checked before each step and the finish. If it returns false, that one is skipped.
//
// Returns { cancel(), finish() }. cancel() stops everything, and finish() ends it early.
function runReveal(spec){
  const from = spec.from || 0;
  const steps = (spec.steps || []).slice().sort((a, b) => a.at - b.at);
  const maxAt = steps.length ? steps[steps.length - 1].at : 0;
  const finishAt = spec.finishAt === undefined ? maxAt : spec.finishAt; // null = no auto-finish timer
  const ok = () => !spec.signal || spec.signal();
  const ids = [];
  let done = false, ceilingId = null;
  function finish(){
    if (done) return;
    done = true;
    if (ceilingId != null) runReveal._clear(ceilingId);
    if (ok() && spec.onFinish) spec.onFinish();
  }
  for (const st of steps) {
    if (st.at < from) continue;                              // already shown before the resume point
    ids.push(runReveal._timer(() => { if (!done && ok()) st.do(); }, st.at - from));
  }
  if (finishAt !== null) ids.push(runReveal._timer(finish, Math.max(0, finishAt - from)));
  if (spec.ceilingMs != null) ceilingId = runReveal._timer(finish, Math.max(0, spec.ceilingMs - from));
  return {
    cancel(){ done = true; ids.forEach(runReveal._clear); if (ceilingId != null) runReveal._clear(ceilingId); },
    finish,
  };
}
// Overridable in unit tests with a fake clock (mirrors how the suite already swaps setTimeout).
runReveal._timer = (fn, ms) => setTimeout(fn, ms);
runReveal._clear = (id) => clearTimeout(id);
