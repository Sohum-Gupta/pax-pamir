import test from "node:test";
import assert from "node:assert/strict";
import { REGIONS } from "../game/data.js";
import { randomChoice, seeded } from "../game/autoplay.js";
import { actorOf, createGame, transition } from "../game/engine.js";
import { rulerOf } from "../game/state.js";
import { viewFor } from "../game/view.js";
import { standing } from "../web/panels.js";

test("the map says rightly how many tribes would take a region", () => {
  const random = seeded(3);
  let checked = 0;
  for (let seed = 1; seed <= 6; seed++) {
    let game = createGame(["Ann", "Bo", "Cy"], {}, seed);
    for (let i = 0, p; (p = actorOf(game)) !== null; i++) {
      if (i % 25 === 0 && game.players.every((x) => x.loyalty))
        for (const region of REGIONS) {
          const { need } = standing(viewFor(game, 0), region);
          const after = (tribes) => {
            const pieces = { ...game.pieces };
            Object.keys(pieces)
              .filter((id) => id.startsWith("p0-") && pieces[id] !== region)
              .slice(0, tribes)
              .forEach((id) => (pieces[id] = region));
            return rulerOf({ ...game, pieces, tally: null }, region);
          };
          assert.equal(after(0) === 0, need === 0);
          assert.equal(after(need), 0, `${need} tribes in ${region}`);
          if (need) assert.notEqual(after(need - 1), 0);
          checked++;
        }
      const c = randomChoice(game, random);
      game = transition(game, p, c.id ?? c);
    }
  }
  assert.ok(checked > 200);
});
