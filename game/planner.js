// The strong computer player. It imagines the cards it cannot see, lists whole
// turns it could take, lets every rival answer the most promising ones, and
// starts the turn that leaves it best off when its next turn comes round.
//
// `judge(s, p)` says how good a position is for seat `p`; see value.js.
import { actorOf, decision, preview } from "./engine.js";
import { imagine } from "./guess.js";
import { hasBought, restless } from "./state.js";
import { judge as learned } from "./value.js";

// `budget` is the number of positions looked at for one decision. It is a count
// and not a time, so that the same position always gets the same answer.
const DEFAULTS = {
  budget: 3000,
  worlds: 2, // imagined decks to try each turn against
  plans: 5, // turns that rivals get to answer
  width: 4, // lines kept after each action of a turn
  depth: 5, // actions in one turn, bonus actions included
  idle: 0.3, // what an unused action costs, so that a game never stands still
  prior: 0.3,
  judge: learned,
};
export const settings = (options) => ({
  ...DEFAULTS,
  ...options,
  spent: 0,
  hurry: 0,
});
const MAX_STEPS = 40; // decisions that one action can lead to
const END = { id: "end" };
// What an action has to be worth, so that none is taken for nothing.
const BOTHER = 0.03;
// How sure a seat is about a rival's answer: the smaller, the surer.
const DOUBT = 0.7;

/** Whether the next decision is what to do with a turn. */
export const atMain = (s) => s.phase !== "over" && s.pending[0].type === "main";
const sure = (gain) => 1 / (1 + Math.exp(-gain / DOUBT));

/** Plays one decision ahead, and counts it. */
function step(s, p, choice, o) {
  o.spent++;
  return preview(s, p, choice);
}
function best(list, value) {
  let top = null;
  for (const item of list) {
    const v = value(item);
    if (!top || v > top.v) top = { item, v };
  }
  return top?.item;
}

// ---------------------------------------------------------------- Bribes

const offersIn = (choices) => choices.filter((c) => c.id.startsWith("offer:"));

/** The position after an offer was made and accepted. */
const agreed = (s, p, to, offer, o) =>
  settle(step(step(s, p, offer, o), to, { id: "accept" }, o), o);

/** A bribe in a line that is only being explored: pay, or else plead. */
function quickBribe(s, p, o) {
  const { choices, to } = decision(s, p);
  const paid = choices.find((c) => c.id === "skip" || c.id === "pay");
  if (paid) return step(s, p, paid, o);
  const cancel = step(s, p, { id: "cancel" }, o);
  const offer = offersIn(choices).at(-1);
  if (!offer) return cancel;
  const deal = agreed(s, p, to, offer, o);
  return o.judge(deal, to) > o.judge(cancel, to) ? deal : cancel;
}

/**
 * What a bribe comes to without a discount: the payer pays in full, or does the
 * next best thing. `chance` is how likely the first is.
 */
function withoutDeal(s, o) {
  const { p } = s.pending[0];
  const { choices } = decision(s, p);
  const pay = choices.find((c) => c.id === "pay");
  const back = step(s, p, { id: "cancel" }, o);
  const other = best([back, ...actions(back, p, o).map((a) => a.s)], (x) =>
    standing(x, p, o),
  );
  if (!pay) return { chance: 0, other, paid: other };
  const paid = settle(step(s, p, pay, o), o);
  return { chance: sure(o.judge(paid, p) - o.judge(other, p)), other, paid };
}
const expected = ({ chance, other, paid }, q, o) =>
  chance * o.judge(paid, q) + (1 - chance) * o.judge(other, q);

/** Pay, back out or ask for a discount, and then for how much. */
function haggle(s, p, o) {
  const { choices, to } = decision(s, p);
  if (choices.some((c) => c.id === "skip")) return "skip";
  const offers = offersIn(choices);
  const plain = withoutDeal(s, o);
  const pay = choices.some((c) => c.id === "pay");
  const worth = o.judge(plain.paid, p);
  const mine = Math.max(worth, o.judge(plain.other, p));
  const theirs = expected(plain, to, o);
  // Asking is free, but asking again and again is a nuisance: one request when
  // the full bribe is within reach, and otherwise a second one for all there is.
  const asked = offers.length && offers[0].amount > 0;
  const open = !asked ? offers : pay ? [] : offers.slice(-1);
  // Backing out without having asked could start the same action for ever.
  let top = pay
    ? { id: "pay", value: mine + 0.15 }
    : { id: "cancel", value: -Infinity };
  for (const offer of open) {
    const deal = agreed(s, p, to, offer, o);
    const yes = sure(o.judge(deal, to) - theirs);
    const value = yes * o.judge(deal, p) + (1 - yes) * mine;
    // Nobody likes to be asked for what they would never give.
    if (pay && yes < 0.35) continue;
    if (value > top.value) top = { id: offer.id, value };
  }
  return top.id;
}
/** Take a lower bribe, or hold out for the full one. */
function answer(s, p, o) {
  const accepted = settle(step(s, p, { id: "accept" }, o), o);
  const refused = step(s, p, { id: "refuse" }, o);
  return o.judge(accepted, p) > expected(withoutDeal(refused, o), p, o)
    ? "accept"
    : "refuse";
}

