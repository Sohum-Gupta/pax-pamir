// Plays many random games and reports how often each kind of choice came up.
// Usage: npm run simulate -- [games per player count] [first seed]
import { createGame } from "../game/engine.js";
import { playOut, seeded } from "../game/autoplay.js";

const games = Number(process.argv[2] ?? 100);
const first = Number(process.argv[3] ?? 1);
const ops = {};
const ends = {};
let moves = 0;
for (let players = 2; players <= 5; players++)
  for (let seed = first; seed < first + games; seed++) {
    let last;
    try {
      const names = ["Ana", "Ben", "Cy", "Dee", "Eli"].slice(0, players);
      const end = playOut(
        createGame(names, {}, seed),
        seeded(seed),
        (s, id) => {
          const type = s.pending[0].type;
          const [op, , action] = id.split(":");
          const key = `${type}/${op}${op === "act" ? `:${action}` : ""}`;
          ops[key] = (ops[key] ?? 0) + 1;
          last = id;
          moves++;
        },
      );
      ends[end.result.reason] = (ends[end.result.reason] ?? 0) + 1;
    } catch (error) {
      console.error(`FAILED: ${players} players, seed ${seed}, after ${last}`);
      throw error;
    }
  }
console.log(`${games * 4} games, ${moves} moves`, ends);
for (const [op, n] of Object.entries(ops).sort())
  console.log(String(n).padStart(8), op);
