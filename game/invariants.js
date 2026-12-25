// Conservation checks, run after every transition. A failure here is always an
// engine bug, never a player's mistake.
import {
  BLOCKS_PER_COALITION,
  BORDERS,
  CARDS,
  COALITIONS,
  CYLINDERS_PER_PLAYER,
  GIFTS,
  REGIONS,
} from "./data.js";
import { countAt, cylinders, isWakhan, ownerOf, sum } from "./state.js";

export function assertInvariants(s) {
  const fail = (text) => {
    throw new Error(`Invariant broken: ${text}`);
  };
  const { players } = s;

  // Every card is in exactly one place.
  const cards = [
    ...s.deck,
    ...s.discard,
    ...s.unused,
    ...s.market.flat().flatMap((x) => (x.card ? [x.card] : [])),
    ...s.lasting.map((e) => e.card),
    ...players.flatMap((pl) => [...pl.hand, ...pl.court, ...pl.prizes]),
  ];
  if (cards.length !== 116 || new Set(cards).size !== 116)
    fail(`${cards.length} cards, ${new Set(cards).size} different`);

  // Every piece exists, and is somewhere it is allowed to be.
  const court = players.flatMap((pl) => pl.court);
  const spots = new Set([
    "supply",
    ...REGIONS,
    ...court.map((id) => `card:${id}`),
    ...GIFTS.map((g) => `gift:${g}`),
  ]);
  const lands = new Set(["supply", ...REGIONS, ...BORDERS]);
  const counts = {};
  for (const [id, place] of Object.entries(s.pieces)) {
    const owner = ownerOf(id);
    counts[owner] = (counts[owner] ?? 0) + 1;
    if (!(COALITIONS.includes(owner) ? lands : spots).has(place))
      fail(`${id} is on ${place}`);
  }
  for (const c of COALITIONS)
    if (counts[c] !== BLOCKS_PER_COALITION) fail(`${counts[c]} ${c} blocks`);
  players.forEach((pl, p) => {
    if (counts[cylinders(p)] !== CYLINDERS_PER_PLAYER)
      fail(`${counts[cylinders(p)]} cylinders for seat ${p}`);
    for (const g of GIFTS)
      if (countAt(s, cylinders(p), `gift:${g}`) > 1)
        fail(`two cylinders on gift ${g}`);
  });

  // Rupees held, on the market and removed are the rupees the bank issued.
  const held = players.map((pl) => pl.rupees);
  const market = s.market.flat().map((x) => x.rupees);
  if (
    [...held, ...market, s.removed].some((n) => !Number.isInteger(n) || n < 0)
  )
    fail("a negative or fractional rupee count");
  if (sum(held) + sum(market) + s.removed !== s.bank)
    fail("rupees do not match the bank");

  // Patriots match their owner's loyalty, unless about to be discarded.
  const leaving = s.pending
    .filter((t) => t.type === "discardCourt")
    .map((t) => t.card);
  for (const [p, pl] of players.entries())
    for (const id of pl.court)
      if (
        !isWakhan(s, p) &&
        CARDS[id].patriot &&
        CARDS[id].patriot !== pl.loyalty &&
        !leaving.includes(id)
      )
        fail(`disloyal patriot ${id}`);
  for (const id of s.leveraged)
    if (!court.includes(id)) fail(`leverage without card ${id}`);

  if (s.wakhan) {
    const { deck, seen, seat } = s.wakhan;
    if (!deck.length || new Set([...deck, ...seen]).size !== 24)
      fail("Wakhan's cards do not add up");
    if (players[seat].hand.length) fail("Wakhan holds cards");
  }

  if (s.turn.actions < 0) fail("negative actions");
  if (s.phase !== "over" && !s.pending.length) fail("nobody can act");
}
