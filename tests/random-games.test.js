// Random full games. The engine checks conservation of cards, pieces and
// rupees after every move; this adds privacy, undo and choice checks.
import { test } from "node:test";
import { CARDS } from "../game/data.js";
import { actorOf, createGame, decision, transition } from "../game/engine.js";
import { play, startSession, undo } from "../game/history.js";
import { playOut, seeded } from "../game/autoplay.js";
import { viewFor } from "../game/view.js";
import { assert } from "./helpers.js";

const GAMES = Number(process.env.GAMES ?? 6);
const NAMES = ["Ana", "Ben", "Cy", "Dee", "Eli"];

for (let players = 2; players <= 5; players++)
  for (const spyTrack of ["rulebook", "online"])
    test(`${players} players, ${spyTrack} spy track`, () => {
      for (let seed = 1; seed <= GAMES; seed++) {
        let moves = 0;
        const start = createGame(
          NAMES.slice(0, players),
          { spyTrack },
          seed * 97 + players,
        );
        const end = playOut(start, seeded(seed), (s, id, after) => {
          moves++;
          const ids = decision(s, actorOf(s)).choices.map((c) => c.id);
          assert.equal(new Set(ids).size, ids.length, "choice ids are unique");
          if (moves % 25) return;
          for (const choice of ids) transition(s, actorOf(s), choice);
          const session = play(startSession(s), actorOf(s), id);
          if (session.undo.length)
            assert.deepEqual(undo(session, actorOf(s)).game, s);
          assert.deepEqual(
            JSON.parse(JSON.stringify(after)),
            after,
            "the state is plain JSON",
          );
          for (const seat of [null, ...s.players.keys()]) {
            const view = viewFor(s, seat);
            view.players.forEach((pl, q) =>
              assert.equal(pl.hand !== null, q === seat),
            );
            const log = JSON.stringify(view.log);
            for (const card of [...s.deck, ...s.unused].filter(
              (c) => !CARDS[c].check,
            ))
              assert.ok(
                !log.includes(CARDS[card].name),
                `the log names ${CARDS[card].name}`,
              );
          }
        });
        assert.ok(end.result.winners.length);
        assert.ok(end.log.filter((e) => e.check).length <= 4);
      }
    });