// ---------------------------------------------------------------- Turns

/** The next decision, made by whoever has to and without looking further. */
export function greedy(s, o) {
  const p = actorOf(s);
  if (s.pending[0].type === "bribe") return quickBribe(s, p, o);
  if (s.pending[0].type === "move") return march(s, p, o);
  const { choices } = decision(s, p);
  if (choices.length === 1) return step(s, p, choices[0], o);
  // Of two equal choices, doing something beats stopping.
  return best(
    choices.map((c) => ({ c, s: step(s, p, c, o) })),
    (x) => o.judge(x.s, p) + (x.c.id === "done" ? 0 : 0.01),
  ).s;
}
/**
 * A whole move action. A piece may have to pass through a useless place to get
 * somewhere, and pieces that gain nothing by moving had better stay.
 */
function march(s, p, o) {
  const rated = (x, moves) => ({ s: x, v: o.judge(x, p) - 0.02 * moves });
  const stop = (x) => step(x, p, { id: "done" }, o);
  let top = rated(stop(s), 0);
  let lines = [s];
  for (let moves = 1; lines.length; moves++) {
    const next = lines.flatMap((line) =>
      decision(line, p)
        .choices.filter((c) => c.id !== "done")
        .map((c) => rated(step(line, p, c, o), moves)),
    );
    next.sort((a, b) => b.v - a.v);
    if (next.length && next[0].v > top.v) top = next[0];
    lines = next
      .map((x) => x.s)
      .filter((x) => x.phase !== "over" && x.pending[0].type === "move")
      .slice(0, 3);
  }
  return top.s.phase !== "over" && top.s.pending[0].type === "move"
    ? stop(top.s)
    : top.s;
}
/** Follows an action, or a cleanup, to its end. */
function settle(s, o) {
  for (let i = 0; i < MAX_STEPS && s.phase !== "over" && !atMain(s); i++)
    s = greedy(s, o);
  return s;
}
/** Whether an action came to nothing because its bribe is out of reach. */
const stuck = (before, after) =>
  after.phase !== "over" &&
  before.turn.p === after.turn.p &&
  before.turn.actions === after.turn.actions &&
  before.turn.used.length === after.turn.used.length;

/** Every action open at a main decision, played to its end. */
function actions(s, p, o) {
  const out = [];
  for (const c of decision(s, p).choices) {
    // Either end of the court is as good for a card's own effects.
    if (c.id === "end" || (c.side === "right" && !s.players[p].court.length))
      continue;
    const after = settle(step(s, p, c, o), o);
    if (!stuck(s, after)) out.push({ id: c.id, s: after });
  }
  return out;
}

/** What a position is worth to the player whose turn it is. */
const standing = (s, p, o) =>
  o.judge(s, p) -
  (s.phase !== "over" && s.turn.p === p ? o.idle * s.turn.actions : 0) +
  (o.hurry && hasBought(s) ? o.hurry : 0);

/** A short-sighted turn, for guessing what the others will do. */
export function quickTurn(s, o) {
  const p = actorOf(s);
  while (atMain(s) && actorOf(s) === p) {
    const next = best(
      [{ s }, ...actions(s, p, o)],
      (a) => standing(a.s, p, o) - (a.s === s ? 0 : BOTHER),
    );
    if (next.s === s) return settle(step(s, p, END, o), o);
    s = next.s;
  }
  return s;
}

