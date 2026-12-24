// The computer players: legal, honest, and better the higher their level.
import assert from "node:assert/strict";
import { test } from "node:test";
import { randomChoice, seeded } from "../game/autoplay.js";
import { actorOf, createGame, transition } from "../game/engine.js";
import { imagine } from "../game/guess.js";
import { assertInvariants } from "../game/invariants.js";
import { LEVELS, pickMove } from "../game/policy.js";
import { checksLeft } from "../game/state.js";

const NAMES = ["A", "B", "C", "D", "E"];

/** How many of `games` one player wins against the others. */
function wins(games, mine, theirs) {
  let won = 0;
  for (let seed = 1; seed <= games; seed++) {
    const players = 2 + (seed % 3);
    const me = seed % players;
    const rng = seeded(seed);
    let s = createGame(NAMES.slice(0, players), {}, seed);
    while (s.phase !== "over") {
      const p = actorOf(s);
      s = transition(s, p, (p === me ? mine : theirs)(s, rng));
    }
    if (s.result.winners.includes(me)) won++;
  }
  return won;
}
test("the medium player beats random play in most games", () => {
  const won = wins(8, (s, rng) => pickMove(s, rng, "medium"), randomChoice);
  assert.ok(won >= 6, `won ${won} of 8`);
});

test("what they cannot see never changes their choice", () => {
  const rng = seeded(9);
  let s = createGame(["A", "B", "C"], {}, 9);
  for (let i = 0; s.phase !== "over" && i < 60; i++) {
    const p = actorOf(s);
    const other = structuredClone(s);
    other.deck.reverse();
    other.rng = 12345;
    // Trade each rival's hand for cards nobody has seen.
    for (const [q, pl] of other.players.entries())
      if (q !== p)
        pl.hand = pl.hand.map((id) => {
          const i = other.unused.findIndex((x) => x <= 100);
          return other.unused.splice(i, 1, id)[0];
        });
    let id;
    for (const level of LEVELS) {
      id = pickMove(s, seeded(i), level);
      assert.equal(pickMove(other, seeded(i), level), id, level);
    }
    s = transition(s, p, rng() < 0.7 ? id : randomChoice(s, rng));
  }
});

test("hands follow from what was bought in the open", () => {
  let swaps = 0;
  for (let seed = 1; seed <= 24; seed++) {
    const rng = seeded(seed);
    let s = createGame(NAMES.slice(0, 2 + (seed % 4)), {}, seed);
    for (let i = 0; s.phase !== "over"; i++) {
      if (i % 9 === 0) {
        const guess = imagine(s, actorOf(s), rng);
        assertInvariants(guess);
        assert.equal(guess.deck.length, s.deck.length);
        assert.equal(checksLeft(guess), checksLeft(s));
        const sorted = (g) => g.players.map((pl) => [...pl.hand].sort());
        assert.deepEqual(sorted(guess), sorted(s));
      }
      s = transition(s, actorOf(s), randomChoice(s, rng));
    }
    swaps += s.log.filter((e) => e.swap).length;
  }
  assert.ok(swaps, "some hands were exchanged on the way");
});
