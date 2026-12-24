// Learns the weights in game/value.js. Computer players play each other, a bit
// hastily and with some noise so that they see all sorts of positions. The weights are then
// fitted so that the chances they give agree best with who went on to win, and
// the next round plays with the new weights.
// Weights that fit better do not always play better, so let `npm run duel`
// decide whether to keep them.
// Usage: npm run train -- [rounds] [games per round]
import { readFileSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";
import {
  Worker,
  isMainThread,
  parentPort,
  workerData,
} from "node:worker_threads";
import { randomChoice, seeded } from "../game/autoplay.js";
import { actorOf, createGame, preview } from "../game/engine.js";
import { atMain, greedy, settings, takeTurn } from "../game/planner.js";
import { WEIGHTS, facts, judge } from "../game/value.js";

const FACTS = Object.keys(WEIGHTS);
const TABLES = [2, 3, 3, 4, 3, 2, 4, 5]; // player counts, most often three
const LONGEST = 500; // steps; a game that takes longer is going in circles

/** One game, as `{ seats, winners }` for the position at the start of each turn. */
function practice(seed) {
  const rng = seeded(seed);
  const names = ["A", "B", "C", "D", "E"].slice(
    0,
    TABLES[Math.imul(seed, 2654435761) >>> 29],
  );
  const slips = rng() * 0.12;
  const noise = names.map(() => rng() * 2);
  const o = settings({
    worlds: 1,
    plans: 4,
    width: 3,
    judge: (s, p) => judge(s, p) + noise[p] * (rng() - 0.5),
  });
  const seen = [];
  let s = createGame(names, {}, seed);
  for (let i = 0; s.phase !== "over"; i++) {
    if (i > LONGEST) return null;
    const fresh = s.turn.actions === 2 && !s.turn.used.length;
    if (atMain(s) && fresh)
      seen.push(facts(s).map((f) => FACTS.map((fact) => f[fact])));
    s =
      s.phase === "setup" || rng() < slips
        ? preview(s, actorOf(s), randomChoice(s, rng))
        : atMain(s)
          ? takeTurn(s, rng, o)
          : greedy(s, o);
    // Copying the whole log would slow things down; this is all they look up.
    s.log = s.log.filter((e) => e.start || e.swap || e.price !== undefined);
  }
  return { seen, winners: s.result.winners };
}

/** Plays seeds `from` up to `to` on all processors. */
async function playAll(from, to) {
  const size = availableParallelism();
  const parts = await Promise.all(
    Array.from({ length: size }, (_, part) => {
      const worker = new Worker(fileURLToPath(import.meta.url), {
        workerData: { from: from + part, to, size, weights: { ...WEIGHTS } },
      });
      return new Promise((resolve, reject) => {
        worker.once("message", resolve);
        worker.once("error", reject);
      });
    }),
  );
  return parts.flat();
}

/** Softmax regression with Adam. Facts are scaled to a spread of one first. */
function fit(games, passes = 300, decay = 3e-4) {
  const n = FACTS.length;
  const rows = games.flatMap(({ seen, winners }) =>
    seen.map((seats) => ({ seats, winners })),
  );
  const all = rows.flatMap((row) => row.seats);
  const spread = FACTS.map((_, i) => {
    const mean = all.reduce((t, x) => t + x[i], 0) / all.length;
    const square = all.reduce((t, x) => t + (x[i] - mean) ** 2, 0);
    return Math.sqrt(square / all.length) + 1e-6;
  });
  const data = rows.map(({ seats, winners }) => ({
    winners,
    seats: seats.map((x) => Float64Array.from(x, (v, i) => v / spread[i])),
  }));
  const w = Float64Array.from(FACTS, (fact, i) => WEIGHTS[fact] * spread[i]);
  const speed = new Float64Array(n);
  const power = new Float64Array(n);
  let loss;
  for (let pass = 1; pass <= passes; pass++) {
    const slope = w.map((x) => decay * x);
    loss = 0;
    for (const { seats, winners } of data) {
      const scores = seats.map((x) => x.reduce((t, v, i) => t + v * w[i], 0));
      const top = Math.max(...scores);
      const parts = scores.map((x) => Math.exp(x - top));
      const total = parts.reduce((a, b) => a + b);
      seats.forEach((x, p) => {
        const chance = parts[p] / total;
        const result = winners.includes(p) ? 1 / winners.length : 0;
        if (result) loss -= (result * Math.log(chance)) / data.length;
        const gap = (chance - result) / data.length;
        for (let i = 0; i < n; i++) slope[i] += gap * x[i];
      });
    }
    for (let i = 0; i < n; i++) {
      speed[i] = 0.9 * speed[i] + 0.1 * slope[i];
      power[i] = 0.99 * power[i] + 0.01 * slope[i] ** 2;
      const rate = 0.05 / (Math.sqrt(power[i] / (1 - 0.99 ** pass)) + 1e-8);
      w[i] -= (rate * speed[i]) / (1 - 0.9 ** pass);
    }
  }
  console.log(`${rows.length} positions, loss ${loss.toFixed(4)}`);
  FACTS.forEach((fact, i) => {
    WEIGHTS[fact] = Number((w[i] / spread[i]).toFixed(4));
  });
}

function save() {
  const file = new URL("../game/value.js", import.meta.url);
  const list = FACTS.map((fact) => `  ${fact}: ${WEIGHTS[fact]},\n`).join("");
  const text = readFileSync(file, "utf8").replace(
    /(export const WEIGHTS = \{\n)[^}]*/,
    (_, head) => head + list,
  );
  writeFileSync(file, text);
}

if (isMainThread) {
  const rounds = Number(process.argv[2] ?? 3);
  const games = Number(process.argv[3] ?? 2000);
  let kept = [];
  for (let round = 0; round < rounds; round++) {
    const first = 1_000_000 + round * games;
    const played = await playAll(first, first + games);
    const whole = played.filter(Boolean);
    if (whole.length < played.length)
      console.log(`${played.length - whole.length} games never ended.`);
    // The round before still counts; anything older was played too weakly.
    fit([...kept, ...whole]);
    kept = whole;
    save();
  }
} else {
  const { from, to, size, weights } = workerData;
  Object.assign(WEIGHTS, weights);
  const out = [];
  for (let seed = from; seed < to; seed += size) out.push(practice(seed));
  parentPort.postMessage(out);
}