/** Whole turns that go on from `start`, whose first choice was `first`. */
function turns(start, p, first, o, { width, depth } = o) {
  const all = [{ s: start, first, value: standing(start, p, o) }];
  const open = (x) => atMain(x.s) && actorOf(x.s) === p;
  let lines = all.filter(open);
  for (let i = 0; i < depth && lines.length && o.spent < o.budget / 2; i++) {
    const next = lines.flatMap((line) =>
      actions(line.s, p, o).map((a) => ({
        s: a.s,
        first: line.first ?? a.id,
        value: standing(a.s, p, o) - BOTHER * (i + 1),
      })),
    );
    // The same actions in another order make the same position.
    const met = new Set();
    const kept = next
      .sort((a, b) => b.value - a.value)
      .filter(({ value }) => {
        const key = Math.round(value * 1e6);
        return !met.has(key) && met.add(key);
      });
    all.push(...kept.slice(0, o.plans));
    lines = kept.filter(open).slice(0, width);
  }
  return all;
}

/** Ends the turn in an imagined world, up to the next turn of seat `p`. */
function playOn(s, world, p, o) {
  if (s.phase === "over") return s;
  if (s.deck.length === world.deck.length)
    s = { ...s, deck: world.deck, unused: world.unused };
  if (atMain(s) && actorOf(s) === p) s = step(s, p, END, o);
  s = settle(s, o);
  for (let i = 0; i < 6 && atMain(s) && actorOf(s) !== p; i++)
    s = settle(quickTurn(s, o), o);
  return s;
}

const friends = (s, coalition) =>
  s.players.filter((pl) => pl.loyalty === coalition).length;

/** The best of all plans that start with one of these choices. */
function choosePlan(state, p, { choices, type }, rng, o) {
  const worlds = Array.from({ length: o.worlds }, () => imagine(state, p, rng));
  const [s] = worlds;
  o.hurry = restless(state);
  let plans;
  if (type === "main") plans = turns(s, p, null, o);
  else {
    const brief = { width: 2, depth: 2 };
    plans = choices.flatMap((c) => {
      const after = settle(step(s, p, c, o), o);
      return state.turn.p === p
        ? turns(after, p, c.id, o, brief).map((plan) => ({
            ...plan,
            // Pieces that gain nothing by moving stay where they are, but a
            // battle that has begun is worth winning.
            fuss: (type === "move") === (c.id !== "done") ? 0.05 : 0,
          }))
        : [
            {
              s: after,
              first: c.id,
              value: standing(after, p, o),
              // The first loyalty hardly matters yet, but a table where all
              // choose the same is dull.
              fuss: c.coalition
                ? 1.5 * rng() + 1.2 * friends(s, c.coalition)
                : 0,
            },
          ];
    });
  }
  plans = plans
    .map((plan) => ({ ...plan, value: plan.value - (plan.fuss ?? 0) }))
    .sort((a, b) => b.value - a.value)
    .slice(0, o.plans);
  const same = plans.every((x) => x.first === plans[0].first);
  if (plans.length === 1 || (same && !o.whole)) return plans[0];

  const totals = plans.map(() => 0);
  let n = 0;
  for (const world of worlds) {
    if (n && o.spent > o.budget) break;
    plans.forEach((plan, i) => {
      totals[i] += o.judge(playOn(plan.s, world, p, o), p);
    });
    n++;
  }
  return best(
    plans.map((plan, i) => ({
      ...plan,
      value:
        totals[i] / n +
        o.prior * plan.value -
        (plan.fuss ?? 0) +
        (hasBought(plan.s) ? o.hurry : 0),
    })),
    (plan) => plan.value,
  );
}

/** The id of the best choice for whoever has to act. */
export function think(state, rng = Math.random, options = {}) {
  const o = settings(options);
  const p = actorOf(state);
  const d = decision(state, p);
  if (d.choices.length === 1) return d.choices[0].id;
  if (d.type === "bribe") return haggle(imagine(state, p, rng), p, o);
  if (d.type === "bribeOffer") return answer(imagine(state, p, rng), p, o);
  const { first } = choosePlan(state, p, d, rng, o);
  options.report?.(o.spent);
  return first ?? "end";
}

/** A whole turn at once, for practice games. It bribes without haggling. */
export function takeTurn(state, rng, options = {}) {
  const o = settings({ ...options, whole: true });
  const p = actorOf(state);
  const { s } = choosePlan(state, p, decision(state, p), rng, o);
  // Back from the imagined world, where the past was left out.
  const { deck, unused, log } = state;
  const real = { ...s, deck, unused, log: [...log, ...s.log] };
  if (!atMain(real) || actorOf(real) !== p) return real;
  return settle(step(real, p, END, o), o);
}
