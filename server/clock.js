// Turn clocks. A table may limit each turn, give each player a time bank for
// the whole game, or both, and may add an increment to the bank every turn.
// The design follows Arcs Online (MIT). Settings are in seconds, 0 for off;
// running times are in milliseconds.
import { RuleError, actorOf } from "../game/engine.js";

export const EXPIRY = ["computer", "pause", "overtime"];
const DAY = 86400;
/** Free time to answer when it is somebody else's turn, such as a bribe. */
const GRACE = 10_000;

export function validateTimer({
  turn = 0,
  bank = 0,
  increment = 0,
  expiry = "computer",
} = {}) {
  const within = (n, low, high) =>
    Number.isInteger(n) && (n === 0 || (n >= low && n <= high));
  if (!within(turn, 30, 7 * DAY))
    throw new RuleError("A turn limit can be 30 seconds to 7 days.");
  if (!within(bank, 60, 14 * DAY))
    throw new RuleError("A time bank can be 1 minute to 14 days.");
  if (!within(increment, 1, DAY))
    throw new RuleError("The time added each turn can be up to a day.");
  if (increment && !bank)
    throw new RuleError("Time added each turn needs a time bank to go into.");
  if (!EXPIRY.includes(expiry))
    throw new RuleError("Choose what happens when time runs out.");
  return { turn, bank, increment, expiry };
}
export const timed = (config) => config.turn > 0 || config.bank > 0;

export const newClock = (config, seats) => ({
  config,
  owner: null, // whose turn it is
  actor: null, // who is deciding, and so whose time runs
  since: 0,
  spent: Array(seats).fill(0), // this turn
  extra: Array(seats).fill(0), // added by the host, this turn
  bank: Array(seats).fill(config.bank * 1000),
  grace: 0,
  paused: false,
  told: null, // the seat already announced as out of time this turn
});

/** Time left for the player deciding, or null when nothing limits them. */
export function remaining(c, now = Date.now()) {
  if (c.actor === null || !timed(c.config)) return null;
  const dt = c.paused ? 0 : Math.max(0, now - c.since);
  const { turn, bank } = c.config;
  return Math.min(
    turn ? turn * 1000 + c.extra[c.actor] - c.spent[c.actor] - dt : Infinity,
    bank ? c.bank[c.actor] + c.grace - dt : Infinity,
  );
}
export const expired = (c, now = Date.now()) => {
  const left = remaining(c, now);
  return left !== null && left <= 0;
};

/** Books the time used since the last change. */
export function settle(c, now = Date.now()) {
  if (c.actor !== null && !c.paused && timed(c.config)) {
    let dt = Math.max(0, now - c.since);
    // Clocks stop at zero, unless the table plays on in overtime.
    if (c.config.expiry !== "overtime")
      dt = Math.min(dt, Math.max(0, remaining({ ...c, since: now }, now)));
    c.spent[c.actor] += dt;
    if (c.config.bank) c.bank[c.actor] -= Math.max(0, dt - c.grace);
    c.grace = Math.max(0, c.grace - dt);
  }
  c.since = now;
}
/** Points the clock at whoever has to decide now. Call `settle` first. */
export function follow(c, game, now = Date.now()) {
  const actor = actorOf(game);
  const owner = game.turn.p;
  const fresh = owner !== c.owner;
  if (fresh) {
    c.owner = owner;
    c.spent.fill(0);
    c.extra.fill(0);
    c.told = null;
    if (owner !== null && c.config.bank)
      c.bank[owner] += c.config.increment * 1000;
  }
  if (fresh || actor !== c.actor) c.grace = actor === owner ? 0 : GRACE;
  c.actor = actor;
  c.since = now;
}

const UNITS = [
  [DAY, "day"],
  [3600, "hour"],
  [60, "minute"],
  [1, "second"],
];
export function span(seconds) {
  const [size, unit] = UNITS.find(([n]) => seconds >= n && seconds % n === 0);
  const n = seconds / size;
  return `${n} ${unit}${n === 1 ? "" : "s"}`;
}
export const summary = ({ turn, bank, increment }) =>
  [
    turn && `${span(turn)} per turn`,
    bank && `${span(bank)} each for the game`,
    increment && `${span(increment)} more every turn`,
  ]
    .filter(Boolean)
    .join(", ") || "no time limit";

export const clockView = (c, now = Date.now()) => ({
  config: c.config,
  actor: c.actor,
  paused: c.paused,
  remaining: remaining(c, now),
  // Banks as of now, so that a client only has to count one number down.
  bank: c.config.bank
    ? c.bank.map((ms, p) =>
        p === c.actor && !c.paused
          ? ms - Math.max(0, now - c.since - c.grace)
          : ms,
      )
    : null,
});
