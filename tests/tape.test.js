import test from "node:test";
import assert from "node:assert/strict";
import { actorOf, createGame } from "../game/engine.js";
import { canTravel, play, redo, startSession, undo } from "../game/history.js";
import { pickMove } from "../game/policy.js";
import { viewFor } from "../game/view.js";
import { forward, framesOf, record, rewind, startTape } from "../web/tape.js";
import { seeded } from "../game/autoplay.js";

test("a tape plays a whole game again, with moves taken back on the way", () => {
  const random = seeded(7);
  let session = startSession(createGame(["Ann", "Bo", "Cy"], {}, 7));
  let tape = startTape(session.game);
  for (let i = 0, p; (p = actorOf(session.game)) !== null; i++) {
    if (i % 5 === 4 && canTravel(session, p).undo) {
      session = undo(session, p);
      tape = rewind(tape);
      if (i % 2) {
        session = redo(session, p);
        tape = forward(tape);
      }
    }
    const id = pickMove(session.game, random);
    session = play(session, p, id);
    tape = record(tape, p, id);
  }
  const frames = framesOf(JSON.parse(JSON.stringify(tape)));
  const { log, ...end } = viewFor(session.game, null);
  assert.deepEqual(frames.at(-1), { log: log.length, view: end });
  assert.ok(frames.length > 50);
  assert.ok(frames.every((f, i) => !i || f.log > frames[i - 1].log));
});
