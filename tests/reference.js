// A second game of Pax Pamir, written straight from the publisher's rulebook
// (second printing, 2020) and the printed cards. reference.test.js plays it side
// by side with the real engine. It shares no rule code with the engine on
// purpose: do not import state.js, abilities.js, events.js or engine.js here, or
// a mistake in one of them would be repeated instead of caught.
import catalogue from "../data/cards.json" with { type: "json" };

const card = new Map(catalogue.courtCards.map((c) => [c.id, c]));
const event = new Map(catalogue.events.map((e) => [e.id, e]));
const checks = [101, 102, 103, 104];
const neighbours = {
  persia: ["transcaspia", "herat"],
  transcaspia: ["persia", "herat", "kabul"],
  herat: ["persia", "transcaspia", "kabul", "kandahar"],
  kabul: ["transcaspia", "herat", "kandahar", "punjab"],
  kandahar: ["herat", "kabul", "punjab"],
  punjab: ["kabul", "kandahar"],
};
const regions = Object.keys(neighbours);
const nations = ["afghan", "british", "russian"];

/** Reads a position the way a person looking at the table would. */
export function table(s) {
  const at = (who, place) => {
    let n = 0;
    for (const [id, where] of Object.entries(s.pieces))
      if (where === place && id.startsWith(`${who}-`)) n++;
    return n;
  };
  const road = (who, a, b) => at(who, `${a}-${b}`) + at(who, `${b}-${a}`);
  const holds = (p, id) => s.players[p].court.includes(id);
  const inForce = (key, p) =>
    s.lasting.some((e) => e.key === key && (e.p === null || e.p === p));
  const everyone = s.players.map((_, p) => p);
  const starsOf = (p, suit) => {
    let n = 0;
    for (const id of s.players[p].court)
      if (card.get(id).suit === suit) n += card.get(id).rank;
    return n;
  };
  const inPlay = (who) => {
    let n = 0;
    for (const [id, where] of Object.entries(s.pieces))
      if (id.startsWith(`${who}-`) && where !== "supply") n++;
    return n;
  };
  // Most ruling pieces (own tribes and loyal armies), with at least one tribe.
  // Armies no player speaks for still stand in the way.
  const rulerOf = (region) => {
    const force = (p) =>
      at(`p${p}`, region) + at(s.players[p].loyalty ?? "nobody", region);
    for (const p of everyone) {
      if (!at(`p${p}`, region)) continue;
      const beatsPlayers = everyone.every(
        (q) => q === p || force(q) < force(p),
      );
      const beatsArmies = nations.every((c) => at(c, region) < force(p));
      if (beatsPlayers && beatsArmies) return p;
    }
    return null;
  };
  return { s, at, road, holds, inForce, everyone, starsOf, inPlay, rulerOf };
}

const canPlace = (t, who) =>
  Object.entries(t.s.pieces).some(
    ([id, where]) =>
      id.startsWith(`${who}-`) &&
      (where === "supply" || !t.s.turn.placed.includes(id)),
  );

export function price(t, p, id) {
  const c = card.get(id);
  if (c) {
    if (t.holds(p, 66) && c.region === "herat") return 0;
    if (t.holds(p, 68) && c.region === "persia") return 0;
    if (t.holds(p, 70) && c.patriot === "russian") return 0;
  }
  const column = t.s.market
    .map((row) => row.findIndex((x) => x.card === id))
    .find((i) => i >= 0);
  return t.s.favored === "military" ? column * 2 : column;
}

export function playBribe(t, p, id) {
  if (t.inForce("disregard-for-customs", p) || t.holds(p, 42)) return null;
  const ruler = t.rulerOf(card.get(id).region);
  if (ruler === null || ruler === p) return null;
  return { to: ruler, amount: t.at(`p${ruler}`, card.get(id).region) };
}
export function hostageBribe(t, p, id) {
  if (t.inForce("disregard-for-customs", p) || t.holds(p, 24)) return null;
  const spies = t.everyone.map((q) => ({
    to: q,
    n: t.at(`p${q}`, `card:${id}`),
  }));
  spies.sort((a, b) => b.n - a.n);
  if (!spies[0].n || spies[0].n === spies[1].n || spies[0].to === p)
    return null;
  return { to: spies[0].to, amount: spies[0].n };
}

