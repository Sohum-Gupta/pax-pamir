// What one seat may see. This is the only thing a client should ever be sent:
// the raw state holds the deck order, the unused cards, every hand and the
// random seed. Fields are listed one by one, so new state stays private until
// somebody adds it here.
import { COALITIONS, REGIONS } from "./data.js";
import { decision } from "./engine.js";
import {
  aiArrows,
  aiCard,
  checkNow,
  checksLeft,
  courtLimit,
  cylinders,
  dominantCoalition,
  handLimit,
  hostageBribe,
  influence,
  inPlay,
  isFavored,
  isWakhan,
  loyaltyOf,
  openGifts,
  rulerOf,
  spyTrack,
  stars,
} from "./state.js";

/** Her card in use, and only the back of the next one. */
function wakhanView(s) {
  const { seat } = s.wakhan;
  const card = aiCard(s);
  const [task] = s.pending;
  return {
    seat,
    card: card?.id ?? null,
    arrows: card && aiArrows(s),
    loyalty: loyaltyOf(s, seat),
    influence: Object.fromEntries(
      COALITIONS.map((c) => [c, influence(s, seat, c)]),
    ),
    // The line of her card that comes next, on her turn.
    line:
      task?.type === "wakhan"
        ? (decision(s, seat).choices[0].line ?? null)
        : null,
  };
}

/** The game as seat `p` sees it, or as a spectator does when `p` is null. */
export function viewFor(s, p = null) {
  return structuredClone({
    version: s.version,
    seat: p,
    phase: s.phase,
    options: s.options,
    favored: s.favored,
    market: s.market,
    deckCount: s.deck.length,
    checksLeft: checksLeft(s),
    discard: s.discard,
    pieces: s.pieces,
    leveraged: s.leveraged,
    lasting: s.lasting.map(({ key, card, p: owner, target }) => ({
      key,
      card,
      p: owner,
      target: target ?? null,
    })),
    rulers: Object.fromEntries(REGIONS.map((r) => [r, rulerOf(s, r)])),
    dominant: dominantCoalition(s),
    checkNow: checkNow(s).points,
    spyTrack: spyTrack(s),
    turn: {
      p: s.turn.p,
      actions: s.turn.actions,
      used: s.turn.used,
      paid: s.turn.paid,
    },
    players: s.players.map((pl, q) => ({
      name: pl.name,
      loyalty: pl.loyalty,
      rupees: pl.rupees,
      vp: pl.vp,
      court: pl.court.map((card) => ({
        card,
        favored: isFavored(s, q, card),
        hostage: hostageBribe(s, q, card),
      })),
      prizes: pl.prizes,
      openGifts: openGifts(s, q),
      handCount: pl.hand.length,
      hand: q === p || s.options.openHands ? pl.hand : null,
      influence: influence(s, q),
      cylinders: inPlay(s, cylinders(q)).length,
      courtLimit: courtLimit(s, q),
      handLimit: handLimit(s, q),
      taxShelter: stars(s, q, "economic"),
      militaryStars: stars(s, q, "military"),
    })),
    wakhan: s.wakhan ? wakhanView(s) : null,
    decision: decision(s, p),
    result: s.result,
    log: s.log,
  });
}
