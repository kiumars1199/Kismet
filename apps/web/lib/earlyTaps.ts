// The few lines in every page that keep a tap made before its code has loaded; components/shell/EarlyTaps.tsx makes it again. Here, not there:
// the server page needs the text itself, not a client component's export.
/** Runs before any other code, so it is written out by hand: the last press of a plain button; a press anywhere else forgets it. */
export const EARLY_TAPS = `(function(){var w=window,d=document,s=w.__early={tap:null,stop:function(){d.removeEventListener("click",f,true)}};function f(e){var b=e.target.closest&&e.target.closest("button");s.tap=b&&b.type==="button"&&!b.disabled?{el:b,at:Date.now(),e:e}:null}d.addEventListener("click",f,true)})()`;
