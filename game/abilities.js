// One entry per court card with a special ability, keyed by card id. An entry
// only says what the card changes; engine.js and state.js ask for a hook by
// name wherever a card can interrupt. An ability works while its card is in its
// owner's court, even when the card is held hostage.
import { CARDS } from "./data.js";

export const ABILITIES = {
  // Mohan Lal: Indispensable Advisors
  1: { spiesSafeInBattle: true },
  // Prince Akbar Khan: Insurrection
  3: {
    afterCheck: (p) =>
      [0, 1].map(() => ({
        type: "place",
        p,
        kind: "army",
        coalition: "afghan",
        region: "kabul",
        why: 3,
      })),
  },
  // Shah Shujah Durrani: Claim of Ancient Lineage
  5: { taxesEveryRegion: true },
  // Durrani Royal Guard: Bodyguards
  15: { politicalSafeFromBetrayal: true },
  // Citadel of Ghazni: Citadel in Kabul
  17: { tribesSafeInBattle: "kabul" },
  // Alexander Burnes: Strange Bedfellows
  21: { spiesHopWithinRegion: true },
  // Ranjit Singh: Civil Service Reforms
  24: { noHostageBribes: true },
  // Charles Masson: Safe House
  41: { safeHouse: true },
  // Barakzai Sadars: Charismatic Courtiers
  42: { noPlayBribes: true },
  // Giljee Nobles: Blackmail
  43: {
    startOfTurn: (p) => [
      { type: "blackmail", p, region: "kandahar", card: 43 },
    ],
  },
  // Sir John Keane: Indian Supplies
  51: { movesWithoutRoads: true },
  // Herati Bandits: Blackmail
  54: {
    startOfTurn: (p) => [{ type: "blackmail", p, region: "herat", card: 54 }],
  },
  // Yar Mohammad Alikozai: Well-Connected
  56: { spyStepsPerMove: 2 },
  // Baluchi Smugglers: Herat Influence
  66: { freeInMarket: (card) => card.region === "herat" },
  // Ghaem Magham Farahani: Persian Influence
  68: { freeInMarket: (card) => card.region === "persia" },
  // Alexander Griboyedov: Russian Influence
  70: { freeInMarket: (card) => card.patriot === "russian" },
  // Claude Wade: Safe House
  72: { safeHouse: true },
  // Civic Improvements: Infrastructure
  78: { afterBuild: (p) => [{ type: "infrastructure", p }] },
  // Shah's Guard: Bodyguards
  83: { politicalSafeFromBetrayal: true },
  // Allah Quli Bahadur: Savvy Operator
  91: { alwaysFavored: true },
  // The Ark of Bukhara: Citadel in Transcaspia
  97: { tribesSafeInBattle: "transcaspia" },
  // Cossacks: Irregulars
  99: { alwaysFavored: true },
};

/** Every value player `p` has for `hook`, as `{ card, value }`. */
export const hooks = (s, p, hook) =>
  s.players[p].court
    .filter((id) => ABILITIES[id]?.[hook] !== undefined)
    .map((id) => ({ card: id, value: ABILITIES[id][hook] }));
export const has = (s, p, hook) =>
  s.players[p].court.some((id) => ABILITIES[id]?.[hook] !== undefined);

// Fails at load time if the catalogue and this file ever disagree.
for (const card of Object.values(CARDS))
  if (!card.event && !!card.ability !== !!ABILITIES[card.id])
    throw new Error(`Ability entry mismatch for card ${card.id}`);
