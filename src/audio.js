// ─── AUDIO ──────────────────────────────────────────────────────────────────
// All sound. Nothing here may throw or wait forever, because the deal waits on some of these
// sounds. Everything obeys the mute setting.

// Plays a sound without ever throwing. Some browsers and privacy tools make play() fail or return
// nothing, and an error here would freeze the game partway through a hand. onReject runs if the
// sound couldn't play.
function _safePlay(a,onReject){
  try{
    const p=a&&a.play();
    if(p&&typeof p.catch==='function'){p.catch(()=>{if(onReject)onReject();});return p;}
  }catch(e){}
  if(onReject)onReject();   // play() returned non-Promise (or threw) → treat as "won't play"
  return null;
}
function playMp3(src,ms=0){
  if(getPref('mute'))return;
  if(ms){setTimeout(()=>playMp3(src),ms);return;}
  try{_safePlay(new Audio(src));}catch(e){}   // also guard a throwing Audio() constructor
}
function sndCard(ms=0){playMp3(`assets/sounds/card${Math.ceil(Math.random()*3)}.mp3`,ms);}
// d = chip denomination (or 'allin'); selects the appropriate sound effect.
// Plays a chip-bet sound: 'allin' gets its own dramatic effect; smaller bets use a distinct sound from medium+ bets.
function sndChip(d){playMp3(d==='allin'?'assets/sounds/allin.mp3':d<=25?'assets/sounds/smallbet.mp3':'assets/sounds/mediumbet.mp3');}
function sndShuffle(cb){
  if(getPref('mute')){if(cb)setTimeout(cb,0);return;}
  let a;
  try{a=new Audio('assets/sounds/shuffle.mp3');}catch(e){if(cb)setTimeout(cb,0);return;}
  if(cb){
    let done=false;
    const once=()=>{if(!done){done=true;cb();}};
    a.onended=once;a.onerror=once;
    // Cards are only dealt once the shuffle sound finishes. Sometimes a browser never reports that
    // it finished, which would freeze the game, so carry on after 2 seconds anyway. The sound is
    // about 1 second long.
    setTimeout(once,2000);
    // If play() can't yield a Promise (blocked/overridden media API), _safePlay calls onReject so the
    // 800ms fallback still deals the cards instead of throwing and stranding the game on 'dealing'.
    _safePlay(a,()=>setTimeout(once,800));
  }else{
    _safePlay(a);
  }
}
function sndBigWin(){playMp3('assets/sounds/bigwin.mp3');}

let _ac=null;
// Creates the shared AudioContext the first time it's needed. iOS only allows this after a tap.
// Safe to call more than once.
function getAC(){if(!_ac)_ac=new(window.AudioContext||window.webkitAudioContext)();if(_ac.state==='suspended')_ac.resume();return _ac;}

