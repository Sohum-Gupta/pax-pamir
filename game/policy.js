// The computer players. "easy" looks a single action ahead and minds only its own
// table. "medium" plans a whole turn: it follows the most promising lines of
// actions to their end and starts the best one. "hard" also thinks about what
// the others will answer, and haggles: see planner.js. All of them judge by what
// their seat may see: the deck, other hands and the outcome of a draw never
// enter the score.
import { CARDS } from "./data.js";
import { actorOf, decision, preview } from "./engine.js";
import { think } from "./planner.js";
import {
  checkNow,
  courtLimit,
  cylinders,
  handLimit,
  hasBought,
  influence,
  countInPlay,
  marketSlots,
  restless,
  stars,
} from "./state.js";

export const LEVELS = ["easy", "medium", "hard"];
const MAX_STEPS = 12; // choices followed inside one action
const DEPTH = 5; // actions followed in one plan, bonus actions included
const WIDTH = 6; // lines kept after each of them

/** From 0.35 with no check in sight to 1.2 when one can be bought for nothing. */
function urgency(s) {
  const cols = marketSlots(s)
    .filter((x) => CARDS[x.card]?.check)
    .map((x) => x.col);
  return cols.length ? 1.2 - 0.12 * Math.min(...cols) : 0.35;
}

/** How good the position is for seat `p`, from public facts and its own hand size. */
function score(s, p) {
  const { points } = checkNow(s, false);
  const near = urgency(s);
  const worth = s.players.map((pl, q) => {
    const court = pl.court.reduce((n, id) => n + 1 + 0.35 * CARDS[id].rank, 0);
    const spare = Math.max(0, pl.court.length - courtLimit(s, q));
    const hand = Math.min(pl.hand.length, handLimit(s, q));
    return (
      8 * pl.vp +
      2 * near * points[q] +
      0.7 * influence(s, q) +
      0.4 * countInPlay(s, cylinders(q)) +
      0.45 * Math.min(pl.rupees, 6) +
      0.12 * Math.max(0, pl.rupees - 6) +
      0.2 * stars(s, q, "economic") +
      0.9 * hand +
      court -
      1.8 * spare
    );
  });
  const mine = s.players[p].loyalty;
  const blocks = (c) => countInPlay(s, c);
  const others = worth.filter((_, q) => q !== p);
  const rivals =
    0.45 * Math.max(...others) +
    (0.25 * others.reduce((a, b) => a + b, 0)) / others.length;
  return worth[p] - rivals + (mine ? 0.35 * blocks(mine) : 0);
}

const mineToFinish = (s, p) =>
  actorOf(s) === p &&
  !["main", "trimCourt", "trimHand"].includes(s.pending[0].type);

/**
 * How good the position is for a planner. On top of `score` it knows when the
 * next check is certain, that the last one counts double, and that a lead of
 * four points ends the game, for better or worse.
 */
function outlook(s, p) {
  if (s.phase === "over")
    return s.result.winners.includes(p) ? WIN / s.result.winners.length : -WIN;
  const cols = marketSlots(s)
    .filter((x) => CARDS[x.card]?.check)
    .map((x) => x.col);
  if (!cols.length) return score(s, p);
  const col = Math.min(...cols);
  const { points, final: last } = checkNow(s);
  const price = col * (s.favored === "military" ? 2 : 1);
  const gain = (q) => points[q] - Math.max(...points.filter((_, r) => r !== q));
  // Left at the edge it resolves in this very cleanup. Otherwise somebody has
  // to want it and pay for it, or it drifts left as cards are bought.
  const wanted = s.players.some(
    (pl, q) => q !== p && pl.rupees >= price && gain(q) > 0,
  );
  const chance = !col ? 1 : wanted ? 0.75 : 0.5 / col;
  const after = s.players.map((pl, q) => pl.vp + points[q]);
  const best = Math.max(...after.filter((_, q) => q !== p));
  const lead = after[p] - best;
  const ends = last || Math.abs(lead) >= 4;
  const swing = points[p] - 0.6 * Math.max(...points.filter((_, q) => q !== p));
  return score(s, p) + chance * (5 * swing + (ends ? 25 * Math.sign(lead) : 0));
}
const WIN = 500;

