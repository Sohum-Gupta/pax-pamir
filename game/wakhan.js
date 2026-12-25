// Wakhan, the automated opponent from the rulebook (pages 16 to 18). She has no
// choices: `nextStep` reads her card and says what she does next, and `answer`
// takes the engine's questions on the way. The engine still checks and applies
// everything, so she cannot do what the rules forbid.
//
// `s.wakhan` is { seat, deck, seen }: the cards still face down, and those drawn,
// the last of which is in use. See `aiCard` in state.js.
import { WAKHAN_ACTIONS, WAKHAN_CARDS } from "../data/wakhan.js";
import {
  BORDERS,
  CARDS,
  COALITIONS,
  PUBLIC_WITHDRAWAL,
  REGIONS,
  bordersOf,
  across,
} from "./data.js";
import {
  active,
  aiCard,
  aiArrows,
  battleStrength,
  battleTargets,
  betrayable,
  buyable,
  checkNow,
  checksLeft,
  countAt,
  courtLimit,
  courtOwner,
  cylinders,
  dominantCoalition,
  hostageBribe,
  isFavored,
  loyaltyOf,
  marketSlots,
  openGifts,
  placeable,
  playBribe,
  priceOf,
  rules,
  rulerOf,
  seatsFrom,
  slotOf,
  spiesOn,
  sum,
  taxable,
  tribesIn,
  winners,
} from "./state.js";

// ---------------------------------------------------------------- Her cards

/** Draws the next card. Its successor's back has to show, so the last one never counts. */
export function drawCard(s, shuffle) {
  let { deck, seen } = s.wakhan;
  [deck, seen] = [deck.slice(1), [...seen, deck[0]]];
  if (!deck.length) {
    deck = shuffle(seen);
    [deck, seen] = [deck.slice(1), [deck[0]]];
  }
  s.wakhan = { ...s.wakhan, deck, seen };
}
export const newDeck = (shuffle) => shuffle(WAKHAN_CARDS.map((c) => c.id));

// ---------------------------------------------------------------- Priorities

/** The item whose list of numbers comes first, the highest first. */
function top(items, rank) {
  let best = null;
  for (const item of items) {
    const key = rank(item).map(Number);
    const i = best ? key.findIndex((x, i) => x !== best.key[i]) : 0;
    if (!best || (i >= 0 && key[i] > best.key[i])) best = { item, key };
  }
  return best?.item ?? null;
}
/** The rulebook's list "Card Priority". */
function priority(s, cards) {
  const lead = dominantCoalition(s);
  return top(cards, (id) => {
    const { suit, patriot, prize, rank } = CARDS[id];
    return [
      courtOwner(s, id) !== s.wakhan.seat,
      suit === s.favored,
      lead && patriot === lead,
      lead && prize === lead,
      !!patriot,
      s.leveraged.includes(id),
      rank,
      id,
    ];
  });
}
const regionOrder = (s) => aiCard(s).regions;
/** The borders of a region, by where they lead. */
const bordersFrom = (s, region) =>
  regionOrder(s).flatMap((to) =>
    bordersOf(region).filter((b) => across(b, region) === to),
  );
const placeOrder = (s) => [
  ...regionOrder(s),
  ...new Set(regionOrder(s).flatMap((r) => bordersFrom(s, r))),
];
/** The rivals, starting with the one the red arrow means: left is clockwise. */
function rivals(s) {
  const [, ...others] = seatsFrom(s, s.wakhan.seat);
  return aiArrows(s).row ? others.reverse() : others;
}

/**
 * Where she takes a piece from when her supply is empty: tribes, then armies,
 * then roads, by the regions on her card, and spies last, by card priority.
 */
function source(s, places) {
  const land = placeOrder(s).find((place) => places.includes(place));
  if (land) return land;
  const cards = places.filter((x) => x.startsWith("card:"));
  if (!cards.length) return places[0];
  return `card:${priority(
    s,
    cards.map((x) => Number(x.slice(5))),
  )}`;
}

// ---------------------------------------------------------------- Buying

const cheapest = (s, cards) =>
  top(cards, (id) => [-priceOf(s, s.wakhan.seat, id), id]);
/** Of the cards that score highest, the cheapest, then the highest number. */
const mostly = (s, cards, score) =>
  top(cards, (id) => [score(id), -priceOf(s, s.wakhan.seat, id), id]);
const icons = (id, ...kinds) =>
  (CARDS[id].impactIcons ?? []).filter((x) => kinds.includes(x)).length;
const blocks = (id) => icons(id, "army", "road");
const pawns = (id) => icons(id, "spy", "tribe");