function taxSources(t, p) {
  const out = [];
  for (const row of t.s.market)
    for (const x of row) if (x.card && x.rupees) out.push(`tax:card:${x.card}`);
  for (const q of t.everyone) {
    if (q === p) continue;
    const { court, rupees } = t.s.players[q];
    const reach = t.holds(p, 5)
      ? court.length > 0
      : court.some((id) => t.rulerOf(card.get(id).region) === p);
    if (reach && rupees - t.starsOf(q, "economic") > 0)
      out.push(`tax:player:${q}`);
  }
  return out;
}

function track(t) {
  const courts = t.s.players.map((pl) => pl.court);
  // Facing the table, the next player clockwise sits on your left.
  return t.s.options.spyTrack === "online"
    ? courts.flat()
    : [...courts].reverse().flat();
}
function moves(t, p) {
  const out = new Set();
  const mine = t.s.players[p].loyalty;
  const land = (kind, who) => {
    for (const from of regions)
      if (t.at(who, from))
        for (const to of neighbours[from])
          if (t.holds(p, 51) || t.road(mine, from, to))
            out.add(`move:${kind}:${from}>${to}`);
  };
  land("army", mine);
  if (t.inForce("nationalism", p)) land("tribe", `p${p}`);
  const line = track(t);
  const n = line.length;
  const oneStep = (from) => {
    const i = line.indexOf(from);
    const next = [line[(i + 1) % n], line[(i + n - 1) % n]];
    if (t.holds(p, 21))
      next.push(
        ...line.filter((id) => card.get(id).region === card.get(from).region),
      );
    return next;
  };
  for (const from of line) {
    if (!t.at(`p${p}`, `card:${from}`)) continue;
    let to = oneStep(from);
    if (t.holds(p, 56)) to = to.concat(to.flatMap(oneStep));
    for (const id of to)
      if (id !== from) out.add(`move:spy:card:${from}>card:${id}`);
  }
  return [...out];
}

function victims(t, p, site) {
  const out = [];
  const mine = t.s.players[p].loyalty;
  if (typeof site === "number") {
    for (const q of t.everyone)
      if (q !== p && !t.holds(q, 1) && t.at(`p${q}`, `card:${site}`))
        out.push(`remove:p${q}@card:${site}`);
    return out;
  }
  for (const c of nations) {
    if (c === mine) continue;
    if (t.at(c, site)) out.push(`remove:${c}@${site}`);
    for (const to of neighbours[site])
      for (const border of [`${site}-${to}`, `${to}-${site}`])
        if (t.at(c, border)) out.push(`remove:${c}@${border}`);
  }
  for (const q of t.everyone) {
    if (q === p || t.s.players[q].loyalty === mine) continue;
    if (site === "kabul" && t.holds(q, 17)) continue;
    if (site === "transcaspia" && t.holds(q, 97)) continue;
    if (t.at(`p${q}`, site)) out.push(`remove:p${q}@${site}`);
  }
  return out;
}
function battleSites(t, p) {
  const out = [];
  for (const r of regions) {
    const force =
      t.at(t.s.players[p].loyalty, r) +
      (t.inForce("nationalism", p) ? t.at(`p${p}`, r) : 0);
    if (force && victims(t, p, r).length) out.push(`battle:${r}`);
  }
  for (const pl of t.s.players)
    for (const id of pl.court)
      if (t.at(`p${p}`, `card:${id}`) && victims(t, p, id).length)
        out.push(`battle:card:${id}`);
  return out;
}
const betrayals = (t, p) =>
  t.everyone.flatMap((q) =>
    t.s.players[q].court
      .filter((id) => t.at(`p${p}`, `card:${id}`))
      .filter(
        (id) =>
          card.get(id).suit !== "political" ||
          !(t.holds(q, 15) || t.holds(q, 83)),
      )
      .map((id) => `betray:${id}`),
  );

