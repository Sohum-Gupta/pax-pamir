// Turn clocks, with the time passed in by hand.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  clockView,
  expired,
  follow,
  newClock,
  remaining,
  settle,
  validateTimer,
} from "../server/clock.js";

const game = (owner, actor = owner) => ({
  phase: "turn",
  turn: { p: owner },
  pending: [{ p: actor }],
});
const start = (config) => {
  const c = newClock(validateTimer(config), 2);
  follow(c, game(0), 0);
  return c;
};
const step = (c, now, ...who) => {
  settle(c, now);
  follow(c, game(...who), now);
};

test("a turn limit covers the whole turn and starts again with the next", () => {
  const c = start({ turn: 60 });
  step(c, 20_000, 0);
  assert.equal(remaining(c, 30_000), 30_000);
  step(c, 30_000, 1);
  assert.equal(remaining(c, 30_000), 60_000);
  assert.ok(expired(c, 90_000));
});

test("a bank runs down over the game and grows by the increment", () => {
  const c = start({ bank: 600, increment: 10 });
  assert.equal(remaining(c, 0), 610_000);
  step(c, 100_000, 1);
  step(c, 150_000, 0);
  assert.equal(remaining(c, 150_000), 520_000);
  assert.deepEqual(clockView(c, 160_000).bank, [510_000, 560_000]);
});

test("answering on somebody else's turn is free for ten seconds", () => {
  const c = start({ bank: 600 });
  step(c, 1000, 0, 1);
  step(c, 9000, 0);
  assert.equal(c.bank[1], 600_000);
  step(c, 10_000, 0, 1);
  step(c, 25_000, 0);
  assert.equal(c.bank[1], 595_000);
});

test("no time passes while paused, and clocks stop at zero", () => {
  const c = start({ turn: 60, bank: 60, expiry: "pause" });
  settle(c, 10_000);
  c.paused = true;
  settle(c, 500_000);
  c.paused = false;
  assert.equal(remaining(c, 500_000), 50_000);
  settle(c, 900_000);
  assert.equal(remaining(c, 900_000), 0);
  const over = start({ turn: 60, expiry: "overtime" });
  settle(over, 90_000);
  assert.equal(remaining(over, 90_000), -30_000);
});

test("impossible settings are refused", () => {
  for (const bad of [
    { turn: 5 },
    { turn: "60" },
    { bank: -60 },
    { increment: 10 },
    { turn: 60, expiry: "explode" },
  ])
    assert.throws(() => validateTimer(bad));
});
