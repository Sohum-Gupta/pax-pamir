// Remembers a game on this device from its deal, so that it can be watched
// again. A tape is plain JSON: the first position and every choice since. The
// engine gives the same game for the same choices, so no positions are kept.
import { transition } from "../game/engine.js";
import { viewFor } from "../game/view.js";

export const startTape = (game) => ({ game, moves: [], undone: [] });
export const record = ({ game, moves }, p, id) => ({
  game,
  moves: [...moves, [p, id]],
  undone: [],
});
export const rewind = ({ game, moves, undone }) => ({
  game,
  moves: moves.slice(0, -1),
  undone: [...undone, moves.at(-1)],
});
export const forward = ({ game, moves, undone }) => ({
  game,
  moves: [...moves, undone.at(-1)],
  undone: undone.slice(0, -1),
});

/** What anybody at the table could see after every move, as a server has it. */
export function framesOf(tape) {
  let { game } = tape;
  const frame = () => {
    const { log, ...view } = viewFor(game, null);
    return { log: log.length, view };
  };
  const frames = [frame()];
  for (const [p, id] of tape.moves) {
    const seen = game.log.length;
    game = transition(game, p, id);
    // Picking an action is a step that nobody else can see.
    if (game.log.length > seen) frames.push(frame());
  }
  return frames;
}