/** Everything seat p may do with a free choice of action. */
function mainChoices(t, p) {
  const { s } = t;
  const me = s.players[p];
  const out = ["end"];
  if (s.turn.actions) {
    for (const row of s.market)
      for (const { card: id } of row)
        if (id && id !== 111 && !s.turn.paid.includes(id))
          if (price(t, p, id) <= me.rupees) out.push(`buy:${id}`);
    for (const id of me.hand) out.push(`play:${id}:left`, `play:${id}:right`);
  }
  const ruled = regions.filter((r) => t.rulerOf(r) === p);
  const can = {
    tax: () => taxSources(t, p).length > 0,
    gift: () =>
      [2, 4, 6].some((g) => g <= me.rupees && !t.at(`p${p}`, `gift:${g}`)) &&
      canPlace(t, `p${p}`),
    build: () => me.rupees >= 2 && ruled.length && canPlace(t, me.loyalty),
    move: () => moves(t, p).length > 0,
    betray: () => me.rupees >= 2 && betrayals(t, p).length > 0,
    battle: () => battleSites(t, p).length > 0,
  };
  for (const id of me.court) {
    const c = card.get(id);
    const free =
      c.suit === s.favored ||
      [91, 99].includes(id) ||
      (c.suit === "military" && t.inForce("new-tactics", p));
    if (s.turn.used.includes(id) || !(free || s.turn.actions)) continue;
    for (const a of c.actions) if (can[a]()) out.push(`act:${id}:${a}`);
  }
  return out;
}

/** What each seat scores if a Dominance Check happens in this position. */
function scoring(t, final) {
  const blocks = nations.map((c) => t.inPlay(c));
  const lead = t.inForce("conflict-fatigue", null) ? 2 : 4;
  const best = Math.max(...blocks);
  const i = blocks.indexOf(best);
  const wins = blocks.every((n, j) => j === i || best - n >= lead);
  const prize = (wins ? [5, 3, 1] : [3, 1]).map((n) => (final ? n * 2 : n));
  const value = t.everyone.map((p) => {
    if (!wins) return t.inPlay(`p${p}`);
    const pl = t.s.players[p];
    if (pl.loyalty !== nations[i]) return null;
    const gifts = [2, 4, 6].filter((g) => t.at(`p${p}`, `gift:${g}`)).length;
    const each = t.inForce("embarrassment-of-riches", p)
      ? 0
      : t.inForce("koh-i-noor-recovered", p)
        ? 2
        : 1;
    const doubted = t.s.lasting.some(
      (e) => e.key === "rumor" && e.target === p,
    );
    const patriots = pl.court.filter((id) => card.get(id).patriot).length;
    return 1 + pl.prizes.length + gifts * each + (doubted ? 0 : patriots);
  });
  const points = value.map((v) => {
    if (v === null) return 0;
    const ahead = value.filter((x) => x !== null && x > v).length;
    const tied = value.filter((x) => x === v).length;
    let pot = 0;
    for (let k = ahead; k < ahead + tied; k++) pot += prize[k] ?? 0;
    return Math.floor(pot / tied);
  });
  return { points, dominant: wins ? nations[i] : null };
}

// ---------------------------------------------------------------- The game
// Each rule is told as a story: a generator that stops wherever a player has to
// choose. `yield* pick(...)` hands out the options and gets the answer back.

class GameOver extends Error {}
const suits = ["political", "intelligence", "economic", "military"];
const others = (s, p) => s.players.map((_, q) => q).filter((q) => q !== p);
const clockwise = (s, p) => s.players.map((_, i) => (p + i) % s.players.length);
const drop = (list, x) => list.splice(list.indexOf(x), 1);

function* pick(p, kind, options, { alone = false } = {}) {
  if (!options.length) return null;
  if (alone && options.length === 1) return options[0];
  return yield { p, kind, options };
}

const first = (s, who, place) =>
  Object.keys(s.pieces).find(
    (id) => id.startsWith(`${who}-`) && s.pieces[id] === place,
  );