const affordsPlay = (s, id, purse) => {
  const p = s.wakhan.seat;
  if (active(s, "courtly-manners", p)) return true;
  return (playBribe(s, p, id)?.amount ?? 0) <= purse;
};
/** Her rupees once she has bought a card and picked up what lay on it. */
const purseAfter = (s, id) => {
  const { seat } = s.wakhan;
  return s.players[seat].rupees - priceOf(s, seat, id) + slotOf(s, id).rupees;
};
function netRupees(s, id) {
  const { rupees } = s.players[s.wakhan.seat];
  const purse = purseAfter(s, id);
  if (CARDS[id].event) {
    const bonus =
      CARDS[id].ifPurchased.key === "backing-of-persian-aristocracy";
    return purse - rupees + (bonus ? 3 : 0);
  }
  const leverage = icons(id, "leverage") && affordsPlay(s, id, purse) ? 2 : 0;
  return purse - rupees + leverage;
}
/** Whether playing a card would make her the ruler of its region. */
function gainsControl(s, id) {
  const p = s.wakhan.seat;
  const { region, impactIcons } = CARDS[id];
  if (rules(s, p, region) || !affordsPlay(s, id, purseAfter(s, id)))
    return false;
  const then = {
    ...s,
    tally: null,
    pieces: { ...s.pieces },
    turn: { ...s.turn, placed: [...s.turn.placed] },
  };
  for (const icon of impactIcons) {
    if (icon !== "army" && icon !== "tribe") continue;
    const owner = icon === "army" ? loyaltyOf(s, p) : cylinders(p);
    const free = placeable(then, owner);
    if (!free.length) continue;
    const from = source(then, [...new Set(free.map((x) => then.pieces[x]))]);
    const piece = free.find((x) => then.pieces[x] === from);
    then.pieces[piece] = region;
    then.turn.placed.push(piece);
  }
  return rulerOf(then, region) === p;
}

/** The card the arrows point at, or the next one she can have. */
function pointed(s, cards) {
  const { row, column } = aiArrows(s);
  for (const r of [row, 1 - row])
    for (let col = column; col >= 0; col--) {
      const { card } = s.market[r][col];
      if (cards.includes(card)) return card;
    }
  return null;
}
/** What she buys while a Dominance Check is in the market. */
function beforeCheck(s, cards) {
  const lead = dominantCoalition(s);
  if (lead) {
    const loyal = cards.filter((id) => CARDS[id].patriot === lead);
    return loyal.length ? cheapest(s, loyal) : mostly(s, cards, blocks);
  }
  if (cards.some(pawns)) return mostly(s, cards, pawns);
  // Nothing places any, so the highest number at the edge of the market.
  const edge = cards.filter((id) => slotOf(s, id).col === 0);
  return edge.length ? Math.max(...edge) : cheapest(s, cards);
}

/** Each picks a card to radicalize, or null when it does not apply. */
const RADICALIZE = {
  radicalize: (s, all) =>
    s.market.flat().some((x) => CARDS[x.card]?.check)
      ? beforeCheck(s, all)
      : pointed(s, all),
  "military-if-favored": (s, _, court) =>
    s.favored === "military" ? ranked(s, court, "military") : null,
  "economic-if-political-favored": (s, _, court) =>
    s.favored === "political" ? ranked(s, court, "economic") : null,
  "best-political": (s, _, court) => ranked(s, court, "political"),
  "best-intelligence": (s, _, court) => ranked(s, court, "intelligence"),
  "any-intelligence": (s, _, court) =>
    cheapest(
      s,
      court.filter((id) => CARDS[id].suit === "intelligence"),
    ),
  "most-rupees-if-poor": (s, all) =>
    s.players[s.wakhan.seat].rupees < 2
      ? some(s, all, (id) => netRupees(s, id))
      : null,
  "gain-control": (s, _, court) =>
    cheapest(
      s,
      court.filter((id) => gainsControl(s, id)),
    ),
  "most-blocks": (s, _, court) => some(s, court, blocks),
  "most-cylinders-if-no-dominance": (s, _, court) =>
    dominantCoalition(s) ? null : some(s, court, pawns),
  "patriot-if-dominance"(s, _, court) {
    const lead = dominantCoalition(s);
    return cheapest(
      s,
      court.filter((id) => lead && CARDS[id].patriot === lead),
    );
  },
  "mover-if-none"(s, _, court) {
    const moves = (id) => CARDS[id].actions.includes("move");
    if (s.players[s.wakhan.seat].court.some(moves)) return null;
    return cheapest(s, court.filter(moves));
  },
  "political-if-court-full"(s, _, court) {
    const { seat } = s.wakhan;
    const full = s.players[seat].court.length >= courtLimit(s, seat);
    return full ? ranked(s, court, "political") : null;
  },
  "intelligence-if-fewer-spies"(s, _, court) {
    const spies = s.players.map((_, q) =>
      sum(s.players.flatMap((pl) => pl.court.map((id) => spiesOn(s, q, id)))),
    );
    return spies[s.wakhan.seat] < Math.max(...spies)
      ? ranked(s, court, "intelligence")
      : null;
  },
};
const ranked = (s, court, suit) =>
  mostly(
    s,
    court.filter((id) => CARDS[id].suit === suit),
    (id) => CARDS[id].rank,
  );
