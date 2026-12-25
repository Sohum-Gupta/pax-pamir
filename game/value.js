// How good a position is, as the strong computer player sees it. Each seat gets a
// score from the facts below, and the scores together give everybody's chance to
// win. The weights were learned from the results of thousands of games that
// computer players played against each other: see scripts/train.js. Only `court`
// was raised by hand, so that cards get played instead of kept.
import { CARDS, COALITIONS, REGIONS } from "./data.js";
import {
  checkNow,
  checksLeft,
  countAt,
  countInPlay,
  courtLimit,
  cylinders,
  handLimit,
  hostageBribe,
  influence,
  isFavored,
  isWakhan,
  openGifts,
  rulerOf,
} from "./state.js";

export const WEIGHTS = {
  vp: 0.3888,
  vpLate: -0.1936,
  pointsNow: 0.1823,
  pointsSoon: 0.1579,
  pointsLater: 0.1833,
  pointsSomeday: 0.1068,
  winNow: 0.9065,
  winSoon: 0.992,
  lossNow: -0.1643,
  cylinders: 0.1597,
  influence: 0.078,
  loyalLead: 0.1208,
  dominant: -0.7286,
  purse: 0.1124,
  savings: 0.0827,
  riches: 0.0308,
  court: 0.05,
  political: 0.0525,
  intelligence: 0.0537,
  economic: 0.0202,
  military: 0.0303,
  overLimit: -0.0774,
  hand: -0.0351,
  handRank: 0.0746,
  handPatriots: 0.0114,
  handClashes: -0.0685,
  rules: 0.1212,
  tribes: 0.0072,
  gifts: 0.0842,
  prizes: 0.0089,
  favored: -0.2067,
  bonusActions: 0.2597,
  hostages: -0.0598,
  toMove: 0.341,
  movesNext: 0.1705,
  tax: 0.1248,
  gift: 0.1247,
  build: -0.0188,
  move: -0.1013,
  betray: 0.0164,
  battle: 0.1253,
};

/** What the weights are for: one object of numbers for each seat. */
export function facts(s) {
  const left = checksLeft(s);
  // Payout of a check right now, and how close the nearest one is to the edge.
  const { points, coalition } = checkNow(s, left <= 1);
  let near = Infinity;
  for (const row of s.market)
    for (let col = 0; col < row.length; col++)
      if (CARDS[row[col].card]?.check) near = Math.min(near, col);
  const blocks = COALITIONS.map((c) => countInPlay(s, c));
  const rulers = REGIONS.map((r) => rulerOf(s, r));
  const after = s.players.map((pl, q) => pl.vp + points[q]);

  return s.players.map((pl, p) => {
    const f = {
      vp: pl.vp,
      vpLate: (pl.vp * (4 - left)) / 4,
      pointsNow: near === 0 ? points[p] : 0,
      pointsSoon: near > 0 && near < 3 ? points[p] : 0,
      pointsLater: near > 2 && near < 6 ? points[p] : 0,
      pointsSomeday: near > 5 ? points[p] : 0,
      winNow: 0,
      winSoon: 0,
      lossNow: 0,
      cylinders: countInPlay(s, cylinders(p)),
      influence: influence(s, p),
      loyalLead: 0,
      dominant:
        coalition && (coalition === pl.loyalty || isWakhan(s, p)) ? 1 : 0,
      purse: Math.min(pl.rupees, 2),
      savings: Math.max(0, Math.min(pl.rupees, 6) - 2),
      riches: Math.max(0, pl.rupees - 6),
      court: pl.court.length,
      political: 0,
      intelligence: 0,
      economic: 0,
      military: 0,
      overLimit: Math.max(0, pl.court.length - courtLimit(s, p)),
      hand: Math.min(pl.hand.length, handLimit(s, p)),
      handRank: 0,
      handPatriots: 0,
      handClashes: 0,
      rules: 0,
      tribes: 0,
      gifts: 3 - openGifts(s, p).length,
      prizes: pl.prizes.length,
      favored: 0,
      bonusActions: 0,
      hostages: 0,
      toMove: s.turn.p === p ? 1 : 0,
      movesNext: (s.turn.p + 1) % s.players.length === p ? 1 : 0,
      tax: 0,
      gift: 0,
      build: 0,
      move: 0,
      betray: 0,
      battle: 0,
    };
    // The last check ends the game, and so does a lead of four points.
    const rival = Math.max(...after.filter((_, q) => q !== p));
    if (near < 3 && (left <= 1 || Math.abs(after[p] - rival) >= 4)) {
      if (after[p] > rival) f[near ? "winSoon" : "winNow"] = 1;
      else if (!near) f.lossNow = 1;
    }
    if (pl.loyalty) {
      const mine = COALITIONS.indexOf(pl.loyalty);
      const other = Math.max(...blocks.filter((_, i) => i !== mine));
      f.loyalLead = Math.max(-6, Math.min(6, blocks[mine] - other));
    }
    for (const id of pl.court) {
      const { suit, rank, actions } = CARDS[id];
      f[suit] += rank;
      for (const action of actions) f[action] = 1;
      if (hostageBribe(s, p, id)) f.hostages++;
      if (isFavored(s, p, id)) {
        f.favored++;
        if (actions.length) f.bonusActions++;
      }
    }
    for (const id of pl.hand) {
      const { rank, patriot } = CARDS[id];
      f.handRank += rank;
      if (patriot) f[patriot === pl.loyalty ? "handPatriots" : "handClashes"]++;
    }
    for (let i = 0; i < REGIONS.length; i++) {
      if (rulers[i] === p) f.rules++;
      f.tribes += countAt(s, cylinders(p), REGIONS[i]);
    }
    return f;
  });
}

/** Ten times the logarithm of the chance that seat `p` wins; 0 is certain. */
export function judge(s, p) {
  if (s.phase === "over") {
    const { winners } = s.result;
    return winners.includes(p) ? 10 * Math.log(1 / winners.length) : -100;
  }
  // Both lists are in the order in which facts() writes them down.
  const weights = Object.values(WEIGHTS);
  const scores = facts(s).map((f) => {
    let score = 0;
    Object.values(f).forEach((x, i) => (score += weights[i] * x));
    return score;
  });
  let all = 0;
  for (const score of scores) all += Math.exp(score - scores[p]);
  return -10 * Math.log(all);
}
