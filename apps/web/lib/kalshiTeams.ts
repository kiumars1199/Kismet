// Kalshi names US teams by city ("Denver", "Los Angeles L"), never by nickname, so a search for "lakers" or "chiefs" found no Kalshi bet
// (Dec 24). The nickname comes from the league and the team code in the ticker, and is only added to the searchable text: names shown on the
// site stay Kalshi's own. A code that isn't here adds nothing.
const TEAMS: Record<string, Record<string, string>> = {
  NBA: {
    ATL: "hawks", BKN: "nets", BOS: "celtics", CHA: "hornets", CHI: "bulls", CLE: "cavaliers cavs", DAL: "mavericks mavs", DEN: "nuggets",
    DET: "pistons", GSW: "warriors", HOU: "rockets", IND: "pacers", LAC: "clippers", LAL: "lakers", MEM: "grizzlies", MIA: "heat", MIL: "bucks",
    MIN: "timberwolves wolves", NOP: "pelicans", NYK: "knicks", OKC: "thunder", ORL: "magic", PHI: "76ers sixers", PHX: "suns",
    POR: "trail blazers", SAC: "kings", SAS: "spurs", TOR: "raptors", UTA: "jazz", WAS: "wizards",
  },
  NFL: {
    ARI: "cardinals", ATL: "falcons", BAL: "ravens", BUF: "bills", CAR: "panthers", CHI: "bears", CIN: "bengals", CLE: "browns", DAL: "cowboys",
    DEN: "broncos", DET: "lions", GB: "packers", HOU: "texans", IND: "colts", JAC: "jaguars jags", KC: "chiefs", LAC: "chargers", LAR: "rams",
    LV: "raiders", MIA: "dolphins", MIN: "vikings", NE: "patriots pats", NO: "saints", NYG: "giants", NYJ: "jets", PHI: "eagles",
    PIT: "steelers", SEA: "seahawks", SF: "49ers niners", TB: "buccaneers bucs", TEN: "titans", WAS: "commanders",
  },
  NHL: {
    ANA: "ducks", BOS: "bruins", BUF: "sabres", CAR: "hurricanes canes", CBJ: "blue jackets", CGY: "flames", CHI: "blackhawks", COL: "avalanche avs",
    DAL: "stars", DET: "red wings", EDM: "oilers", FLA: "panthers", LA: "kings", MIN: "wild", MTL: "canadiens habs", NJ: "devils",
    NSH: "predators preds", NYI: "islanders", NYR: "rangers", OTT: "senators sens", PHI: "flyers", PIT: "penguins pens", SEA: "kraken",
    SJ: "sharks", STL: "blues", TB: "lightning", TOR: "maple leafs", UTA: "mammoth", VAN: "canucks", VGK: "golden knights", WPG: "jets",
    WSH: "capitals caps",
  },
  MLB: {
    ARI: "diamondbacks dbacks", AZ: "diamondbacks dbacks", ATH: "athletics", ATL: "braves", BAL: "orioles", BOS: "red sox", CHC: "cubs", CIN: "reds", CLE: "guardians",
    COL: "rockies", CWS: "white sox", DET: "tigers", HOU: "astros", KC: "royals", LAA: "angels", LAD: "dodgers", MIA: "marlins", MIL: "brewers",
    MIN: "twins", NYM: "mets", NYY: "yankees", PHI: "phillies", PIT: "pirates", SD: "padres", SEA: "mariners", SF: "giants",
    STL: "cardinals", TB: "rays", TEX: "rangers", TOR: "blue jays", WSH: "nationals nats",
  },
};
export const KALSHI_TEAMS: Readonly<typeof TEAMS> = TEAMS;

const LEAGUE = /^KX(NBA|NFL|NHL|MLB)/;
/** "26DEC25DENGSW" and, with a start time, "26APR011905NYYBOS": what is left is the two codes. */
const GAME_TAIL = /^\d{2}[A-Z]{3}\d{2}(?:\d{4})?([A-Z]{4,6})$/;
const NONE: string[] = [];

/** Fans of two teams type "spurs": a bet that names Tottenham answers to it as well as San Antonio's. */
export const spursToo = (text: string): string[] => (/\btottenham\b/i.test(text) ? ["spurs"] : NONE);

/** Search words for the teams of a Kalshi bet: both teams of a game, spread or total, or the one team a season bet is on. */
export function kalshiNicknames(ticker: string | null | undefined): string[] {
  if (!ticker) return NONE;
  const [series = "", tail = "", side = ""] = ticker.toUpperCase().split("-");
  const league = LEAGUE.exec(series)?.[1] ?? (series === "KXSB" ? "NFL" : undefined);
  if (!league) return NONE;
  const teams = TEAMS[league]!;
  const codes = /(GAME|SPREAD|TOTAL)$/.test(series) ? GAME_TAIL.exec(tail)?.[1] : undefined;
  if (codes) {
    for (let i = 2; i <= 3; i++) {
      const a = teams[codes.slice(0, i)], b = teams[codes.slice(i)];
      if (a && b) return [...a.split(" "), ...b.split(" ")];
    }
    return NONE;
  }
  return teams[side]?.split(" ") ?? NONE;
}
