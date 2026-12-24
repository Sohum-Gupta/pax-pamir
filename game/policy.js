// The computer player. It looks one step ahead: it tries each legal choice,
// scores where that leaves its seat, and takes the best. It is a sensible
// beginner, not an expert. It judges only by what its seat may see: the deck,
// other hands and the outcome of a draw never enter the score.
import { CARDS } from "./data.js";
import { actorOf, decision, transition } from "./engine.js";
import {
  courtLimit,
  cylinders,
  dominantCoalition,
  handLimit,
  influence,
  inPlay,
  marketSlots,
  splitPoints,
  stars,
} from "./state.js";

const MAX_STEPS = 12; // choices followed inside one action

/** Points each seat would get if a Dominance Check came now. */
function checkNow(s) {
  const coalition = dominantCoalition(s);
  return splitPoints(
    s.players.map((pl, p) =>
      !coalition
        ? inPlay(s, cylinders(p)).length
        : pl.loyalty === coalition
          ? influence(s, p)
          : null,
    ),
    coalition ? [5, 3, 1] : [3, 1],
  );
}
/** From 0.35 with no check in sight to 1.2 when one can be bought for nothing. */
function urgency(s) {
  const cols = marketSlots(s)
    .filter((x) => CARDS[x.card]?.check)
    .map((x) => x.col);
  return cols.length ? 1.2 - 0.12 * Math.min(...cols) : 0.35;
}

/** How good the position is for seat `p`, from public facts and its own hand size. */
export function score(s, p) {
  const points = checkNow(s);
  const near = urgency(s);
  const worth = s.players.map((pl, q) => {
    const court = pl.court.reduce((n, id) => n + 1 + 0.35 * CARDS[id].rank, 0);
    const spare = Math.max(0, pl.court.length - courtLimit(s, q));
    const hand = Math.min(pl.hand.length, handLimit(s, q));
    return (
      8 * pl.vp +
      2 * near * points[q] +
      0.7 * influence(s, q) +
      0.4 * inPlay(s, cylinders(q)).length +
      0.45 * Math.min(pl.rupees, 6) +
      0.12 * Math.max(0, pl.rupees - 6) +
      0.2 * stars(s, q, "economic") +
      0.9 * hand +
      court -
      1.8 * spare
    );
  });
  const mine = s.players[p].loyalty;
  const blocks = (c) => inPlay(s, c).length;
  const others = worth.filter((_, q) => q !== p);
  const rivals =
    0.45 * Math.max(...others) +
    (0.25 * others.reduce((a, b) => a + b, 0)) / others.length;
  return worth[p] - rivals + (mine ? 0.35 * blocks(mine) : 0);
}

const mineToFinish = (s, p) =>
  actorOf(s) === p &&
  !["main", "trimCourt", "trimHand"].includes(s.pending[0].type);

/** The best of the choices on offer, looking only one choice ahead. */
function greedy(s, p) {
  let best = null;
  for (const c of decision(s, p).choices) {
    // Asking for a discount hands the decision over, so it is never followed.
    if (c.id.startsWith("offer:")) continue;
    const after = transition(s, p, c.id);
    const value = score(after, p) + (c.id === "done" ? 0 : 0.01);
    if (!best || value > best.value) best = { id: c.id, after, value };
  }
  return best;
}
/** Follows an action to its end and scores that. */
function follow(s, p) {
  for (let i = 0; i < MAX_STEPS && mineToFinish(s, p); i++) {
    // Whatever a hand swap or an answer brings is not known beforehand.
    if (s.commit) break;
    s = greedy(s, p).after;
  }
  return score(s, p);
}

/** What the card itself adds beyond being one more card. */
function appeal(s, p, id) {
  const c = CARDS[id];
  if (c.check) {
    const points = checkNow(s);
    const others = points.filter((_, q) => q !== p);
    return 3 * (points[p] - Math.max(...others)) - 1;
  }
  if (c.event) return -0.6;
  const clash = c.patriot && c.patriot !== s.players[p].loyalty;
  return (
    0.3 * c.rank +
    0.12 * c.impactIcons.length +
    (c.patriot ? (clash ? -0.8 : 0.8) : 0)
  );
}

/** The id of the choice the computer makes for whoever has to act. */
export function pickMove(s, rng = Math.random) {
  const p = actorOf(s);
  const d = decision(s, p);
  if (d.choices.length === 1) return d.choices[0].id;
  if (d.type === "bribeOffer")
    return d.offer && d.offer * 2 >= d.amount ? "accept" : "refuse";
  let best = null;
  for (const c of d.choices) {
    if (c.id.startsWith("offer:")) continue;
    let value;
    if (c.id === "end" || c.id.startsWith("swap:"))
      value = score(s, p); // what comes next is hidden
    else if (c.id === "cancel") value = score(s, p) - 0.3;
    else {
      const after = transition(s, p, c.id);
      value = mineToFinish(after, p) ? follow(after, p) : score(after, p);
      if (c.id.startsWith("buy:")) value += appeal(s, p, c.card);
      // Starting an action that goes nowhere only spends it.
      if (d.type === "main") value -= 0.25;
    }
    value += rng() * 0.2;
    if (!best || value > best.value) best = { id: c.id, value };
  }
  return best.id;
}
