// The coach speaks from what a seat may see, in every position of whole games.
import assert from "node:assert/strict";
import test from "node:test";
import { seeded } from "../game/autoplay.js";
import { actorOf, createGame, transition } from "../game/engine.js";
import { pickMove } from "../game/policy.js";
import { viewFor } from "../game/view.js";
import { coachSays, gotIt, setCoaching } from "../web/coach.js";

test("The coach has sensible words all game long, and stops when told", () => {
  const heard = new Set();
  for (let seed = 1; seed <= 4; seed++) {
    setCoaching(true);
    const rng = seeded(seed);
    let s = createGame(["Ana", "Ben", "Cy"], {}, seed);
    let since = 0;
    while (s.phase !== "over") {
      const view = viewFor(s, 0);
      for (const id of view.players[0].hand)
        coachSays(view, `card:${id}`, since);
      for (let n = 0; ; n++) {
        const tip = coachSays(view, null, since);
        if (!tip) break;
        assert.ok(n < 25, `${tip.id} does not go away`);
        assert.doesNotMatch(tip.text, /undefined|NaN|\bnull\b|Infinity/);
        heard.add(tip.id.replace(/-\d+$/, ""));
        gotIt(tip.id);
      }
      const p = actorOf(s);
      const move = pickMove(s, rng, "easy");
      if (p === 0 && move === "end") since = s.log.length;
      s = transition(s, p, move);
    }
  }
  assert.ok(heard.size > 15, [...heard].join());
  setCoaching(false);
  assert.equal(coachSays(viewFor(createGame(["Ana", "Ben"]), 0)), null);
});
