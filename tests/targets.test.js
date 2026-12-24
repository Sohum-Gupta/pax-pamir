// Every choice the engine offers must be reachable by clicking on the table.
import assert from "node:assert/strict";
import { test } from "node:test";
import { playOut, seeded } from "../game/autoplay.js";
import { actorOf, createGame, decision } from "../game/engine.js";
import { layout, press } from "../web/targets.js";

/** The ids reached by clicking buttons and things, picking up one at a time. */
function reachable(d) {
  const ids = new Set();
  const look = (focus) => {
    const { targets, buttons } = layout(d, focus);
    for (const c of buttons) ids.add(c.id);
    for (const key of targets.keys()) {
      const act = press(d, key, focus);
      if (act.choose) ids.add(act.choose);
      else if (!focus) look(key);
    }
  };
  look(null);
  return ids;
}

test("every choice in random games can be clicked", () => {
  const names = ["A", "B", "C", "D", "E"];
  for (const players of [2, 3, 5])
    for (let seed = 1; seed <= 4; seed++) {
      const game = createGame(names.slice(0, players), {}, seed);
      playOut(game, seeded(seed), (s) => {
        const d = decision(s, actorOf(s));
        const ids = reachable(d);
        for (const c of d.choices)
          assert.ok(ids.has(c.id), `${d.type}: ${c.id}`);
      });
    }
});