/** The best by a score, unless even that comes to nothing. */
const some = (s, cards, score) =>
  mostly(
    s,
    cards.filter((id) => score(id) > 0),
    score,
  );

/**
 * "Wakhan's Ambition": the Dominance Check, if she can buy it and it would give
 * her more points than anybody else, or the game.
 */
function ambition(s) {
  const p = s.wakhan.seat;
  const check = buyable(s, p).find((id) => CARDS[id].check);
  if (!check) return null;
  const { points, final } = checkNow(s, checksLeft(s) <= 1);
  if (points.every((n, q) => q === p || n < points[p])) return check;
  const players = s.players.map((pl, q) => ({
    ...pl,
    vp: pl.vp + points[q],
    rupees: q === p ? purseAfter(s, check) : pl.rupees,
  }));
  const [first, second] = players.map((pl) => pl.vp).sort((a, b) => b - a);
  const ends = final || first - second >= 4;
  return ends && winners({ ...s, players }).includes(p) ? check : null;
}

// ---------------------------------------------------------------- Card actions

/** What she may remove: only what belongs to another player or their coalition. */
function enemies(s, site) {
  const p = s.wakhan.seat;
  const theirs = s.players.flatMap((pl, q) => (q === p ? [] : [pl.loyalty]));
  return battleTargets(s, p, site).filter(
    ({ owner }) => !COALITIONS.includes(owner) || theirs.includes(owner),
  );
}
const canBattle = (s, site) =>
  battleStrength(s, s.wakhan.seat, site) > 0 && enemies(s, site).length > 0;
const embattled = (s) =>
  s.players
    .flatMap((pl) => pl.court)
    .filter((id) => canBattle(s, `card:${id}`));
function battlefield(s) {
  const region = regionOrder(s).find((r) => canBattle(s, r));
  if (region) return region;
  const card = priority(s, embattled(s));
  return card && `card:${card}`;
}
function mostSpies(s) {
  const spies = (id) => sum(s.players.map((_, q) => spiesOn(s, q, id)));
  const cards = embattled(s);
  const most = Math.max(0, ...cards.map(spies));
  const card = priority(
    s,
    cards.filter((id) => spies(id) === most),
  );
  return card && `card:${card}`;
}

/** Her next army move. An army that has `moved` in this action stays. */
function march(s, moved = []) {
  const p = s.wakhan.seat;
  const coalition = loyaltyOf(s, p);
  const wants = (to) =>
    s.players.some((_, q) => q !== p && tribesIn(s, q, to)) &&
    countAt(s, coalition, to) <
      sum(s.players.map((_, q) => tribesIn(s, q, to)));
  for (const from of regionOrder(s)) {
    const armies =
      countAt(s, coalition, from) - moved.filter((r) => r === from).length;
    if (armies <= 0) continue;
    if (rules(s, p, from) && !rulesWithout(s, coalition, from)) continue;
    const near = bordersOf(from).map((b) => across(b, from));
    const to = regionOrder(s).find((r) => near.includes(r) && wants(r));
    if (to) return { from, to };
  }
  return null;
}
function rulesWithout(s, coalition, region) {
  const army = Object.keys(s.pieces).find(
    (id) => id.startsWith(`${coalition}-`) && s.pieces[id] === region,
  );
  const then = { ...s, tally: null, pieces: { ...s.pieces, [army]: "supply" } };
  return rules(then, s.wakhan.seat, region);
}
const toBetray = (s) =>
  priority(
    s,
    betrayable(s, s.wakhan.seat).filter((id) => CARDS[id].prize),
  );
const toBuild = (s) => regionOrder(s).find((r) => rules(s, s.wakhan.seat, r));

