// Dec 30: "epl champion", "la liga title", "ncaaf title" and "nfc west champion" found nothing with those bets open: Kalshi names them "... Winner?".
import { expect, it } from "vitest"; import { kalshiWordHits } from "@/lib/check/kalshi-find"; import { buildKalshiHomeStore } from "@/lib/data/kalshi-home"; import { indexFromFile, searchKalshi } from "@/lib/data/kalshi-index"; import { buildStore } from "@/lib/data/store"; import { searchParlayBets } from "@/lib/data/parlaySearch";
const NOW=Math.floor(Date.now()/1000),tz="America/New_York";const row=(t:string,title:string,name:string,topic:string)=>[t,title,name,topic,t.split("-")[0],18,19,19,500,NOW+70e6,NOW+14e6];
const ix=indexFromFile({meta:{fetched_at:NOW},rows:[row("KXPREMIERLEAGUE-27-ARS","English Premier League Winner?","Arsenal","sports.soccer.premier-league"),row("KXPREMIERLEAGUE-27-LFC","English Premier League Winner?","Liverpool","sports.soccer.premier-league"),
row("KXLALIGA-27-BAR","La Liga Winner?","Barcelona","sports.soccer.la-liga"),row("KXUCL-27-RMA","UEFA Champions League Winner?","Real Madrid","sports.soccer.ucl"),row("KXNBA-27-OKC","Pro Basketball Champion","Oklahoma City","sports.nba"),row("KXSB-27-SF","Pro Football Champion","San Francisco","sports.nfl"),row("KXMLB-27-LAD","Pro Baseball Champion","Los Angeles D","sports.mlb"),row("KXNCAAF-27-UGA","College Football National Championship Winner","Georgia","sports.cfb"),row("KXNFLNFCCHAMP-27-SF","National Football Conference Champion","San Francisco","sports.nfl"),row("KXNBAEAST-27-BOS","Eastern Conference Winner?","Boston","sports.nba"),row("KXNFLNFCWEST-27-SF","NFC West Division Winner?","San Francisco","sports.nfl"),
row("KXEPLGAME-27JAN03ARSLFC-ARS","Arsenal vs Liverpool Winner?","Arsenal","sports.soccer.premier-league"),row("KXNBAGAME-27JAN03BOSOKC-BOS","Boston vs Oklahoma City","Boston","sports.nba")]} as never);
const ks=buildKalshiHomeStore(ix,buildStore({markets:{meta:{scanned_at:NOW,rule:{}},markets:[]},flags:{meta:{},flags:[]},model:{},backtest:{},ledgerSince:null} as never));
const all = (q: string) => searchKalshi(ix, { q, page: 1, page_size: 20, tz }, NOW).rows.map((r) => r.ticker);
it.each([
  ["epl champion", ["KXPREMIERLEAGUE-27-ARS", "KXPREMIERLEAGUE-27-LFC"]], ["epl title", ["KXPREMIERLEAGUE-27-ARS", "KXPREMIERLEAGUE-27-LFC"]],
  ["premier league championship", ["KXPREMIERLEAGUE-27-ARS", "KXPREMIERLEAGUE-27-LFC"]], ["arsenal title", ["KXPREMIERLEAGUE-27-ARS"]], ["la liga title", ["KXLALIGA-27-BAR"]], ["La Liga champion", ["KXLALIGA-27-BAR"]], ["ncaaf title", ["KXNCAAF-27-UGA"]],
  ["nfc west champion", ["KXNFLNFCWEST-27-SF"]], ["eastern conference title", ["KXNBAEAST-27-BOS"]],
  ["champions league winner", ["KXUCL-27-RMA"]], ["champions league title", ["KXUCL-27-RMA"]], ["nba title", ["KXNBA-27-OKC"]], ["nba champion", ["KXNBA-27-OKC"]],
  ["nfc champion", ["KXNFLNFCCHAMP-27-SF"]], ["national championship", ["KXNCAAF-27-UGA"]],
] as const)("%s", (q, want) => {
  expect(all(q)).toEqual(want);
  expect(kalshiWordHits(ks, q, { tz }).map((h) => h.id.slice(7))).toEqual(want);
  expect(searchParlayBets(ks, q, ks).length).toBeGreaterThan(0);
});