/** Puts rupees on a market card; anywhere else they leave the game. */
function pay(s, slot, n) {
  if (!slot?.card || slot.card === 111) return;
  slot.rupees += n;
  if (!s.turn.paid.includes(slot.card)) s.turn.paid.push(slot.card);
}
/** Two rupees at a time: one on the rightmost free card of each row. */
function payForAction(s, p, cost, already = 0) {
  s.players[p].rupees -= cost;
  for (const row of s.market) {
    const cards = row.filter((x) => x.card).reverse();
    for (const slot of [0, 1, 2]
      .slice(0, cost / 2)
      .map((i) => cards[already + i]))
      pay(s, slot, 1);
  }
}

/** Where a piece comes from and goes to, or the answer from `extra`. */
function* choosePlace(s, p, kind, who, places, extra = []) {
  const alone = !extra.length;
  if (!places.length || !canPlace(table(s), who)) return { answer: null };
  let from = "supply";
  if (!first(s, who, "supply")) {
    const loose = Object.keys(s.pieces).filter(
      (id) => id.startsWith(`${who}-`) && !s.turn.placed.includes(id),
    );
    const takes = [...new Set(loose.map((id) => `take:${s.pieces[id]}`))];
    const answer = yield* pick(p, kind, [...takes, ...extra], { alone });
    if (extra.includes(answer)) return { answer };
    from = answer.slice(5);
  }
  const spots = places.map((x) => `place:${x}`);
  const answer = yield* pick(p, kind, [...spots, ...extra], { alone });
  if (extra.includes(answer)) return { answer };
  return { from, to: answer.slice(6) };
}
/** Moves a piece not yet placed this turn; a last tribe may be lost by it. */
function* setDown(s, who, from, to) {
  const id = Object.keys(s.pieces).find(
    (x) =>
      x.startsWith(`${who}-`) &&
      s.pieces[x] === from &&
      (from === "supply" || !s.turn.placed.includes(x)),
  );
  s.pieces[id] = to;
  if (!s.turn.placed.includes(id)) s.turn.placed.push(id);
  if (who.startsWith("p") && regions.includes(from))
    yield* overthrow(s, Number(who.slice(1)), from);
}
function* placeOne(s, p, kind, who, places) {
  const { to, from } = yield* choosePlace(s, p, kind, who, places);
  if (to) yield* setDown(s, who, from, to);
}

/** No tribe left in a region: its political cards go. */
function* overthrow(s, p, region) {
  if (first(s, `p${p}`, region)) return;
  for (const id of s.players[p].court.filter(
    (x) => card.get(x).suit === "political" && card.get(x).region === region,
  ))
    yield* loseCourtCard(s, id);
}
function* loseCourtCard(s, id) {
  const p = s.players.findIndex((pl) => pl.court.includes(id));
  if (p < 0) return;
  const { hand, court } = s.players[p];
  drop(court, id);
  for (const x in s.pieces)
    if (s.pieces[x] === `card:${id}`) s.pieces[x] = "supply";
  const { suit, region } = card.get(id);
  const rulesOn = court.some(
    (x) => card.get(x).suit === "political" && card.get(x).region === region,
  );
  if (suit === "political" && !rulesOn)
    for (const x in s.pieces)
      if (x.startsWith(`p${p}-`) && s.pieces[x] === region)
        s.pieces[x] = "supply";
  if (!s.leveraged.includes(id)) return;
  drop(s.leveraged, id);
  let owed = 2;
  while (owed && s.players[p].rupees) {
    s.players[p].rupees--;
    owed--;
  }
  for (; owed; owed--) {
    const answer = yield* pick(
      p,
      "debt",
      [...hand, ...court].map((x) => `discard:${x}`),
    );
    if (!answer) return;
    yield* discard(s, p, answer);
  }
}
function* discard(s, p, answer) {
  const id = Number(answer.slice(8));
  if (s.players[p].hand.includes(id)) drop(s.players[p].hand, id);
  else yield* loseCourtCard(s, id);
}

function* switchSides(s, p, side, prize) {
  const me = s.players[p];
  const changed = me.loyalty !== side;
  if (changed) {
    me.loyalty = side;
    me.prizes = [];
    for (const x in s.pieces)
      if (x.startsWith(`p${p}-`) && s.pieces[x].startsWith("gift:"))
        s.pieces[x] = "supply";
  }
  if (prize) me.prizes.push(prize);
  if (!changed) return;
  for (const id of [...me.court]) {
    const { patriot } = card.get(id);
    if (patriot && patriot !== side) yield* loseCourtCard(s, id);
  }
}

