// The hard computer player: how it plans, haggles and finishes a game.
import assert from "node:assert/strict";
import { test } from "node:test";
import { randomChoice, seeded } from "../game/autoplay.js";
import { CARDS, CHECKS } from "../game/data.js";
import { actorOf, createGame, transition } from "../game/engine.js";
import { think } from "../game/planner.js";
import { LEVELS, pickMove } from "../game/policy.js";
import { WEIGHTS, facts, judge } from "../game/value.js";
import { act, market, put, table, task } from "./helpers.js";

const NAMES = ["A", "B", "C", "D", "E"];

test("the hard player never stands still, and wins against chance", () => {
  // A hasty version, to keep this short.
  const hasty = { worlds: 1, plans: 3, width: 2, depth: 3 };
  for (const seed of [1, 2]) {
    const rng = seeded(seed);
    let s = createGame(NAMES.slice(0, 1 + seed), {}, seed);
    let moves = 0;
    while (s.phase !== "over") {
      assert.ok(++moves < 1000, "the game goes on for ever");
      const p = actorOf(s);
      s = transition(s, p, p ? randomChoice(s, rng) : think(s, rng, hasty));
    }
    assert.deepEqual(s.result.winners, [0]);
  }
});
test("no computer player lets the market stand still for ever", () => {
  // Nothing but ended turns, for ten rounds.
  let s = table([{ loyalty: "afghan" }, { loyalty: "british" }]);
  for (let i = 0; i < 20; i++) s = act(s, "end");
  for (const level of LEVELS) {
    let now = s;
    while (actorOf(now) === 0) now = act(now, pickMove(now, seeded(1), level));
    const news = now.log.slice(s.log.length);
    assert.ok(
      news.some((e) => e.price !== undefined),
      level,
    );
  }
});
test("the hard player keeps to its budget with five at the table", () => {
  const rng = seeded(5);
  let s = createGame(NAMES, {}, 5);
  let most = 0;
  const report = (n) => (most = Math.max(most, n));
  for (let i = 0; i < 60; i++) {
    if (i % 6 === 0) think(s, rng, { report });
    s = transition(s, actorOf(s), pickMove(s, rng, "easy"));
  }
  assert.ok(most > 500 && most < 12000, `looked at ${most} positions`);
});

test("chances to win add up, and every fact has its weight", () => {
  const s = table([{ vp: 3 }, {}, { rupees: 9 }]);
  for (const f of facts(s))
    assert.deepEqual(Object.keys(f), Object.keys(WEIGHTS));
  const chances = [0, 1, 2].map((p) => Math.exp(judge(s, p) / 10));
  assert.ok(Math.abs(chances.reduce((a, b) => a + b) - 1) < 1e-9);
  assert.equal(Math.max(...chances), chances[0]);
});

/** Seat 0 wants to play card 25 (Punjab), where seat 1 rules with two tribes. */
function toll(rupees) {
  const s = table([
    { loyalty: "afghan", rupees, hand: [25] },
    { loyalty: "british", rupees: 4 },
  ]);
  put(s, 1, CARDS[25].region, 2);
  return act(s, "play:25:left");
}
test("bribes: the hard player pleads when it cannot pay, and knows when to stop", () => {
  let s = toll(1);
  const asked = [];
  while (task(s) === "bribe") {
    const id = pickMove(s, seeded(1));
    asked.push(id);
    s = act(s, id);
    if (task(s) === "bribeOffer") s = act(s, "refuse");
  }
  assert.ok(asked[0].startsWith("offer:"), asked[0]);
  assert.equal(asked.at(-1), "cancel");
  assert.ok(asked.length <= 3, asked.join());
});
test("bribes: the hard player holds out against somebody who can pay", () => {
  const s = act(toll(9), "offer:0");
  assert.equal(pickMove(s, seeded(1)), "refuse");
});

test("the hard player takes a win that is there to be taken", () => {
  const s = table([
    { loyalty: "afghan", rupees: 6, vp: 4 },
    { loyalty: "british", rupees: 6, vp: 2 },
  ]);
  put(s, "afghan", "kabul", 6);
  market(s, 0, 2, CHECKS[0]);
  assert.equal(pickMove(s, seeded(1)), `buy:${CHECKS[0]}`);
  const after = act(s, `buy:${CHECKS[0]}`);
  assert.deepEqual(after.result?.winners, [0]);
});