/** Whether each action would do something, and where a battle would be. */
const POSSIBLE = {
  tax: (s, p) =>
    marketSlots(s).some((x) => x.card && x.rupees) ||
    s.players.some((_, q) => taxable(s, p, q)),
  gift: (s, p) =>
    openGifts(s, p).length > 0 && placeable(s, cylinders(p)).length > 0,
  build: (s, p) => toBuild(s) && placeable(s, loyaltyOf(s, p)).length > 0,
  move: (s) => march(s),
  betray: toBetray,
  battle: battlefield,
};
const costOf = (s, p, action) =>
  action === "gift"
    ? Math.min(...openGifts(s, p))
    : ["build", "betray"].includes(action)
      ? 2
      : 0;

/** The first of `cards`, by her priority, that can take an action. */
function useOf(s, action, cards, site = null) {
  const p = s.wakhan.seat;
  if (site === null && !POSSIBLE[action](s, p)) return null;
  const { used, actions } = s.turn;
  const free = active(s, "courtly-manners", p);
  const able = cards.filter((id) => {
    const bribe = free ? 0 : (hostageBribe(s, p, id)?.amount ?? 0);
    return (
      CARDS[id].actions.includes(action) &&
      !used.includes(id) &&
      (actions > 0 || isFavored(s, p, id)) &&
      costOf(s, p, action) + bribe <= s.players[p].rupees
    );
  });
  const card = priority(s, able);
  if (!card) return null;
  return {
    id: `wakhan:${card}:${action}`,
    label: `${CARDS[card].name}: ${action}`,
    card,
    action,
    cost: costOf(s, p, action),
    bribe: hostageBribe(s, p, card),
    site: action === "battle" ? (site ?? battlefield(s)) : null,
  };
}

const purchase = (s, card) => ({
  id: `wakhan:buy:${card}`,
  label: `Buy ${CARDS[card].name}`,
  card,
});
function listed(s, action) {
  const { court } = s.players[s.wakhan.seat];
  if (action === "battle-most-spies") {
    const site = mostSpies(s);
    return site && useOf(s, "battle", court, site);
  }
  if (!RADICALIZE[action]) return useOf(s, action, court);
  const all = buyable(s, s.wakhan.seat).filter(
    (id) => !CARDS[id].check && id !== PUBLIC_WITHDRAWAL,
  );
  const card = RADICALIZE[action](
    s,
    all,
    all.filter((id) => !CARDS[id].event),
  );
  return card && purchase(s, card);
}

/**
 * What she does next, as the engine's one choice for her. `next` is the line of
 * her card to try first, and `bonus` is set once she is down to bonus actions.
 */
export function nextStep(s, { next, bonus }) {
  const p = s.wakhan.seat;
  if (s.turn.actions && !bonus) {
    const check = ambition(s);
    if (check) return { ...purchase(s, check), next, line: null };
    for (let i = 0; i < 3; i++) {
      const line = (next + i) % 3;
      const step = listed(s, aiCard(s).actions[line]);
      if (step) return { ...step, next: (line + 1) % 3, line };
    }
  }
  for (const id of s.players[p].court) {
    if (!isFavored(s, p, id)) continue;
    for (const action of CARDS[id].actions) {
      const step = useOf(s, action, [id]);
      if (step) return { ...step, next, line: null, bonus: true };
    }
  }
  return { id: "end", label: "End turn", line: null };
}
export const canPlay = (s, id) =>
  affordsPlay(s, id, s.players[s.wakhan.seat].rupees);
export const sideToPlay = (s) => (aiArrows(s).row ? "right" : "left");

// ---------------------------------------------------------------- Answers

/** Cards leave her court in this order at cleanup. */
function toDiscard(s, cards) {
  const p = s.wakhan.seat;
  return top(cards, (id) => {
    const all = s.players.map((_, q) => spiesOn(s, q, id));
    const { suit, patriot, rank } = CARDS[id];
    return [
      suit !== "political",
      !patriot,
      !s.leveraged.includes(id),
      Math.max(0, sum(all) - 2 * all[p]),
      -sum(all),
      -rank,
      suit !== s.favored,
      -id,
    ];
  });
}
function spyCard(s, cards) {
  const p = s.wakhan.seat;
  const open = cards.filter((id) =>
    s.players.some((_, q) => q !== p && spiesOn(s, q, id) >= spiesOn(s, p, id)),
  );
  return priority(s, open.length ? open : cards);
}