/** True once the way is clear: paid, waived, or skipped by an event. */
function* bribe(s, p, owed, keep, what) {
  if (!owed) return true;
  const { to, amount } = owed;
  const me = s.players[p];
  for (;;) {
    const spare = me.rupees - keep;
    const options = ["cancel"];
    if (spare >= amount) options.push("pay");
    if (table(s).inForce("courtly-manners", p)) options.push("skip");
    for (let n = (s.turn.refused[what] ?? -1) + 1; n < amount; n++)
      if (n <= spare) options.push(`offer:${n}`);
    const answer = yield* pick(p, "bribe", options);
    if (answer === "cancel") return false;
    if (answer === "skip") return true;
    const offer = answer === "pay" ? amount : Number(answer.slice(6));
    if (answer !== "pay") {
      const reply = yield* pick(to, "bribeOffer", ["accept", "refuse"]);
      if (reply === "refuse") {
        s.turn.refused[what] = offer;
        continue;
      }
    }
    me.rupees -= offer;
    s.players[to].rupees += offer;
    return true;
  }
}

function* playCard(s, p, id, side) {
  const c = card.get(id);
  const me = s.players[p];
  if (!(yield* bribe(s, p, playBribe(table(s), p, id), 0, `${id}:play`)))
    return;
  s.turn.actions--;
  drop(me.hand, id);
  me.court.splice(side === "left" ? 0 : me.court.length, 0, id);
  if (c.patriot) yield* switchSides(s, p, c.patriot);
  for (const icon of c.impactIcons) {
    if (!me.court.includes(id)) return;
    if (icon === "leverage") {
      me.rupees += 2;
      s.leveraged.push(id);
    } else if (icon.startsWith("favored-")) favor(s, icon.slice(8));
    else if (icon === "army")
      yield* placeOne(s, p, "place", me.loyalty, [c.region]);
    else if (icon === "road")
      yield* placeOne(s, p, "place", me.loyalty, bordersAround(c.region));
    else if (icon === "tribe")
      yield* placeOne(s, p, "place", `p${p}`, [c.region]);
    else yield* placeOne(s, p, "place", `p${p}`, courtCards(s, c.region));
  }
}
const favor = (s, suit) => {
  if (!table(s).inForce("pashtunwali-values", null)) s.favored = suit;
};
const borderNames = [
  ["persia", "transcaspia"],
  ["persia", "herat"],
  ["transcaspia", "herat"],
  ["transcaspia", "kabul"],
  ["herat", "kabul"],
  ["herat", "kandahar"],
  ["kabul", "kandahar"],
  ["kabul", "punjab"],
  ["kandahar", "punjab"],
];
const bordersAround = (region) =>
  borderNames.filter((b) => b.includes(region)).map((b) => b.join("-"));
const courtCards = (s, region) =>
  s.players
    .flatMap((pl) => pl.court)
    .filter((id) => card.get(id).region === region)
    .map((id) => `card:${id}`);
const buildSites = (s, p) => {
  const mine = regions.filter((r) => table(s).rulerOf(r) === p);
  return [...new Set([...mine, ...mine.flatMap(bordersAround)])];
};

