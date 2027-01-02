// Dec 26, bowl season: Kalshi names a college by its school ("Illinois vs North Carolina"), so "unc", "illini" and "jmu" found none of their games. These
// are what fans type instead. Only for search: the names shown stay Kalshi's own.
/** A nickname an NFL, NBA or NHL team has too is left out ("panthers" is Carolina, not Pittsburgh): someone who types "bears" means Chicago. After the
 *  school's name ("pitt panthers") it is dropped from the search instead (lib/search/spelling.ts). */
const SCHOOLS: Record<string, string> = {
  // SEC
  alabama: "bama crimson tide", arkansas: "razorbacks hogs", auburn: "", florida: "uf gators", georgia: "uga bulldogs dawgs", kentucky: "uk wildcats", lsu: "louisiana state",
  mississippi: "ole miss rebels", "ole miss": "mississippi rebels", "mississippi state": "msst bulldogs", missouri: "mizzou", oklahoma: "ou sooners", "south carolina": "gamecocks",
  tennessee: "vols volunteers", texas: "longhorns horns", "texas a&m": "aggies tamu", vanderbilt: "vandy commodores",
  // Big Ten
  illinois: "illini fighting", indiana: "iu hoosiers", iowa: "hawkeyes", maryland: "terps terrapins", michigan: "wolverines", "michigan state": "msu spartans", minnesota: "gophers",
  nebraska: "huskers cornhuskers", northwestern: "nu wildcats", "ohio state": "osu buckeyes", oregon: "", "penn state": "psu nittany", purdue: "boilermakers",
  rutgers: "scarlet", ucla: "", usc: "trojans southern california", washington: "uw huskies", wisconsin: "badgers",
  // ACC
  "boston college": "bc", california: "cal", clemson: "", duke: "", "florida state": "fsu seminoles noles", "georgia tech": "gt", louisville: "",
  miami: "um", "miami (fl)": "um", "nc state": "ncsu wolfpack", "north carolina state": "ncsu nc wolfpack", "north carolina": "unc tar heels", pittsburgh: "pitt", smu: "southern methodist mustangs",
  stanford: "", syracuse: "cuse orange", virginia: "uva wahoos hoos", "virginia tech": "vt hokies", "wake forest": "demon deacons",
  // Big 12
  arizona: "wildcats", "arizona state": "asu", baylor: "", byu: "brigham young cougars", ucf: "central florida", cincinnati: "uc bearcats", colorado: "cu buffs buffaloes", houston: "uh cougars coogs",
  "iowa state": "isu cyclones", kansas: "ku jayhawks", "kansas state": "ksu wildcats", "oklahoma state": "osu", tcu: "horned frogs texas christian", "texas tech": "ttu", utah: "utes",
  "west virginia": "wvu mountaineers",
  // the rest that play in bowls, the playoff or March
  "notre dame": "nd irish", uconn: "connecticut huskies", connecticut: "uconn huskies", "james madison": "jmu dukes", "boise state": "bsu", "san diego state": "sdsu aztecs", unlv: "rebels",
  "fresno state": "bulldogs", tulane: "green wave", memphis: "", navy: "midshipmen", army: "west point", "south florida": "usf", "north texas": "unt mean", utsa: "roadrunners",
  "east carolina": "ecu", "appalachian state": "app", "miami (oh)": "redhawks", "washington state": "wsu cougars", "oregon state": "osu beavers", gonzaga: "zags bulldogs",
  villanova: "nova wildcats", creighton: "bluejays", marquette: "", georgetown: "hoyas", "st john's": "johnnies", xavier: "musketeers", butler: "bulldogs", providence: "friars",
};
const NONE: string[] = [];
const norm = (s: string) => s.toLowerCase().trim().replace(/ st\.?$/, " state").replace(/^st\. /, "st ");

/** Search words for the schools a college bet names: both teams of a game ("Illinois vs North Carolina: Spread"), or the one its label names. */
export function collegeWords(ticker: string, title: string, label = ""): string[] {
  if (!/^KXNCAA/i.test(ticker)) return NONE;
  const names = [...title.split(":")[0]!.split(/ (?:vs\.?|at|@) /), label];
  const out = names.flatMap((n) => { const w = SCHOOLS[norm(n)]; return w ? w.split(" ") : NONE; });
  return out.length ? [...new Set(out)] : NONE;
}

/** What follows a school's name in another school's: "Georgia Tech", "Georgia State", "Alabama A&M", "Arkansas-Pine Bluff". A nickname is none of these. */
const ANOTHER = /^(?:state|st|tech|southern|northern|eastern|western|central|a&m|am|valley|college|christian|baptist|commonwealth|martin|chicago|atlantic|international|gulf|pine|lafayette|monroe|corpus|arlington|rio|san|santa|riverside|davis|irvine|upstate|asheville|greensboro|wilmington|charlotte|omaha|kansas|little|fort|ohio|oh)$/;
const COLLEGE = new Set(["cfb", "ncaab", "cbb", "ncaaw"]);
/** "georgia" began with West Georgia's game while Georgia had a bowl to play (Jan 1). `rows` with the college games of other schools that only share the word last;
 *  everything else keeps its order, so "washington" still has the Commanders. Typed text that is no school's name changes nothing. */
export function otherSchoolsLast<R extends { market: { niche: string; event: string | null } }>(rows: readonly R[], typed: string): R[] {
  const other = otherSchool(typed);
  if (!other) return [...rows];
  const last = rows.filter((r) => other(r.market));
  return last.length ? [...rows.filter((r) => !last.includes(r)), ...last] : [...rows];
}
/** Is this college game only another school's? undefined: the text typed is no school's name. */
export function otherSchool(typed: string): ((m: { niche: string; event: string | null }) => boolean) | undefined {
  const school = norm(typed);
  if (!(school in SCHOOLS)) return undefined;
  return (m) => {
    if (!COLLEGE.has(m.niche) || !m.event) return false;
    const names = m.event.split(":")[0]!.split(/ (?:vs\.?|at|@) /i).map((n) => n.toLowerCase().trim());
    if (!names.some((n) => ` ${n}`.includes(` ${school}`))) return false;   // found by another word, a nickname say
    return !names.some((n) => n === school || (n.startsWith(school) && /^[\s-]/.test(n.slice(school.length)) && !ANOTHER.test(n.slice(school.length + 1).split(/[\s.-]/)[0]!)));
  };
}