const byId = (id) => (choices) => choices.find((c) => c.id === id);
const ofCard = (card) => (choices) => choices.find((c) => c.card === card);
const ANSWERS = {
  bribe: (s, t, all) => byId("skip")(all) ?? byId("pay")(all),
  place(s, t, all) {
    if (t.kind === "road") {
      const order = bordersFrom(s, t.region);
      return byId(`place:${order[t.nth % order.length]}`)(all);
    }
    if (t.kind !== "spy") return all[0];
    const cards = all.map((c) => Number(c.place.slice(5)));
    return byId(`place:card:${spyCard(s, cards)}`)(all);
  },
  // She empties one player's purse before she turns to the next.
  tax(s, t, all) {
    const players = all.filter((c) => c.player !== undefined);
    const order = rivals(s);
    if (players.length)
      return top(players, (c) => [
        c.player === t.from,
        s.players[c.player].rupees,
        -order.indexOf(c.player),
      ]);
    return top(
      all.filter((c) => c.card),
      (c) => {
        const { row, col } = slotOf(s, c.card);
        return [-col, row === aiArrows(s).row];
      },
    );
  },
  gift: (s, t, all) => top(all, (c) => [-(c.gift ?? 0)]),
  build: (s, t, all) => byId(`place:${toBuild(s)}`)(all) ?? byId("done")(all),
  infrastructure: (s, t, all) => byId(`place:${toBuild(s)}`)(all),
  move(s, t, all) {
    const go = march(s, t.moved);
    return go && byId(`move:army:${go.from}>${go.to}`)(all);
  },
  betray: (s, t, all) => ofCard(toBetray(s))(all),
  prize: (s, t, all) => byId("accept")(all),
  battle: (s, t, all) => byId(`battle:${t.site}`)(all),
  battleRemove(s, t, all) {
    const order = rivals(s);
    const places = placeOrder(s);
    const kinds = enemies(s, t.site).map((x) => `${x.owner}@${x.place}`);
    return (
      top(
        all.filter((c) => kinds.includes(`${c.owner}@${c.place}`)),
        ({ owner, place }) => {
          const whose = COALITIONS.includes(owner)
            ? order.findIndex((q) => s.players[q].loyalty === owner)
            : order.findIndex((q) => cylinders(q) === owner);
          return [
            !COALITIONS.includes(owner),
            !BORDERS.includes(place),
            -whose,
            -places.indexOf(place),
          ];
        },
      ) ?? byId("done")(all)
    );
  },
  // Without rupees she simply owes nothing more.
  debt: () => null,
  trimCourt: (s, t, all) =>
    ofCard(
      toDiscard(
        s,
        all.map((c) => c.card),
      ),
    )(all),
  safeHouse(s, t, all) {
    const cards = all.flatMap((c) => c.card ?? []);
    return ofCard(priority(s, cards))(all);
  },
  blackmail(s, t, all) {
    const cards = all.flatMap((c) =>
      c.place ? [Number(c.place.slice(5))] : [],
    );
    return byId(`place:card:${priority(s, cards)}`)(all);
  },
  rumor: (s, t, all) => all.find((c) => c.player === rivals(s)[0]),
  swapHands: (s, t, all) => all.find((c) => c.player === rivals(s)[0]),
  pashtunwali: (s, t, all) => byId(`suit:${s.favored}`)(all),
  // The leftmost region where it hurts somebody.
  rebuke(s, t, all) {
    const p = s.wakhan.seat;
    const hurts = (r) =>
      s.players.some(
        (pl, q) => q !== p && (tribesIn(s, q, r) || countAt(s, pl.loyalty, r)),
      );
    const order = regionOrder(s);
    return byId(`region:${order.find(hurts) ?? order[0]}`)(all);
  },
};

/** Her answer to one of the engine's questions, or null to let it pass. */
export function answer(s, t, choices) {
  if (!choices.length) return null;
  if (choices[0].id.startsWith("take:"))
    return byId(
      `take:${source(s, choices.map((c) => c.place).filter(Boolean))}`,
    )(choices);
  const choice = ANSWERS[t.type](s, t, choices);
  if (choice === undefined) throw new Error(`Wakhan has no answer: ${t.type}`);
  return choice;
}

// Fails at load time if the cards name something this file does not know.
for (const { id, actions, regions, loyalties } of WAKHAN_CARDS)
  if (
    actions.some(
      (a) =>
        !WAKHAN_ACTIONS[a] ||
        !(RADICALIZE[a] || POSSIBLE[a] || a === "battle-most-spies"),
    ) ||
    !REGIONS.every((r) => regions.includes(r)) ||
    !COALITIONS.every((c) => loyalties.includes(c))
  )
    throw new Error(`Wakhan's card ${id} is not understood`);