const actions = {
  *tax(s, p, rank) {
    for (let left = rank; left; left--) {
      const options = taxSources(table(s), p);
      if (!options.length) return;
      const answer = yield* pick(p, "tax", [...options, "done"]);
      if (answer === "done") return;
      const [, kind, id] = answer.split(":");
      if (kind === "player") s.players[id].rupees--;
      else s.market.flat().find((x) => x.card === Number(id)).rupees--;
      s.players[p].rupees++;
    }
  },
  *gift(s, p) {
    const options = [2, 4, 6].filter(
      (g) => g <= s.players[p].rupees && !first(s, `p${p}`, `gift:${g}`),
    );
    const answer = yield* pick(
      p,
      "gift",
      options.map((g) => `gift:${g}`),
    );
    const to = yield* choosePlace(s, p, "gift", `p${p}`, [answer]);
    payForAction(s, p, Number(answer.slice(5)));
    yield* setDown(s, `p${p}`, to.from, to.to);
  },
  *build(s, p) {
    const me = s.players[p];
    let paid = 0;
    let free = 0;
    while (free || (paid < 3 && me.rupees >= 2)) {
      const sites = buildSites(s, p);
      const to = yield* choosePlace(s, p, "build", me.loyalty, sites, ["done"]);
      if (!to.to) break;
      if (free) free--;
      else {
        payForAction(s, p, 2, paid);
        paid++;
        if (table(s).inForce("nation-building", p)) free++;
      }
      yield* setDown(s, me.loyalty, to.from, to.to);
    }
    if (paid && me.court.includes(78))
      yield* placeOne(s, p, "infrastructure", me.loyalty, buildSites(s, p));
  },
  *move(s, p, rank) {
    for (let left = rank; left; left--) {
      const options = moves(table(s), p);
      if (!options.length) return;
      const answer = yield* pick(p, "move", [...options, "done"]);
      if (answer === "done") return;
      const [, kind, from, to] = /^move:(\w+):(.+)>(.+)$/.exec(answer);
      const who = kind === "army" ? s.players[p].loyalty : `p${p}`;
      s.pieces[first(s, who, from)] = to;
      if (kind === "tribe") yield* overthrow(s, p, from);
    }
  },
  *betray(s, p) {
    const answer = yield* pick(p, "betray", betrayals(table(s), p));
    const id = Number(answer.slice(7));
    payForAction(s, p, 2);
    yield* loseCourtCard(s, id);
    const { prize } = card.get(id);
    if (!prize) return;
    if ((yield* pick(p, "prize", ["accept", "refuse"])) === "accept")
      yield* switchSides(s, p, prize, id);
  },
  *battle(s, p, rank) {
    const site = (yield* pick(p, "battle", battleSites(table(s), p))).slice(7);
    const onCard = site.startsWith("card:");
    const t = table(s);
    const force =
      (onCard || t.inForce("nationalism", p) ? t.at(`p${p}`, site) : 0) +
      (onCard ? 0 : t.at(s.players[p].loyalty, site));
    const hit = [];
    for (let left = Math.min(rank, force); left; left--) {
      const where = onCard ? Number(site.slice(5)) : site;
      const options = victims(table(s), p, where);
      if (!options.length) break;
      const answer = yield* pick(p, "battleRemove", [...options, "done"]);
      if (answer === "done") break;
      const [who, place] = answer.slice(7).split("@");
      s.pieces[first(s, who, place)] = "supply";
      hit.push(who);
    }
    for (const q of clockwise(s, p)) {
      const lost = hit.filter((who) => who === `p${q}`).length;
      if (!onCard && lost) yield* overthrow(s, q, site);
      if (!onCard) continue;
      const homes = [41, 72].filter((id) => s.players[q].court.includes(id));
      for (let i = 0; i < lost && homes.length; i++) {
        const answer = yield* pick(q, "safeHouse", [
          ...homes.map((id) => `place:card:${id}`),
          "decline",
        ]);
        if (answer !== "decline")
          s.pieces[first(s, `p${q}`, "supply")] = answer.slice(6);
      }
    }
  },
};
function* useCard(s, p, id, action) {
  const c = card.get(id);
  const gifts = [2, 4, 6].filter((g) => !first(s, `p${p}`, `gift:${g}`));
  const cost = { gift: gifts[0], build: 2, betray: 2 }[action] ?? 0;
  const owed = hostageBribe(table(s), p, id);
  if (!(yield* bribe(s, p, owed, cost, `${id}:${action}`))) return;
  s.turn.used.push(id);
  const bonus =
    c.suit === s.favored ||
    id === 91 ||
    id === 99 ||
    (c.suit === "military" && table(s).inForce("new-tactics", p));
  if (!bonus) s.turn.actions--;
  yield* actions[action](s, p, c.rank);
}

