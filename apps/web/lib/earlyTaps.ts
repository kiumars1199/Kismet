// The few lines in every page that keep a tap made before its code has loaded; components/shell/EarlyTaps.tsx makes it again. Here, not there:
// the server page needs the text itself, not a client component's export.
/** Runs before any other code, so it is written out by hand: the last press of a plain button; a press anywhere else forgets it. And what is typed or picked, by box. */
// Enter (the keyboard's "Go") in a box, before the code (Jan 2): on Log in it did nothing at all, with no sign of it, while a tap on the
// button beside the box was kept. A form can name its stand-in button for that time (data-enter); Enter then presses the one on screen.
// And the mark a stand-in link put in the address ("#forgot", "#monthly"): EarlyTaps.tsx puts it back when Next wipes it (Jan 2).
// Not an Enter that is picking a word on the keyboard or a suggestion (229: the keyboard is still composing), one another script has
// already answered, or a key held down.
// A password edited after its form's button was pressed (Jan 2, review): the press is forgotten. Kept, it saved whatever stood in the box
// when the code arrived: a new password the person was still changing, and never saw.
export const EARLY_TAPS = `(function(){var w=window,d=document,s=w.__early={tap:null,mark:"",typed:new Map,stop:function(){d.removeEventListener("click",f,true);d.removeEventListener("input",g,true);d.removeEventListener("keydown",k,true)}};function f(e){var c=e.target.closest,b=c&&e.target.closest("button"),a=c&&e.target.closest("a[href^='#']");s.mark=a?a.getAttribute("href"):"";s.tap=b&&b.type==="button"&&!b.disabled?{el:b,at:Date.now(),e:e}:null}function g(e){var b=e.target;if(b.type!=="password")s.typed.set(b,b.value);else if(s.tap&&b.form&&b.form.contains(s.tap.el))s.tap=null}function k(e){var t=e.target,a,i;if(e.key!=="Enter"||e.isComposing||e.keyCode===229||e.defaultPrevented||e.repeat||!t||t.tagName!=="INPUT"||!t.form)return;a=t.form.querySelectorAll("[data-enter]");for(i=0;i<a.length;i++)if(a[i].offsetParent){a[i].click();break}}d.addEventListener("keydown",k,true);d.addEventListener("click",f,true);d.addEventListener("input",g,true)})()`;
