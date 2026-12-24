// Static game data: the map, the suits and the card catalogue. Nothing here
// changes during a game.
import catalogue from "../data/cards.json" with { type: "json" };

export const COALITIONS = ["afghan", "british", "russian"];
export const SUITS = ["political", "intelligence", "economic", "military"];
export const REGIONS = [
  "persia",
  "transcaspia",
  "herat",
  "kabul",
  "kandahar",
  "punjab",
];
export const BORDERS = [
  "persia-transcaspia",
  "persia-herat",
  "transcaspia-herat",
  "transcaspia-kabul",
  "herat-kabul",
  "herat-kandahar",
  "kabul-kandahar",
  "kabul-punjab",
  "kandahar-punjab",
];
export const BLOCKS_PER_COALITION = 12;
export const CYLINDERS_PER_PLAYER = 10;
export const STARTING_RUPEES = 4;
export const GIFTS = [2, 4, 6];
export const COLUMNS = 6;

export const bordersOf = (region) =>
  BORDERS.filter((b) => b.split("-").includes(region));
export const across = (border, region) =>
  border.split("-").find((r) => r !== region);

/** All 116 cards by id. Events have `event: true`; checks also have `check`. */
export const CARDS = Object.fromEntries([
  ...catalogue.courtCards.map((c) => [c.id, c]),
  ...catalogue.events.map((e) => [
    e.id,
    {
      ...e,
      event: true,
      check: e.ifPurchased.key === "dominance-check",
      name: [
        ...new Set(
          [e.ifDiscarded, e.ifPurchased].map((x) => x.title ?? x.text),
        ),
      ].join(" / "),
    },
  ]),
]);
export const COURT_CARDS = catalogue.courtCards.map((c) => c.id);
export const CHECKS = catalogue.events
  .filter((e) => CARDS[e.id].check)
  .map((e) => e.id);
export const EVENTS = catalogue.events
  .filter((e) => !CARDS[e.id].check)
  .map((e) => e.id);
export const PUBLIC_WITHDRAWAL = 111;

export const title = (word) => word[0].toUpperCase() + word.slice(1);
export const placeName = (place) => place.split("-").map(title).join("–");