function* buy(s, p, id) {
  const cost = price(table(s), p, id);
  const row = s.market.findIndex((r) => r.some((x) => x.card === id));
  const col = s.market[row].findIndex((x) => x.card === id);
  s.turn.actions--;
  s.players[p].rupees -= cost;
  if (cost)
    for (let i = 0; i < col; i++) {
      const slot = s.market[row][i];
      pay(s, slot.card ? slot : s.market[1 - row][i], cost / col);
    }
  const slot = s.market[row][col];
  s.players[p].rupees += slot.rupees;
  Object.assign(slot, { card: null, rupees: 0 });
  if (card.has(id)) s.players[p].hand.push(id);
  else yield* bought(s, p, id);
}

// ---- Events: the bottom half when bought, the top half when discarded
const remember = (s, id, key, p = null, target) =>
  s.lasting.push({ key, card: id, p, ...(target >= 0 ? { target } : {}) });
function* riot(s, region) {
  const hurt = clockwise(s, s.turn.p).filter((p) => first(s, `p${p}`, region));
  for (const id in s.pieces)
    if (s.pieces[id] === region) s.pieces[id] = "supply";
  for (const p of hurt) yield* overthrow(s, p, region);
}
function* bought(s, p, id) {
  if (checks.includes(id)) yield* dominanceCheck(s);
  if (id === 105) remember(s, id, "new-tactics", p);
  if (id === 106) remember(s, id, "koh-i-noor-recovered", p);
  if (id === 107) remember(s, id, "courtly-manners", p);
  if (id === 108) {
    const names = others(s, p).map((q) => `rumor:${q}`);
    const answer = yield* pick(p, "rumor", names);
    remember(s, id, "rumor", p, Number(answer.slice(6)));
  }
  if (id === 109) remember(s, id, "conflict-fatigue");
  if (id === 110) remember(s, id, "nationalism", p);
  if (id === 112) remember(s, id, "nation-building", p);
  if (id === 113) s.players[p].rupees += 3;
  if (id === 114) {
    const names = others(s, p).map((q) => `swap:${q}`);
    const q = Number((yield* pick(p, "swapHands", names)).slice(5));
    const mine = s.players[p].hand;
    s.players[p].hand = s.players[q].hand;
    s.players[q].hand = mine;
  }
  if (id === 115) {
    const answer = yield* pick(
      p,
      "pashtunwali",
      suits.map((x) => `suit:${x}`),
    );
    s.favored = answer.slice(5);
    remember(s, id, "pashtunwali-values");
  }
  if (id === 116) {
    const answer = yield* pick(
      p,
      "rebuke",
      regions.map((r) => `region:${r}`),
    );
    yield* riot(s, answer.slice(7));
  }
}
function* discarded(s, id) {
  if (checks.includes(id)) yield* dominanceCheck(s);
  if (id === 105) favor(s, "military");
  if (id === 106) remember(s, id, "embarrassment-of-riches");
  if (id === 107) remember(s, id, "disregard-for-customs");
  if (id === 108) for (const pl of s.players) pl.prizes = [];
  if (id === 109) yield* riot(s, "punjab");
  if (id === 110) yield* riot(s, "herat");
  if (id === 112) yield* riot(s, "kabul");
  if (id === 113) yield* riot(s, "persia");
  if (id === 114)
    for (const p of clockwise(s, s.turn.p)) {
      const answer = yield* pick(
        p,
        "confidenceFailure",
        s.players[p].hand.map((x) => `discard:${x}`),
      );
      if (answer) yield* discard(s, p, answer);
    }
  if (id === 115) favor(s, "intelligence");
  if (id === 116) favor(s, "political");
}

function* dominanceCheck(s) {
  const ahead = [...s.deck, ...s.market.flat().map((x) => x.card)];
  const final = !ahead.some((id) => checks.includes(id));
  const { points, dominant } = scoring(table(s), final);
  points.forEach((n, p) => (s.players[p].vp += n));
  if (dominant)
    for (const id in s.pieces) if (!id.startsWith("p")) s.pieces[id] = "supply";
  const vp = s.players.map((pl) => pl.vp).sort((a, b) => b - a);
  if (final || vp[0] >= vp[1] + 4) throw new GameOver();
  s.lasting = [];
  const prince = s.players.findIndex((pl) => pl.court.includes(3));
  if (prince >= 0)
    for (let i = 0; i < 2; i++)
      yield* placeOne(s, prince, "place", "afghan", ["kabul"]);
}

