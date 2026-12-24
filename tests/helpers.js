// Builds exact table positions for tests. Cards, pieces and rupees are always
// moved, never copied, so the engine's conservation checks stay meaningful.
import assert from "node:assert/strict";
import { CARDS, COALITIONS } from "../game/data.js";
import { actorOf, createGame, decision, transition } from "../game/engine.js";
import { assertInvariants } from "../game/invariants.js";
import { countAt, cylinders } from "../game/state.js";

const NAMES = ["Ana", "Ben", "Cy", "Dee", "Eli"];

/** Takes a card out of wherever it is. A market space gets an unused card. */
export function pull(s, id) {
  for (const slot of s.market.flat())
    if (slot.card === id) {
      slot.card = plain(s, id);
      return;
    }
  const lasting = s.lasting.findIndex((e) => e.card === id);
  if (lasting >= 0) return void s.lasting.splice(lasting, 1);
  for (const list of [
    s.deck,
    s.discard,
    s.unused,
    ...s.players.flatMap((pl) => [pl.hand, pl.court, pl.prizes]),
  ]) {
    const i = list.indexOf(id);
    if (i >= 0) return void list.splice(i, 1);
  }
  throw new Error(`Card ${id} is nowhere.`);
}
/** An ordinary court card nobody is using, removed from the unused pile or deck. */
function plain(s, not) {
  for (const list of [s.unused, s.deck]) {
    const i = list.findIndex(
      (id) => id !== not && id <= 100 && !CARDS[id].ability,
    );
    if (i >= 0) return list.splice(i, 1)[0];
  }
  throw new Error("No plain card left.");
}

/**
 * A game at the start of seat 0's actions. `seats` describes each player:
 * { loyalty, rupees, vp, court, hand, prizes }. The market starts with ordinary
 * court cards, no rupees and no events.
 */
export function table(
  seats,
  { favored = "political", options = {}, turn = 0 } = {},
) {
  const s = createGame(NAMES.slice(0, seats.length), options, 7);
  for (const slot of s.market.flat())
    if (CARDS[slot.card].event || CARDS[slot.card].ability) {
      const old = slot.card;
      slot.card = plain(s, old);
      s.unused.push(old);
    }
  s.phase = "turn";
  s.favored = favored;
  s.turn.p = turn;
  s.pending = [{ type: "main", p: turn }];
  seats.forEach((seat, p) => {
    const pl = s.players[p];
    pl.loyalty = seat.loyalty ?? COALITIONS[p % 3];
    pl.vp = seat.vp ?? 0;
    rupees(s, p, seat.rupees ?? 4);
    for (const zone of ["court", "hand", "prizes"])
      for (const id of seat[zone] ?? []) {
        pull(s, id);
        pl[zone].push(id);
      }
  });
  assertInvariants(s);
  return s;
}
export function rupees(s, p, n) {
  s.bank += n - s.players[p].rupees;
  s.players[p].rupees = n;
}
/** Puts `n` pieces from the supply on a place. Owner: a seat or a coalition. */
export function put(s, owner, place, n = 1) {
  const key = typeof owner === "number" ? cylinders(owner) : owner;
  const at = typeof place === "number" ? `card:${place}` : place;
  const free = Object.keys(s.pieces).filter(
    (id) => id.startsWith(`${key}-`) && s.pieces[id] === "supply",
  );
  assert.ok(free.length >= n, `only ${free.length} ${key} pieces left`);
  for (const id of free.slice(0, n)) s.pieces[id] = at;
  return s;
}
export const at = (s, owner, place) =>
  countAt(
    s,
    typeof owner === "number" ? cylinders(owner) : owner,
    typeof place === "number" ? `card:${place}` : place,
  );

/** Sets one market space, returning its old card to the unused pile. */
export function market(s, row, col, id, money = 0) {
  const slot = s.market[row][col];
  if (id !== undefined && slot.card !== id) {
    if (id !== null) pull(s, id);
    if (slot.card) s.unused.push(slot.card);
    slot.card = id;
  }
  s.bank += money - slot.rupees;
  slot.rupees = money;
  return s;
}
/** Stacks the deck: `ids` are drawn first, and everything else is set aside. */
export function deck(s, ids) {
  for (const id of ids) pull(s, id);
  s.unused.push(...s.deck);
  s.deck = [...ids];
  return s;
}
/** Marks a court card's leverage as taken. */
export function leverage(s, ...ids) {
  s.leveraged.push(...ids);
  return s;
}
export function lasting(s, card, key, p = null, target) {
  pull(s, card);
  s.lasting.push({ key, card, p, ...(target === undefined ? {} : { target }) });
  return s;
}

export const ids = (s) => decision(s, actorOf(s)).choices.map((c) => c.id);
export const offers = (s, prefix) =>
  ids(s).filter((id) => id.startsWith(prefix));
/** Applies choices in order, each by whoever has to act. */
export const act = (s, ...choices) =>
  choices.reduce((now, id) => transition(now, actorOf(now), id), s);
export const task = (s) => s.pending[0]?.type;
/** Takes the first choice until seat `p` is back at the main decision. */
export function settle(s, p = s.turn.p) {
  while (task(s) !== "main" && s.phase !== "over") s = act(s, ids(s)[0]);
  assert.equal(actorOf(s), p);
  return s;
}
/** What happened, as the log tells it. */
export const story = (before, after) => after.log.slice(before.log.length);
export { assert };
