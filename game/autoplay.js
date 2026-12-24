// Plays random legal choices, to explore the rules in tests. It is not meant to
// be a good opponent. An operation is picked first and then one of its choices,
// so rare operations are not drowned out by long lists of targets.
import { actorOf, decision, transition } from "./engine.js";
import { CARDS } from "./data.js";

/** A small seeded random source, so that any failure can be replayed. */
export function seeded(seed) {
  let x = seed >>> 0 || 1;
  return () => {
    x ^= x << 13;
    x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5;
    x >>>= 0;
    return x / 2 ** 32;
  };
}

const WEIGHTS = { end: 0.4, done: 0.3, cancel: 0.3, decline: 0.5, refuse: 0.5 };
export function randomChoice(s, rng) {
  const { choices, title } = decision(s, actorOf(s));
  if (!choices.length) throw new Error(`No legal choice: ${title}`);
  const groups = {};
  for (const c of choices) {
    const [op, , action] = c.id.split(":");
    const check = op === "buy" && CARDS[c.card].check;
    (groups[op === "act" ? `act:${action}` : check ? "check" : op] ??= []).push(
      c,
    );
  }
  const ops = Object.keys(groups);
  const weight = (op) => WEIGHTS[op] ?? 1;
  let r = rng() * ops.reduce((n, op) => n + weight(op), 0);
  const op = ops.find((x) => (r -= weight(x)) < 0) ?? ops.at(-1);
  return groups[op][Math.floor(rng() * groups[op].length)].id;
}

/** Plays to the end, calling `watch(before, choiceId, after)` for every move. */
export function playOut(s, rng, watch = () => {}, limit = 20000) {
  for (let i = 0; s.phase !== "over"; i++) {
    if (i > limit) throw new Error("The game did not end.");
    const id = randomChoice(s, rng);
    const after = transition(s, actorOf(s), id);
    watch(s, id, after);
    s = after;
  }
  return s;
}