/**
 * The choices worth weighing. Asking for a discount hands the decision over, so
 * it is never followed. Backing out of a bribe is the last resort: otherwise a
 * seat could start the same action and back out of it for ever.
 */
function sensible(s, p) {
  const all = decision(s, p).choices.filter((c) => !c.id.startsWith("offer:"));
  return all.length > 1 ? all.filter((c) => c.id !== "cancel") : all;
}
/** Plays an action to its end, or as far as this seat can see. */
function finish(s, p, judge) {
  // Whatever a hand swap or an answer brings is not known beforehand.
  for (let i = 0; i < MAX_STEPS && !s.commit && mineToFinish(s, p); i++) {
    let best = null;
    for (const c of sensible(s, p)) {
      const after = preview(s, p, c.id);
      const value = judge(after, p) + (c.id === "done" ? 0 : 0.01);
      if (!best || value > best.value) best = { after, value };
    }
    s = best.after;
  }
  return s;
}

/** What the card itself adds beyond being one more card. */
function appeal(s, p, id) {
  const c = CARDS[id];
  if (c.check) {
    const { points } = checkNow(s, false);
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

/** Whether an action came to nothing because its bribe is out of reach. */
const backedOut = (before, after) =>
  before.log.length === after.log.length && !after.commit;

/** The first choice of the best line of actions this turn. */
function plan(start, p, rng) {
  const hurry = restless(start);
  let best = { value: outlook(start, p), first: "end" };
  let lines = [{ s: start, extra: 0, first: null }];
  for (let depth = 0; depth < DEPTH && lines.length; depth++) {
    const next = [];
    for (const line of lines)
      for (const c of decision(line.s, p).choices) {
        if (c.id === "end") continue;
        // Either end of the court is as good for a card's own effects.
        if (c.side === "right" && !line.s.players[p].court.length) continue;
        const s = finish(preview(line.s, p, c.id), p, outlook);
        if (backedOut(line.s, s)) continue;
        const extra =
          line.extra -
          0.1 +
          (c.id.startsWith("buy:") ? appeal(line.s, p, c.card) : 0);
        const urge = hasBought(s) ? hurry : 0;
        const value = outlook(s, p) + extra + urge + rng() * 0.1;
        const first = line.first ?? c.id;
        if (value > best.value) best = { value, first };
        const open =
          s.phase !== "over" &&
          !s.commit &&
          s.pending[0].type === "main" &&
          actorOf(s) === p;
        if (open) next.push({ s, extra, first, value });
      }
    // The same cards bought in another order make the same position.
    const met = new Set();
    lines = next
      .sort((a, b) => b.value - a.value)
      .filter(({ value, extra }) => {
        const key = Math.round((value - extra) * 2);
        return !met.has(key) && met.add(key);
      })
      .slice(0, WIDTH);
  }
  return best.first;
}

/** The id of the choice the computer makes for whoever has to act. */
export function pickMove(s, rng = Math.random, level = "hard") {
  if (level === "hard") return think(s, rng);
  const p = actorOf(s);
  const d = decision(s, p);
  if (level === "medium" && d.type === "main" && d.choices.length > 1)
    return plan(s, p, rng);
  const judge = level === "medium" ? outlook : score;
  if (d.choices.length === 1) return d.choices[0].id;
  if (d.type === "bribeOffer")
    return d.offer && d.offer * 2 >= d.amount ? "accept" : "refuse";
  let best = null;
  for (const c of sensible(s, p)) {
    let value;
    if (c.id === "end" || c.id.startsWith("swap:"))
      value = judge(s, p); // what comes next is hidden
    else {
      const after = finish(preview(s, p, c.id), p, judge);
      if (d.type === "main" && backedOut(s, after)) continue;
      value = judge(after, p);
      if (c.id.startsWith("buy:")) value += appeal(s, p, c.card) + restless(s);
      // Starting an action that goes nowhere only spends it.
      if (d.type === "main") value -= 0.25;
    }
    value += rng() * 0.2;
    if (!best || value > best.value) best = { id: c.id, value };
  }
  return best.id;
}
