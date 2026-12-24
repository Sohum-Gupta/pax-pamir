// Lets one computer player meet others at the same table, seat by seat, and
// reports how often it won. Usage:
//   npm run duel -- [level] [level of the others] [games] [players] [first seed]
import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";
import {
  Worker,
  isMainThread,
  parentPort,
  workerData,
} from "node:worker_threads";
import { seeded } from "../game/autoplay.js";
import { actorOf, createGame, transition } from "../game/engine.js";
import { LEVELS, pickMove } from "../game/policy.js";

function duel(i, { level, others, players, first }) {
  const me = i % players;
  // The same deal is played once from every seat.
  const seed = first + Math.floor(i / players);
  const rng = seeded(seed * 7919 + i);
  const times = [];
  const names = ["A", "B", "C", "D", "E"].slice(0, players);
  let s = createGame(names, {}, seed);
  while (s.phase !== "over") {
    const p = actorOf(s);
    const start = performance.now();
    const id = pickMove(s, rng, p === me ? level : others);
    if (p === me) times.push(performance.now() - start);
    s = transition(s, p, id);
  }
  const { winners } = s.result;
  return {
    won: winners.includes(me) ? 1 / winners.length : 0,
    turns: s.log.filter((e) => e.start).length / players,
    times,
  };
}

if (isMainThread) {
  const [level = "hard", others = "medium", ...rest] = process.argv.slice(2);
  const [games = 60, players = 3, first = 1] = rest.map(Number);
  if (![level, others].every((x) => LEVELS.includes(x)))
    throw new Error(`The levels are ${LEVELS.join(", ")}.`);
  let next = 0;
  const results = [];
  const setup = { level, others, players, first };
  await Promise.all(
    Array.from({ length: availableParallelism() }, () => {
      const worker = new Worker(fileURLToPath(import.meta.url), {
        workerData: setup,
      });
      return new Promise((resolve, reject) => {
        const give = () => {
          if (next < games) return worker.postMessage(next++);
          worker.terminate().then(resolve);
        };
        worker.on("message", (result) => {
          results.push(result);
          give();
        });
        worker.once("error", reject);
        give();
      });
    }),
  );
  const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
  const times = results.flatMap((r) => r.times).sort((a, b) => a - b);
  console.log(
    `${players} players: ${level} won ${(100 * mean(results.map((r) => r.won))).toFixed(0)}% of ${games} games against ${others} (even: ${(100 / players).toFixed(0)}%), ${mean(results.map((r) => r.turns)).toFixed(1)} turns each.`,
  );
  console.log(
    `Milliseconds a decision: ${mean(times).toFixed(0)} on average, ${times[Math.floor(times.length * 0.99)].toFixed(0)} at the 99th percentile, ${times.at(-1).toFixed(0)} at most.`,
  );
} else
  parentPort.on("message", (i) => parentPort.postMessage(duel(i, workerData)));
