// What a seat can work out about the cards it cannot see. Every card is bought
// face up, so the hands follow from the public log. The deck does not, but the
// rules say how it was built, so a likely one can be dealt from the cards that
// have not turned up yet.
import { WAKHAN_CARDS } from "../data/wakhan.js";
import { CARDS, CHECKS, COURT_CARDS, EVENTS } from "./data.js";

/** The cards of rival `q` that seat `p` can name, from purchases and swaps. */
function rememberedHands(s, p, gone) {
  const holder = {};
  for (const e of s.log)
    if (e.price !== undefined) holder[e.card] = e.p;
    else if (e.swap)
      for (const card of Object.keys(holder))
        if (holder[card] === e.p) holder[card] = e.target;
        else if (holder[card] === e.target) holder[card] = e.p;
  // A card that somebody owes a bribe for has been shown.
  for (const task of s.pending) {
    const { type, card, action, p: payer } = task.bribe ?? task;
    if (type === "bribe" && !action) holder[card] = payer;
  }
  return s.players.map((pl, q) =>
    q === p || s.options.openHands
      ? [...pl.hand]
      : Object.keys(holder)
          .map(Number)
          .filter((id) => holder[id] === q && !gone.has(id)),
  );
}

function shuffled(list, rng) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Wakhan's cards in some order. Everybody sees the back of the next one. */
function guessWakhan(wakhan, rng) {
  const back = (id) => {
    const { rows, columns } = WAKHAN_CARDS[id - 1];
    return `${rows} ${columns}`;
  };
  const sorted = [...wakhan.deck].sort((a, b) => a - b);
  const deck = shuffled(sorted, rng);
  const next = deck.findIndex((id) => back(id) === back(wakhan.deck[0]));
  return { ...wakhan, deck: [...deck.splice(next, 1), ...deck] };
}

/**
 * The game as seat `p` could imagine it: everything public stays, and what is
 * hidden is dealt again. It never reads the deck, the unused cards or a hand,
 * only how many cards they hold.
 */
export function imagine(s, p, rng) {
  const gone = new Set([
    ...s.discard,
    ...s.market.flat().map((x) => x.card),
    ...s.lasting.map((e) => e.card),
    ...s.players.flatMap((pl) => [...pl.court, ...pl.prizes]),
    ...s.players[p].hand,
  ]);
  const hands = rememberedHands(s, p, gone);
  const known = new Set([...gone, ...hands.flat()]);
  const rest = (ids) =>
    shuffled(
      ids.filter((id) => !known.has(id)),
      rng,
    );
  const court = rest(COURT_CARDS);
  const events = rest(EVENTS);
  const checks = rest(CHECKS);
  // A game set up by hand may hold cards that nobody was seen to buy.
  s.players.forEach((pl, q) => {
    hands[q].length = Math.min(hands[q].length, pl.hand.length);
    while (hands[q].length < pl.hand.length && court.length)
      hands[q].push(court.pop());
  });

  // Six piles: events from the second on, one check in each of the last four.
  const seen = (ids) => ids.filter((id) => known.has(id)).length;
  const [events0, checks0] = [seen(EVENTS), seen(CHECKS)];
  const n = s.players.length;
  const deck = [];
  let left = s.deck.length;
  for (let pile = 6; pile >= 1 && left; pile--) {
    const size = Math.min(left, pile > 1 ? 7 + n : 5 + n);
    const special = [];
    if (pile > 2 && checks0 < pile - 2) special.push(checks.pop());
    if (pile > 2 && events0 < pile) special.push(events.pop());
    if (pile === 2)
      for (let i = events0; i < 2; i++) special.push(events.pop());
    const cards = special.filter(Boolean).slice(0, size);
    while (cards.length < size)
      cards.push(court.pop() ?? events.pop() ?? checks.pop());
    deck.unshift(...shuffled(cards, rng));
    left -= size;
  }
  return {
    ...s,
    players: s.players.map((pl, q) => ({ ...pl, hand: hands[q] })),
    ...(s.wakhan && { wakhan: guessWakhan(s.wakhan, rng) }),
    deck,
    unused: [...court, ...events, ...checks],
    rng: 1,
    log: [],
    commit: null,
  };
}

export const isCheck = (id) => !!CARDS[id]?.check;