// ---- A turn
function* cleanUp(s, p) {
  const { hand, court } = s.players[p];
  while (court.length > 3 + table(s).starsOf(p, "political"))
    yield* discard(
      s,
      p,
      yield* pick(
        p,
        "trimCourt",
        court.map((x) => `discard:${x}`),
      ),
    );
  while (hand.length > 2 + table(s).starsOf(p, "intelligence"))
    yield* discard(
      s,
      p,
      yield* pick(
        p,
        "trimHand",
        hand.map((x) => `discard:${x}`),
      ),
    );
  for (;;) {
    const slot = [s.market[0][0], s.market[1][0]].find((x) =>
      event.has(x.card),
    );
    if (!slot) break;
    const id = slot.card;
    slot.card = null;
    yield* discarded(s, id);
  }
  while (yield* refill(s));
}
/** Slides and fills the market. True when Instability cut it short. */
function* refill(s) {
  const burn = () => {
    for (const x of s.market.flat()) if (x.card === 111) x.rupees = 0;
  };
  for (const row of s.market)
    for (let to = 0; to < 6; to++) {
      if (row[to].card) continue;
      const from = row.findIndex((x, i) => i > to && x.card);
      if (from < 0) break;
      row[to].card = row[from].card;
      row[to].rupees += row[from].rupees;
      Object.assign(row[from], { card: null, rupees: 0 });
    }
  burn();
  for (let col = 0; col < 6; col++)
    for (const row of s.market) {
      if (row[col].card || !s.deck.length) continue;
      row[col].card = s.deck.shift();
      burn();
      const seen = s.market.flat().filter((x) => checks.includes(x.card));
      if (seen.length < 2) continue;
      for (const x of seen) x.card = null;
      yield* dominanceCheck(s);
      return true;
    }
  return false;
}
function* turn(s, p) {
  Object.assign(s.turn, {
    p,
    actions: 2,
    used: [],
    paid: [],
    placed: [],
    refused: {},
  });
  for (const id of s.players[p].court.filter((x) => x === 43 || x === 54)) {
    // An ability works only while its card is in the court.
    if (!s.players[p].court.includes(id)) continue;
    const bare = courtCards(s, id === 43 ? "kandahar" : "herat").filter(
      (place) => !Object.values(s.pieces).includes(place),
    );
    const to = yield* choosePlace(s, p, "blackmail", `p${p}`, bare, [
      "decline",
    ]);
    if (to.to) yield* setDown(s, `p${p}`, to.from, to.to);
  }
  for (;;) {
    const answer = yield* pick(p, "main", mainChoices(table(s), p));
    if (answer === "end") break;
    const [verb, id, how] = answer.split(":");
    if (verb === "buy") yield* buy(s, p, Number(id));
    if (verb === "play") yield* playCard(s, p, Number(id), how);
    if (verb === "act") yield* useCard(s, p, Number(id), how);
  }
  yield* cleanUp(s, p);
}
/** Plays `s` from its setup to the end, and returns the winners. */
export function* game(s) {
  try {
    let p;
    for (const t of s.pending.filter((x) => x.type === "loyalty")) {
      p = t.p;
      const options = nations.map((c) => `loyalty:${c}`);
      const answer = yield* pick(p, "loyalty", options);
      s.players[p].loyalty = answer.slice(8);
    }
    for (; ; p = (p + 1) % s.players.length) yield* turn(s, p);
  } catch (error) {
    if (!(error instanceof GameOver)) throw error;
    const rank = s.players.map((pl, p) => [
      pl.vp,
      table(s).starsOf(p, "military"),
      pl.rupees,
    ]);
    const better = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
    return s.players
      .map((_, p) => p)
      .filter((p) => rank.every((r) => better(rank[p], r) >= 0));
  }
}
