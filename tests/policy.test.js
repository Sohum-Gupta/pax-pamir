// The computer player: legal, honest and better than chance.
import assert from "node:assert/strict";
import { test } from "node:test";
import { randomChoice, seeded } from "../game/autoplay.js";
import { actorOf, createGame, transition } from "../game/engine.js";
import { pickMove } from "../game/policy.js";

test("it beats random play in most games", () => {
  let won = 0;
  for (let seed = 1; seed <= 8; seed++) {
    const players = 2 + (seed % 3);
    const me = seed % players;
    const rng = seeded(seed);
    let s = createGame(["A", "B", "C", "D"].slice(0, players), {}, seed);
    while (s.phase !== "over") {
      const p = actorOf(s);
      s = transition(s, p, p === me ? pickMove(s, rng) : randomChoice(s, rng));
    }
    if (s.result.winners.includes(me)) won++;
  }
  assert.ok(won >= 6, `won ${won} of 8`);
});

test("what it cannot see never changes its choice", () => {
  const rng = seeded(9);
  let s = createGame(["A", "B", "C"], {}, 9);
  for (let i = 0; s.phase !== "over" && i < 120; i++) {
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
    const still = () => 0.5;
    const id = pickMove(s, still);
    assert.equal(pickMove(other, still), id);
    s = transition(s, p, rng() < 0.7 ? id : randomChoice(s, rng));
  }
});
