// ─── SUPABASE REQUESTS ──────────────────────────────────────────────────────
// Every request to the backend goes through here. These functions only send and receive. Deciding
// when to send, and what a failure means, is up to the caller.
//   sbConfigured()       is a backend set up?
//   sbFetch(path, opts)  the response, or null if the request never finished
//   sbJson(path, opts)   the parsed JSON, or null if anything went wrong
// opts: method, body, headers, timeout in ms (0 means none), keepalive.
// See .claude/SUPABASE.md.

function sbConfigured(){ return SUPABASE_URL !== 'YOUR_SUPABASE_URL'; }

async function sbFetch(path, opts = {}){
  if(!sbConfigured()) return null;
  const { method = 'GET', body, headers, timeout = 0, keepalive } = opts;
  const init = { method, headers: headers ? { ...SUPABASE_HEADERS, ...headers } : SUPABASE_HEADERS };
  if(body !== undefined) init.body = typeof body === 'string' ? body : JSON.stringify(body);
  if(keepalive) init.keepalive = true;
  let timer;
  if(timeout > 0 && typeof AbortController !== 'undefined'){
    const ctrl = new AbortController();
    init.signal = ctrl.signal;
    timer = setTimeout(() => ctrl.abort(), timeout);
  }
  try {
    return await fetch(SUPABASE_URL + path, init);
  } catch(e) {
    return null;
  } finally {
    if(timer) clearTimeout(timer);
  }
}

async function sbJson(path, opts = {}){
  const res = await sbFetch(path, opts);
  if(!res || !res.ok) return null;
  try { return await res.json(); } catch(e){ return null; }
}
