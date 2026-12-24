// Questions about a game state. Nothing in this file changes the state.
import {
  BLOCKS_PER_COALITION,
  BORDERS,
  CARDS,
  COALITIONS,
  CYLINDERS_PER_PLAYER,
  GIFTS,
  PUBLIC_WITHDRAWAL,
  REGIONS,
  across,
  bordersOf,
} from "./data.js";
import { ABILITIES, has, hooks } from "./abilities.js";

export class RuleError extends Error {}

export const actorOf = (s) => (s.phase === "over" ? null : s.pending[0].p);
export const sum = (xs) => xs.reduce((a, b) => a + b, 0);
/** Seats clockwise, starting with `from`. */
export const seatsFrom = (s, from) =>
  s.players.map((_, i) => (from + i) % s.players.length);

// ---- Pieces. A place is "supply", a region, a border, "card:41" or "gift:2".
// Blocks are "afghan-0".."russian-11"; cylinders are "p0-0".."p4-9".
export const ownerOf = (id) => id.slice(0, id.lastIndexOf("-"));
export const cylinders = (p) => `p${p}`;
// The ids never change, so they are listed once: the computer player asks for
// them hundreds of thousands of times a turn.
const ids = (owner, n) => Array.from({ length: n }, (_, i) => `${owner}-${i}`);
const PIECES = Object.fromEntries([
  ...COALITIONS.map((c) => [c, ids(c, BLOCKS_PER_COALITION)]),
  ...[0, 1, 2, 3, 4].map((p) => [`p${p}`, ids(`p${p}`, CYLINDERS_PER_PLAYER)]),
]);
export const piecesAt = (s, owner, place) =>
  PIECES[owner].filter((id) => s.pieces[id] === place);
export function countAt(s, owner, place) {
  let n = 0;
  for (const id of PIECES[owner]) if (s.pieces[id] === place) n++;
  return n;
}
export const inPlay = (s, owner) =>
  PIECES[owner].filter((id) => s.pieces[id] !== "supply");
export const spiesOn = (s, p, card) => countAt(s, cylinders(p), `card:${card}`);
export const tribesIn = (s, p, region) => countAt(s, cylinders(p), region);
/** Pieces that may be placed: supply first, else anything not placed this turn. */
export function placeable(s, owner) {
  const all = PIECES[owner];
  const supply = all.filter((id) => s.pieces[id] === "supply");
  return supply.length
    ? supply
    : all.filter((id) => !s.turn.placed.includes(id));
}

// ---- Courts
export const courtOwner = (s, card) =>
  s.players.findIndex((pl) => pl.court.includes(card));
export const stars = (s, p, suit) =>
  sum(
    s.players[p].court
      .filter((id) => CARDS[id].suit === suit)
      .map((id) => CARDS[id].rank),
  );
export const courtLimit = (s, p) => 3 + stars(s, p, "political");
export const handLimit = (s, p) => 2 + stars(s, p, "intelligence");
export const politicalIn = (s, p, region) =>
  s.players[p].court.filter(
    (id) => CARDS[id].suit === "political" && CARDS[id].region === region,
  );

// ---- Lasting events
export const active = (s, key, p = null) =>
  s.lasting.some((e) => e.key === key && (e.p === null || e.p === p));

export function isFavored(s, p, card) {
  return (
    CARDS[card].suit === s.favored ||
    !!ABILITIES[card]?.alwaysFavored ||
    (CARDS[card].suit === "military" && active(s, "new-tactics", p))
  );
}

// ---- The map
export function rulerOf(s, region) {
  const armies = Object.fromEntries(
    COALITIONS.map((c) => [c, countAt(s, c, region)]),
  );
  const strength = s.players.map(
    (pl, p) => tribesIn(s, p, region) + (armies[pl.loyalty] ?? 0),
  );
  const ruler = strength.findIndex(
    (n, p) =>
      tribesIn(s, p, region) > 0 &&
      strength.every((m, q) => q === p || n > m) &&
      COALITIONS.every((c) => n > armies[c]),
  );
  return ruler < 0 ? null : ruler;
}
export const rules = (s, p, region) => rulerOf(s, region) === p;

export const buildPlaces = (s, p) => {
  const mine = REGIONS.filter((r) => rules(s, p, r));
  return [
    ...mine,
    ...BORDERS.filter((b) => mine.some((r) => bordersOf(r).includes(b))),
  ];
};

// ---- The market
export function marketSlots(s) {
  return s.market.flatMap((row, r) =>
    row.map((slot, col) => ({ row: r, col, ...slot })),
  );
}
export const slotOf = (s, card) =>
  marketSlots(s).find((slot) => slot.card === card);
