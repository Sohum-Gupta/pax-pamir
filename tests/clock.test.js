// Turn clocks, with the time passed in by hand.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  addTime,
  announce,
  binding,
  clockView,
  expired,
  follow,
  newClock,
  reconfigure,
  remaining,
  settle,
  upgraded,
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

test("the opening choice has its own limit and never costs bank time", () => {
  const c = newClock(validateTimer({ bank: 600, increment: 30 }), 2);
  follow(c, game(null, 1), 0);
  assert.equal(remaining(c, 0), 120_000);
  step(c, 50_000, 1);
  assert.deepEqual(c.bank, [600_000, 630_000]);
  assert.equal(c.total[1], 50_000);
});

test("changing the times keeps what a bank has used, a restart does not", () => {
  const old = start({ turn: 300, bank: 600, increment: 10 });
  step(old, 100_000, 1);
  addTime(old, 60, 110_000);
  const next = validateTimer({ turn: 60, bank: 1200 });
  const c = reconfigure(old, next, {}, 120_000);
  assert.deepEqual(c.bank, [1_110_000, 1_250_000]);
  assert.equal(remaining(c, 120_000), 60_000);
  const full = reconfigure(old, next, { refill: true }, 120_000);
  assert.deepEqual(full.bank, [1_200_000, 1_200_000]);
  assert.deepEqual(full.used, [0, 0]);
  assert.deepEqual(full.total, [100_000, 20_000]);
  assert.equal(full.actor, 1);
});

test("time is counted without a clock, which can start and stop midway", () => {
  const c = start({});
  assert.deepEqual(clockView(c, 40_000).total, [40_000, 0]);
  assert.equal(clockView(c, 40_000).last.turn, 300);
  const on = reconfigure(c, validateTimer({ turn: 90 }), {}, 40_000);
  assert.equal(remaining(on, 40_000), 90_000);
  const off = reconfigure(on, validateTimer(), {}, 50_000);
  assert.equal(remaining(off, 50_000), null);
  assert.equal(off.last.turn, 90);
  assert.equal(off.total[0], 50_000);
});

test("an empty bank is announced once, until it is filled again", () => {
  const c = start({ turn: 600, bank: 60 });
  assert.equal(announce(c, 59_000), null);
  assert.equal(binding(c, 59_000), "bank");
  assert.equal(announce(c, 61_000), "bank");
  step(c, 61_000, 1);
  step(c, 62_000, 0);
  assert.equal(announce(c, 63_000), null);
  addTime(c, 60, 63_000);
  assert.equal(announce(c, 200_000), "bank");
});

test("clocks saved by an older version still work", () => {
  const { last, total, used, gained, empty, ...old } = start({ turn: 60 });
  const c = upgraded(old);
  assert.equal(remaining(c, 20_000), 40_000);
  assert.deepEqual(clockView(c, 20_000).total, [20_000, 0]);
});
