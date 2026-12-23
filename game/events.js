// One entry per event card, keyed by card id. `discarded` is the top half, for
// everyone, when the card leaves the leftmost column at cleanup. `bought` is
// the bottom half, for the buyer. Each returns tasks for the engine's stack.
//
// `lasting` puts the card in play until the next Dominance Check: in front of
// everyone (scope "all") or in front of the buyer (scope "buyer").
import { CHECKS } from "./data.js";

const lasting = (key, scope) => () => [{ type: "lasting", key, scope }];
const favor = (suit) => () => [{ type: "favor", suit }];
const riots = (region) => () => [{ type: "clearRegion", region }];
const check = () => [{ type: "dominanceCheck" }];

export const EVENT_RULES = {
  ...Object.fromEntries(
    CHECKS.map((id) => [id, { discarded: check, bought: check }]),
  ),
  105: {
    discarded: favor("military"),
    bought: lasting("new-tactics", "buyer"),
  },
  106: {
    discarded: lasting("embarrassment-of-riches", "all"),
    bought: lasting("koh-i-noor-recovered", "buyer"),
  },
  107: {
    discarded: lasting("disregard-for-customs", "all"),
    bought: lasting("courtly-manners", "buyer"),
  },
  108: {
    discarded: () => [{ type: "losePrizes" }],
    bought: (p) => [{ type: "rumor", p }],
  },
  109: {
    discarded: riots("punjab"),
    bought: lasting("conflict-fatigue", "all"),
  },
  110: {
    discarded: riots("herat"),
    bought: lasting("nationalism", "buyer"),
  },
  111: { discarded: () => [], bought: null },
  112: {
    discarded: riots("kabul"),
    bought: lasting("nation-building", "buyer"),
  },
  113: {
    discarded: riots("persia"),
    bought: (p) => [{ type: "gain", p, amount: 3 }],
  },
  114: {
    discarded: (current, order) =>
      order.map((p) => ({ type: "confidenceFailure", p })),
    bought: (p) => [{ type: "swapHands", p }],
  },
  115: {
    discarded: favor("intelligence"),
    bought: (p) => [{ type: "pashtunwali", p }],
  },
  116: {
    discarded: favor("political"),
    bought: (p) => [{ type: "rebuke", p }],
  },
};
