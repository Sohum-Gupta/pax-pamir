// A second opinion on the rules. This file works out what a player may do on
// its own, straight from the saved position and the card list, and compares
// that with what the engine offers. It shares no rule code with the engine on
// purpose: do not import state.js, abilities.js or events.js here, or a mistake
// in one of them would be repeated instead of caught.
import assert from "node:assert/strict";
import { test } from "node:test";
import catalogue from "../data/cards.json" with { type: "json" };
import { playOut, seeded } from "../game/autoplay.js";
import { createGame, decision } from "../game/engine.js";

const GAMES = Number(process.env.GAMES ?? 6);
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
function table(s) {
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

function price(t, p, id) {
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

function playBribe(t, p, id) {
  if (t.inForce("disregard-for-customs", p) || t.holds(p, 42)) return null;
  const ruler = t.rulerOf(card.get(id).region);
  if (ruler === null || ruler === p) return null;
  return { to: ruler, amount: t.at(`p${ruler}`, card.get(id).region) };
}
function hostageBribe(t, p, id) {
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
  return value.map((v) => {
    if (v === null) return 0;
    const ahead = value.filter((x) => x !== null && x > v).length;
    const tied = value.filter((x) => x === v).length;
    let pot = 0;
    for (let k = ahead; k < ahead + tied; k++) pot += prize[k] ?? 0;
    return Math.floor(pot / tied);
  });
}

const sorted = (xs) => [...xs].sort();
const without = (ids) => ids.filter((id) => id !== "done");
const seen = {};
function compare(s) {
  const t = table(s);
  const task = s.pending[0];
  const { p } = task;
  const offered = decision(s, p).choices;
  const ids = offered.map((c) => c.id);
  const agree = (mine, what) => {
    seen[what] = (seen[what] ?? 0) + 1;
    assert.deepEqual(sorted(without(ids)), sorted(mine), what);
  };
  if (task.type === "main") {
    agree(mainChoices(t, p), "main");
    for (const c of offered) {
      if (c.id.startsWith("buy:")) assert.equal(c.cost, price(t, p, c.card));
      if (c.id.startsWith("play:"))
        assert.deepEqual(c.bribe, playBribe(t, p, c.card));
      if (c.id.startsWith("act:"))
        assert.deepEqual(c.bribe, hostageBribe(t, p, c.card));
    }
  }
  if (task.type === "tax") agree(taxSources(t, p), "tax");
  if (task.type === "move") agree(moves(t, p), "move");
  if (task.type === "betray") agree(betrayals(t, p), "betray");
  if (task.type === "battle") agree(battleSites(t, p), "battle");
  if (task.type === "battleRemove" && task.left) {
    const { site } = task;
    const where = site.startsWith("card:") ? Number(site.slice(5)) : site;
    agree(victims(t, p, where), "battleRemove");
  }
}

/** A check bought from the market scores the position it was bought in. */
function compareCheck(before, id, after) {
  if (!checks.some((c) => id === `buy:${c}`)) return;
  const scored = after.log.slice(before.log.length).find((l) => l.check);
  const left = [...before.deck, ...before.market.flat().map((x) => x.card)];
  const final = left.filter((c) => checks.includes(c)).length === 1;
  assert.equal(scored.check.final, final);
  assert.deepEqual(scored.check.points, scoring(table(before), final));
  seen.check = (seen.check ?? 0) + 1;
}

/** Money: what an action moves is exactly what left the player. */
function compareMoney(before, id, after) {
  if (!id.startsWith("buy:")) return;
  const p = before.pending[0].p;
  const bought = Number(id.slice(4));
  if (event.has(bought)) return;
  const cost = price(table(before), p, bought);
  const row = before.market.find((r) => r.some((x) => x.card === bought));
  const other = before.market.find((r) => r !== row);
  const col = row.findIndex((x) => x.card === bought);
  const each = col ? cost / col : 0;
  assert.equal(
    after.players[p].rupees,
    before.players[p].rupees - cost + row[col].rupees,
  );
  for (let i = 0; i < col; i++) {
    const payee = row[i].card ? row[i] : other[i];
    if (!payee.card || payee.card === 111) continue;
    const now = after.market.flat().find((x) => x.card === payee.card);
    const was = before.market.flat().find((x) => x.card === payee.card);
    // A gap in this row and the card beside it can both send money there.
    assert.ok(now.rupees >= was.rupees + each);
  }
  assert.ok(after.players[p].hand.includes(bought));
}

for (let players = 2; players <= 5; players++)
  for (const spyTrack of ["rulebook", "online"])
    test(`a second reading of the rules agrees, ${players} players, ${spyTrack}`, () => {
      for (let seed = 1; seed <= GAMES; seed++)
        playOut(
          createGame(
            ["A", "B", "C", "D", "E"].slice(0, players),
            { spyTrack },
            seed,
          ),
          seeded(seed * 31 + players),
          (before, id, after) => {
            try {
              compare(before);
              compareCheck(before, id, after);
              compareMoney(before, id, after);
            } catch (error) {
              error.message = `seed ${seed}, before ${id}: ${error.message}`;
              throw error;
            }
          },
        );
    });

test("every comparison was reached", () => {
  for (const what of [
    "main",
    "tax",
    "move",
    "betray",
    "battle",
    "battleRemove",
    "check",
  ])
    assert.ok(seen[what] > 5, `${what}: ${seen[what] ?? 0}`);
});
