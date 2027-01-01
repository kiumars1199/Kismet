// The No side of a headline ("Putin out as President of Russia by Dec 31?") in plain words. It was the headline with "No" before it: "No Putin out as
// President of Russia", "No Tim Walz charged", "No Trump meets with Putin" (Dec 31, some 600 real Polymarket names).

/** Verbs of a "Will <subject> <verb> …?" question that may be a noun in another one, so they are looked for only when lib/card.ts VERBS has none:
 *  "Trump pardon Diddy", "Not: Israel annex any territory". */
export const MORE_VERBS = new Set(("add annex attend blockade broadcast capture cease certify change clash debut declare delist depeg disarm disband dock dollarize dunk eat enact endorse engage enter exceed experience expel fight " +
  "flip found grant gross include insult introduce issue kiss legalize lift move name occur operate outperform pardon perform pick propose purchase purge receive re-enter reach reclassify recognize " +
  "rejoin relaunch rename reopen report replace resume retire retract sabotage schedule self-certify send separate speak star start stop sue suspend talk test try unban veto visit vote warn wear withdraw").split(" "));

/** Verbs as headlines have them. The first of these or of a state (below) is where the "not" goes. */
const DOES: Record<string, string> = Object.fromEntries(("accepts abandons admits agrees announces approves becomes blames breaks buys calls confirms declares declassifies dissolves drops enacts ends endorses enters evacuates expels falls goes grants hits " +
  "imports imposes increases invades joins leaves lowers meets obtains opens pleads pulls publishes raises recognizes recommends reissues releases removes renames reports retracts returns revokes sells signs steps suspends takes tries uses visits wins withdraws").split(" ")
  .map((w) => [w, w === "goes" ? "go" : w === "declassifies" ? "declassify" : w === "tries" ? "try" : w === "publishes" ? "publish" : w.slice(0, -1)]));
const PLAIN = new Set("agree announce be capture confirm depeg enter meet normalize resign sever shake suspend flip".split(" "));
const STATE = new Set("out insolvent pregnant available sworn seen hit".split(" "));
const NOT_STATE = new Set("need speed indeed exceed succeed proceed based enriched hundred red united seed feed fed armed used limited combined unmanned sanctioned tokenized supposed".split(" "));

/** A capital for an ordinary first word only: "xAI", "m0NESY" and "broky" are written small. */
export const cap = (s: string) => /^(?:the|an?|any|anyone|someone|another|over|more|less|fewer|at|no|it|one|two|three|four|five|inflation|unemployment|gas)(?= |$)/.test(s) ? s[0]!.toUpperCase() + s.slice(1) : s;
const count = (n: string) => Number(n.replace(/,/g, ""));

/** "a major exchange", "any country", "over 50 Senators": the No side is said of none of them. undefined = one named thing. */
export function none(subject: string): string | undefined {
  if (/^any(?:one|body)$/i.test(subject)) return "No one";
  const all = /^(?:any|a|an) (.+)$/i.exec(subject), other = /^another (.+)$/i.exec(subject), over = /^(?:over|more than) (\$?\d.*)$/i.exec(subject), least = /^at least (\$?\d.*)$/i.exec(subject);
  return other ? `No other ${other[1]}` : all ? `No ${all[1]}` : over ? `At most ${over[1]}` : least ? `${least[1]!.startsWith("$") ? "Less" : "Fewer"} than ${least[1]}` : undefined;
}

