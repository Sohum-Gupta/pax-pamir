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
/** Tables paced in hours or days rather than minutes. */
const slow = ({ turn, bank }) => turn > 3600 || bank > 36_000;
/** What "Start the clock" uses at a table that never had one. */
const USUAL = validateTimer({ turn: 300 });

export const newClock = (config, seats) => ({
  config,
  last: timed(config) ? config : USUAL, // what a restart goes back to
  owner: null, // whose turn it is
  actor: null, // who is deciding, and so whose time runs
  since: 0,
  spent: Array(seats).fill(0), // this turn
  total: Array(seats).fill(0), // the whole game, with or without a clock
  extra: Array(seats).fill(0), // added by the host, this turn
  bank: Array(seats).fill(config.bank * 1000),
  used: Array(seats).fill(0), // taken out of the bank
  gained: Array(seats).fill(0), // put into the bank along the way
  grace: 0,
  paused: false,
  told: null, // the seat already announced as out of time this turn
  empty: Array(seats).fill(false), // whose empty bank was announced
});
/** Clocks saved before a field existed get it with its starting value. */
export const upgraded = (c) => ({
  ...newClock(c.config, c.spent.length),
  ...c,
});

/** Choosing a loyalty before the first turn never costs bank time. */
const bankCounts = (c) => c.config.bank > 0 && c.owner !== null;
/** The limit on this turn. With only banks, the opening choice still has one. */
const turnLimit = ({ config, owner }) =>
  config.turn ||
  (config.bank && owner === null ? (slow(config) ? DAY : 120) : 0);

function limits(c, now) {
  const dt = c.paused ? 0 : Math.max(0, now - c.since);
  const turn = turnLimit(c);
  return {
    turn: turn
      ? turn * 1000 + c.extra[c.actor] - c.spent[c.actor] - dt
      : Infinity,
    bank: bankCounts(c) ? c.bank[c.actor] + c.grace - dt : Infinity,
  };
}
/** Time left for the player deciding, or null when nothing limits them. */
export function remaining(c, now = Date.now()) {
  if (c.actor === null || !timed(c.config)) return null;
  const { turn, bank } = limits(c, now);
  return Math.min(turn, bank);
}
/** Which limit runs out first: "turn" or "bank". */
export function binding(c, now = Date.now()) {
  if (remaining(c, now) === null) return null;
  const { turn, bank } = limits(c, now);
  return bank < turn ? "bank" : "turn";
}
export const expired = (c, now = Date.now()) => {
  const left = remaining(c, now);
  return left !== null && left <= 0;
};

/** Books the time used since the last change. */
export function settle(c, now = Date.now()) {
  if (c.actor !== null && !c.paused) {
    let dt = Math.max(0, now - c.since);
    // Clocks stop at zero, unless the table plays on in overtime.
    if (timed(c.config) && c.config.expiry !== "overtime")
      dt = Math.min(dt, Math.max(0, remaining(c, c.since)));
    c.spent[c.actor] += dt;
    c.total[c.actor] += dt;
    if (bankCounts(c)) {
      const drain = Math.max(0, dt - c.grace);
      c.bank[c.actor] -= drain;
      c.used[c.actor] += drain;
    }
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
    if (owner !== null && c.config.bank) fill(c, owner, c.config.increment);
  }
  if (fresh || actor !== c.actor) c.grace = actor === owner ? 0 : GRACE;
  c.actor = actor;
  c.since = now;
}
function fill(c, p, seconds) {
  c.bank[p] += seconds * 1000;
  c.gained[p] += seconds * 1000;
}
/** Gives the player deciding more time, on every limit they have. */
export function addTime(c, seconds, now = Date.now()) {
  settle(c, now);
  c.extra[c.actor] += seconds * 1000;
  if (c.config.bank) fill(c, c.actor, seconds);
  c.told = null;
  c.empty[c.actor] = false;
}
/**
 * Changes the limits in the middle of a game. This turn starts afresh, but time
 * used from a bank stays used, unless `refill` starts every bank again.
 */
export function reconfigure(old, config, { refill = false } = {}, now) {
  const c = structuredClone(old);
  settle(c, now);
  const keep = !refill && old.config.bank > 0 && config.bank > 0;
  const more = (config.bank - old.config.bank) * 1000;
  return {
    ...newClock(config, c.spent.length),
    last: timed(config) ? config : c.last,
    owner: c.owner,
    actor: c.actor,
    since: c.since,
    grace: c.grace,
    paused: c.paused,
    total: c.total,
    ...(keep && {
      bank: c.bank.map((ms) => ms + more),
      used: c.used,
      gained: c.gained,
    }),
  };
}
/** Marks the player as told that their time is up, or null if they know. */
export function announce(c, now = Date.now()) {
  if (!expired(c, now)) return null;
  const which = binding(c, now);
  if (which === "bank" ? c.empty[c.actor] : c.told === c.actor) return null;
  if (which === "bank") c.empty[c.actor] = true;
  c.told = c.actor;
  return which;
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

/** The clock as of now, so that a client only has to count on from here. */
export function clockView(clock, now = Date.now()) {
  const c = structuredClone(clock);
  settle(c, now);
  const { config, last, actor, paused, spent, total, used, gained, grace } = c;
  return {
    config,
    last,
    actor,
    paused,
    remaining: remaining(c, now),
    binding: binding(c, now),
    opening: c.owner === null,
    grace: bankCounts(c) ? grace : 0,
    spent,
    total,
    used,
    gained,
    bank: config.bank ? c.bank : null,
  };
}
