// Turns the engine's choices into things on the table to click. A key names one
// clickable thing: "card:41", "region:kabul", "border:herat-kabul",
// "piece:afghan@kabul", "player:2" or "side:left". Choices with no key get a
// button instead, so every choice can always be reached.
import { REGIONS } from "../game/data.js";

const placeKey = (place) =>
  place.startsWith("card:")
    ? place
    : place.startsWith("gift:")
      ? null
      : `${REGIONS.includes(place) ? "region" : "border"}:${place}`;
const pieceKey = (owner, place) =>
  place.startsWith("card:") ? place : `piece:${owner}@${place}`;

/** What to click for a choice, given what is already picked up (`focus`). */
function keyOf(choice, focus = null) {
  const [op] = choice.id.split(":");
  if (op === "move") {
    const from = pieceKey(choice.owner, choice.from);
    return focus ? (from === focus ? placeKey(choice.to) : null) : from;
  }
  if (op === "remove") return pieceKey(choice.owner, choice.place);
  if (op === "play")
    return focus === `card:${choice.card}`
      ? `side:${choice.side}`
      : `card:${choice.card}`;
  if (choice.site) return placeKey(choice.site);
  if (choice.place) return placeKey(choice.place);
  if (choice.region) return `region:${choice.region}`;
  if (choice.player !== undefined) return `player:${choice.player}`;
  if (choice.card) return `card:${choice.card}`;
  return null;
}

/** Things that are picked first and acted on second. */
const needsFocus = (choice) =>
  ["buy", "play", "act", "move"].includes(choice.id.split(":")[0]);

/**
 * Splits a decision into `targets`, a map from key to choices, and `buttons`.
 * With a focus set, only what belongs to it is offered.
 */
export function layout(decision, focus = null) {
  const targets = new Map();
  const buttons = [];
  for (const choice of decision.choices) {
    const own = focus && belongs(choice, focus);
    const key = keyOf(choice, own ? focus : null);
    if (own && ["buy", "play", "act"].includes(choice.id.split(":")[0]))
      buttons.push(choice);
    if (!own && focus && choice.id.startsWith("move:")) continue;
    if (key === null) {
      if (!focus || own) buttons.push(choice);
      continue;
    }
    if (!targets.has(key)) targets.set(key, []);
    targets.get(key).push(choice);
  }
  // Several choices behind one thing are told apart by buttons once it is picked.
  if (focus && !buttons.length)
    for (const choice of targets.get(focus) ?? [])
      if (!needsFocus(choice)) buttons.push(choice);
  return { targets, buttons };
}

function belongs(choice, focus) {
  const [op] = choice.id.split(":");
  if (op === "move") return pieceKey(choice.owner, choice.from) === focus;
  return needsFocus(choice) && `card:${choice.card}` === focus;
}

/**
 * What clicking `key` does: `{ choose: id }`, `{ focus: key }` to pick the thing
 * up (or null to put it down), or null for nothing.
 */
export function press(decision, key, focus = null) {
  const choices = layout(decision, focus).targets.get(key) ?? [];
  if (!choices.length) {
    // Cards that can do nothing are still picked, so the table can say why.
    if (decision.type !== "main" || !key.startsWith("card:")) return null;
    return { focus: key === focus ? null : key };
  }
  const [first] = choices;
  if (choices.length === 1 && !(needsFocus(first) && belongs(first, key)))
    return { choose: first.id };
  return { focus: key === focus ? null : key };
}