/** `t`: the headline without its question mark. */
export function denied(t: string): string {
  const quantity = none(t);
  if (quantity) return quantity;
  const votes = /^(\d[\d,]*) or (fewer|less|more) (.+)$/.exec(t);
  if (votes) { const n = count(votes[1]!), fewer = votes[2] !== "more"; if (n === 1 && !fewer) return `No ${votes[3]}`;
    return `${(fewer ? n + 1 : n - 1).toLocaleString("en-US")} or ${fewer ? "more" : "fewer"} ${votes[3]}`; }
  if (/^(?:exactly|between|≤)/i.test(t)) return `Not ${t[0]!.toLowerCase()}${t.slice(1)}`;
  if (/^0 .* on any /.test(t)) return `${t}: No`;
  if (/^\d(?!\d{3} )/.test(t)) return `Not ${t}`;
  const level = /^(\D.*?) (above|below) (\$?\d[\d,.]*[KMBT]?)(?= |$)(.*)$/.exec(t);
  if (level && !/ (?:to|by) /.test(level[1]!)) return `${level[1]} at or ${level[2] === "above" ? "below" : "above"} ${level[3]}${level[4]}`;
  const leader = /^(.+?) ((?:Democratic|Republican|French|Argentina|\d{4})\b.* odds (?:leader|runner-up)\b.*)$/.exec(t);
  if (leader) return `${leader[1]} not ${leader[2]}`;
  const leaves = /^(.+?) announced resignation or removal\b(.*)$/.exec(t);
  if (leaves) return `No resignation or removal of ${leaves[1]} announced${leaves[2]}`;
  if (/ no longer /.test(t)) return t.replace(" no longer ", " still ");
  // "EU country expels Russian ambassador", "AI lab announces…", "Major airlines suspend…": not one country or lab, so "No" is right
  if (/^(?:(?:EU|NATO|EU\/NATO|European) country|(?:Frontier )?AI labs?|Human|Major|New|Record)\b/.test(t)) return `No ${t.replace(/^(?:Major|New|Record|Human)/, (w) => w.toLowerCase())}`;
  const w = t.split(" ");
  for (let i = 1; i < w.length; i++) {
    const x = w[i]!, before = w.slice(0, i).join(" "), after = w.slice(i + 1).join(" "), rest = after && ` ${after.replace(/^(off or [a-z]+)s\b/, "$1")}`;
    if (/^["“]/.test(x)) break;
    if (x === "charges" && !/^(?:hormuz|a|the)\b/i.test(after) && !/ly$/.test(w[i - 1]!) || x === "clash" && !/^with\b/.test(after) || x === "hit" && /^(?:by|in|on)\b/.test(after)) continue;
    const verb = x === "charges" ? "charge" : x === "sanctions" && /^[A-Z]/.test(after) ? "sanction" : x === "cuts" && /^off\b/.test(after) ? "cut" : Object.hasOwn(DOES, x) ? DOES[x] : PLAIN.has(x) || x === "clash" ? x
      : x === "hit" && /^\$?\d/.test(after) || x === "dip" && /^to\b/.test(after) ? x : undefined;
    const how = /^[a-z]+ly$/i.test(w[i - 1]!) && i > 1 ? 1 : 0, subject = w.slice(0, i - how).join(" "), adverb = how ? `${w[i - 1]!.toLowerCase()} ` : "";
    if (verb) return `${subject} not to ${adverb}${verb}${rest}`;
    if (STATE.has(x) || /^[a-z]{2,}ed$/.test(x) && !NOT_STATE.has(x)) return `${subject} not ${adverb}${x}${rest}`;
    if (x === "in" && /^(?:effect|jail|prison|(?:[A-Z][\w.]* )?custody)\b/.test(after)) return `${before} not in${rest}`;
  }
  const next = /^Next (.+) by (.+)$/.exec(t);
  if (next) return `Next ${next[1]} not by ${next[2]}`;
  return /^(?:Nothing|Next)\b/.test(t) ? `${t}: No` : `No ${t}`;
}

/** "Will <subject> <verb> …?": both sides, the subject with a capital. `pred`: from the verb on. `other`: the No side of a number (lib/card.ts turned). */
export function willDo(subject: string, pred: string, yes: boolean, other?: string): string {
  const never = /^no (.+)$/i.exec(subject);   // "No second mandate … be given": its No side is that one is
  if (never && !yes) return `${/^[aeiou]/i.test(never[1]!) ? "An" : "A"} ${never[1]} to ${pred}`;
  const negative = / not$/.test(subject), s = cap(negative ? subject.slice(0, -4) : subject);
  if (yes !== negative) return `${s} to ${pred}`;
  return other && !negative ? `${s} to ${other}` : !negative && none(s) ? `${none(s)} to ${pred}` : `${s} not to ${pred}`;
}
