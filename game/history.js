// Undo and redo around the engine. A session is plain JSON:
//   { game, revision, undo: [state...], redo: [state...], reason }
//
// A player can take back their own choices until something happens that cannot
// be taken back: cards are drawn, a bribe is settled, hands are exchanged, or
// another player gets to decide. `revision` only ever goes up, so a client can
// tell which update is newer even after an undo.
import { RuleError, SAVE_VERSION, actorOf, transition } from "./engine.js";

export const startSession = (game) => ({
  game,
  revision: 0,
  undo: [],
  redo: [],
  reason: "The game has just begun.",
});

export function play(session, p, choiceId) {
  const before = session.game;
  const game = transition(before, p, choiceId);
  const revision = session.revision + 1;
  const reason =
    game.commit ??
    (game.phase === "over"
      ? "The game is over."
      : actorOf(game) !== p || game.turn.p !== before.turn.p
        ? "The decision passed to another player."
        : null);
  return reason
    ? { game, revision, undo: [], redo: [], reason }
    : {
        game,
        revision,
        undo: [...session.undo, before],
        redo: [],
        reason: session.reason,
      };
}

function travel(session, p, from, to) {
  if (actorOf(session.game) !== p)
    throw new RuleError("It is not your decision.");
  if (!session[from].length)
    throw new RuleError(
      from === "undo" ? session.reason : "There is nothing to redo.",
    );
  return {
    ...session,
    game: session[from].at(-1),
    revision: session.revision + 1,
    [from]: session[from].slice(0, -1),
    [to]: [...session[to], session.game],
  };
}
export const undo = (session, p) => travel(session, p, "undo", "redo");
export const redo = (session, p) => travel(session, p, "redo", "undo");

export const canTravel = (session, p) => {
  const mine = actorOf(session.game) === p && p !== null;
  return {
    undo: mine && session.undo.length > 0,
    redo: mine && session.redo.length > 0,
    reason: session.undo.length ? null : session.reason,
  };
};

export const save = (session) => JSON.stringify(session);
export function load(text) {
  const session = JSON.parse(text);
  if (session?.game?.version !== SAVE_VERSION)
    throw new RuleError("This game was saved by a different version.");
  return session;
}