export function priceOf(s, p, card) {
  if (
    hooks(s, p, "freeInMarket").some(
      (h) => !CARDS[card].event && h.value(CARDS[card]),
    )
  )
    return 0;
  return slotOf(s, card).col * (s.favored === "military" ? 2 : 1);
}
export const buyable = (s, p) =>
  marketSlots(s)
    .filter(
      ({ card }) =>
        card &&
        card !== PUBLIC_WITHDRAWAL &&
        !s.turn.paid.includes(card) &&
        priceOf(s, p, card) <= s.players[p].rupees,
    )
    .map(({ card }) => card);
/** Checks not yet resolved, in the market or still in the deck. */
export const checksLeft = (s) =>
  [...s.deck, ...marketSlots(s).map((x) => x.card)].filter(
    (id) => CARDS[id]?.check,
  ).length;

// ---- Bribes
/** The bribe for playing `card`, or null. */
export function playBribe(s, p, card) {
  if (active(s, "disregard-for-customs") || has(s, p, "noPlayBribes"))
    return null;
  const to = rulerOf(s, CARDS[card].region);
  if (to === null || to === p) return null;
  return { to, amount: tribesIn(s, to, CARDS[card].region) };
}
/** The bribe for using a court card held hostage, or null. */
export function hostageBribe(s, p, card) {
  if (active(s, "disregard-for-customs") || has(s, p, "noHostageBribes"))
    return null;
  const spies = s.players.map((_, q) => spiesOn(s, q, card));
  const amount = Math.max(...spies);
  const to = spies.indexOf(amount);
  if (!amount || to === p || spies.lastIndexOf(amount) !== to) return null;
  return { to, amount };
}

// ---- Tax
export function taxable(s, p, target) {
  if (p === target) return false;
  const { court, rupees } = s.players[target];
  const reach =
    has(s, p, "taxesEveryRegion") &&
    (court.length || s.options.claimTaxesEmptyCourts)
      ? true
      : court.some((id) => rules(s, p, CARDS[id].region));
  return reach && rupees > stars(s, target, "economic");
}

// ---- Gifts
export const openGifts = (s, p) =>
  GIFTS.filter((g) => !countAt(s, cylinders(p), `gift:${g}`));

// ---- Movement
/** Regions a piece loyal to `p` can enter from `region` in one move. */
export function landMoves(s, p, region) {
  const free = has(s, p, "movesWithoutRoads");
  return bordersOf(region)
    .filter((b) => free || countAt(s, s.players[p].loyalty, b))
    .map((b) => across(b, region));
}
/**
 * Every court card in table order, left to right. Seats run clockwise, so the
 * player on your left sits at the left end of your court: your leftmost card
 * touches their rightmost card. The "online" option joins courts the way Rally
 * the Troops and Board Game Arena do. Two-player games are the same either way.
 */
export function spyTrack(s) {
  const courts = s.players.map((pl) => pl.court);
  return (s.options.spyTrack === "online" ? courts : courts.reverse()).flat();
}
/** Cards a spy of `p` can reach from `card` with one move. */
export function spyMoves(s, p, card) {
  const track = spyTrack(s);
  const hop = has(s, p, "spiesHopWithinRegion");
  const steps = Math.max(
    1,
    ...hooks(s, p, "spyStepsPerMove").map((h) => h.value),
  );
  const near = (from) => {
    const i = track.indexOf(from);
    return track.filter(
      (id, j) =>
        j === (i + 1) % track.length ||
        j === (i - 1 + track.length) % track.length ||
        (hop && CARDS[id].region === CARDS[from].region),
    );
  };
  let reached = new Set([card]);
  for (let i = 0; i < steps; i++)
    reached = new Set([...reached, ...[...reached].flatMap(near)]);
  reached.delete(card);
  return track.filter((id) => reached.has(id));
}
export function moveOptions(s, p) {
  const { loyalty } = s.players[p];
  const movers = [["army", loyalty]];
  if (active(s, "nationalism", p)) movers.push(["tribe", cylinders(p)]);
  const land = movers.flatMap(([kind, owner]) =>
    REGIONS.filter((r) => countAt(s, owner, r)).flatMap((from) =>
      landMoves(s, p, from).map((to) => ({ kind, owner, from, to })),
    ),
  );
  const spies = spyTrack(s)
    .filter((id) => spiesOn(s, p, id))
    .flatMap((from) =>
      spyMoves(s, p, from).map((to) => ({
        kind: "spy",
        owner: cylinders(p),
        from: `card:${from}`,
        to: `card:${to}`,
      })),
    );
  return [...land, ...spies];
}

// ---- Betrayal
export const betrayable = (s, p) =>
  s.players.flatMap((pl, owner) =>
    pl.court.filter(
      (id) =>
        spiesOn(s, p, id) &&
        !(
          CARDS[id].suit === "political" &&
          has(s, owner, "politicalSafeFromBetrayal")
        ),
    ),
  );

// ---- Battle
/** How many pieces `p` may remove at a site, before the card's rank. */
export function battleStrength(s, p, site) {
  if (site.startsWith("card:")) return countAt(s, cylinders(p), site);
  return (
    countAt(s, s.players[p].loyalty, site) +
    (active(s, "nationalism", p) ? tribesIn(s, p, site) : 0)
  );
}
/** Enemy pieces `p` may remove at a site, grouped by owner and place. */
export function battleTargets(s, p, site) {
  const rivals = s.players.map((_, q) => q).filter((q) => q !== p);
  const loyalty = s.players[p].loyalty;
  const groups = site.startsWith("card:")
    ? rivals
        .filter((q) => !has(s, q, "spiesSafeInBattle"))
        .map((q) => [cylinders(q), site])
    : [
        ...[site, ...bordersOf(site)].flatMap((place) =>
          COALITIONS.filter((c) => c !== loyalty).map((c) => [c, place]),
        ),
        ...rivals
          .filter(
            (q) =>
              s.players[q].loyalty !== loyalty &&
              !hooks(s, q, "tribesSafeInBattle").some((h) => h.value === site),
          )
          .map((q) => [cylinders(q), site]),
      ];
  return groups
    .map(([owner, place]) => ({
      owner,
      place,
      count: countAt(s, owner, place),
    }))
    .filter((g) => g.count);
}
export const battleSites = (s, p) =>
  [...REGIONS, ...spyTrack(s).map((id) => `card:${id}`)].filter(
    (site) => battleStrength(s, p, site) && battleTargets(s, p, site).length,
  );

// ---- Scoring
export function influence(s, p) {
  const { court, prizes } = s.players[p];
  const giftWorth = active(s, "embarrassment-of-riches")
    ? 0
    : active(s, "koh-i-noor-recovered", p)
      ? 2
      : 1;
  const patriots = s.lasting.some((e) => e.key === "rumor" && e.target === p)
    ? 0
    : court.filter((id) => CARDS[id].patriot).length;
  return (
    1 +
    patriots +
    prizes.length +
    giftWorth * (GIFTS.length - openGifts(s, p).length)
  );
}
export function dominantCoalition(s) {
  const lead = active(s, "conflict-fatigue") ? 2 : 4;
  const blocks = COALITIONS.map((c) => inPlay(s, c).length);
  return (
    COALITIONS.find((_, i) =>
      blocks.every((n, j) => i === j || blocks[i] >= n + lead),
    ) ?? null
  );
}
/** Points per seat. `scores` holds null for players who do not take part. */
export function splitPoints(scores, points) {
  const out = scores.map(() => 0);
  const ranks = [...new Set(scores.filter((x) => x !== null))].sort(
    (a, b) => b - a,
  );
  let place = 0;
  for (const rank of ranks) {
    const tied = scores.flatMap((x, p) => (x === rank ? [p] : []));
    const share = Math.floor(
      sum(points.slice(place, place + tied.length)) / tied.length,
    );
    for (const p of tied) out[p] = share;
    place += tied.length;
  }
  return out;
}
/** What a Dominance Check right now would find and pay out. */
export function checkNow(s, final = checksLeft(s) <= 1) {
  const coalition = dominantCoalition(s);
  const scores = s.players.map((pl, p) =>
    !coalition
      ? inPlay(s, cylinders(p)).length
      : pl.loyalty === coalition
        ? influence(s, p)
        : null,
  );
  const prizes = (coalition ? [5, 3, 1] : [3, 1]).map((n) =>
    final ? 2 * n : n,
  );
  return { final, coalition, scores, points: splitPoints(scores, prizes) };
}
export function winners(s) {
  const keys = s.players.map((pl, p) => [
    pl.vp,
    stars(s, p, "military"),
    pl.rupees,
  ]);
  const compare = (a, b) => a.reduce((d, x, i) => d || x - b[i], 0);
  const best = [...keys].sort(compare).at(-1);
  return keys.flatMap((k, p) => (compare(k, best) === 0 ? [p] : []));
}
