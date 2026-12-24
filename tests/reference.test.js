// Plays the engine and a second, separately written game (reference.js) side by
// side. After every choice both must be waiting for the same player, offer the
// same options at the same price, and show the same table.
import assert from "node:assert/strict";
import { test } from "node:test";
import { randomChoice, seeded } from "../game/autoplay.js";
import { CARDS } from "../game/data.js";
import { actorOf, createGame, decision, transition } from "../game/engine.js";
import { game, hostageBribe, playBribe, price, table } from "./reference.js";

const GAMES = Number(process.env.GAMES ?? 6);
const NAMES = ["A", "B", "C", "D", "E"];

/** What is on the table, in a form that can be compared. */
const view = (s) => ({
  players: s.players.map(({ loyalty, rupees, vp, hand, court, prizes }) => ({
    loyalty,
    rupees,
    vp,
    hand,
    court,
    prizes,
  })),
  pieces: s.pieces,
  market: s.market,
  deck: s.deck.length,
  favored: s.favored,
  lasting: s.lasting.map((e) => `${e.key} ${e.card} ${e.p} ${e.target}`).sort(),
  leveraged: [...s.leveraged].sort(),
  turn: {
    ...s.turn,
    used: [...s.turn.used].sort(),
    paid: [...s.turn.paid].sort(),
    placed: [...s.turn.placed].sort(),
  },
});

const seen = {};
const count = (what) => (seen[what] = (seen[what] ?? 0) + 1);

function sideBySide(s, rng) {
  const mine = structuredClone(s);
  const story = game(mine);
  let step = story.next();
  for (let i = 0; s.phase !== "over"; i++) {
    assert.ok(i < 20000, "the game did not end");
    assert.ok(!step.done, "only the engine plays on");
    const { p, kind, options } = step.value;
    const p2 = actorOf(s);
    const { type, choices } = decision(s, p2);
    assert.deepEqual([type, p2], [kind, p]);
    assert.deepEqual(choices.map((c) => c.id).sort(), [...options].sort());
    assert.deepEqual(view(s), view(mine), `before ${kind}`);
    if (kind === "main") {
      const t = table(mine);
      for (const c of choices) {
        if (c.id.startsWith("buy:")) assert.equal(c.cost, price(t, p, c.card));
        if (c.id.startsWith("play:"))
          assert.deepEqual(c.bribe, playBribe(t, p, c.card));
        if (c.id.startsWith("act:"))
          assert.deepEqual(c.bribe, hostageBribe(t, p, c.card));
      }
    }
    const set = kind === "loyalty" && s.players[p].loyalty;
    const id = set ? `loyalty:${set}` : randomChoice(s, rng);
    count(kind);
    if (id.startsWith("take:")) count("take");
    if (id.startsWith("buy:") && CARDS[id.slice(4)].event)
      count(`bought ${id.slice(4)}`);
    const before = s.log.length;
    s = transition(s, p, id);
    for (const { text, card } of s.log.slice(before))
      if (/ is discarded from the market/.test(text)) count(`dropped ${card}`);
    try {
      step = story.next(id);
    } catch (error) {
      error.message = `after ${id}: ${error.message}`;
      throw error;
    }
  }
  assert.ok(step.done, "only the engine has ended the game");
  assert.deepEqual(s.players, mine.players);
  assert.deepEqual(s.result.winners, step.value);
}

/**
 * A position made to be awkward: every seat holds and has played cards with
 * special abilities, all the events are in the deck, and most pieces are already
 * out, so that supplies run dry.
 */
function crowded(players, options, seed) {
  const s = createGame(NAMES.slice(0, players), options, seed);
  const rng = seeded(seed * 7919 + players);
  const pickFrom = (list) => list[Math.floor(rng() * list.length)];
  const mix = (list) => {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  };
  const all = Object.values(CARDS);
  const special = mix(
    all.filter((c) => c.ability || c.impactIcons?.includes("leverage")),
  ).map((c) => c.id);
  const plain = mix(all.filter((c) => !c.event)).map((c) => c.id);
  const court = [...new Set([...special, ...plain])];
  for (const pl of s.players) {
    pl.loyalty = pickFrom(["afghan", "british", "russian"]);
    pl.hand = court.splice(0, 3);
    while (pl.court.length < 4) {
      const i = court.findIndex(
        (id) => !CARDS[id].patriot || CARDS[id].patriot === pl.loyalty,
      );
      pl.court.push(...court.splice(i, 1));
    }
    s.leveraged.push(
      ...pl.court.filter((id) => CARDS[id].impactIcons.includes("leverage")),
    );
  }
  for (const slot of s.market.flat()) slot.card = court.shift();
  const events = all.filter((c) => c.event).map((c) => c.id);
  s.deck = mix([...court.splice(0, 30), ...events]);
  s.unused = court;
  const places = [
    ...["persia", "transcaspia", "herat", "kabul", "kandahar", "punjab"],
    ...["persia-herat", "herat-kabul", "kabul-kandahar", "kabul-punjab"],
    ...["transcaspia-kabul", "kandahar-punjab"],
  ];
  const cards = s.players.flatMap((pl) => pl.court).map((id) => `card:${id}`);
  for (const id of Object.keys(s.pieces)) {
    if (rng() < 0.2) continue;
    s.pieces[id] = !id.startsWith("p")
      ? pickFrom(places)
      : pickFrom([...places.slice(0, 6), ...cards]);
  }
  // Seat 0 confirms its loyalty, and then its turn starts as usual.
  s.pending = s.pending.filter((t) => t.type === "startTurn");
  s.pending[0].p = 0;
  s.pending.unshift({ type: "loyalty", p: 0 });
  return s;
}

const run = (seed, play) => {
  try {
    play();
  } catch (error) {
    error.message = `seed ${seed}: ${error.message}`;
    throw error;
  }
};
for (let players = 2; players <= 5; players++)
  for (const spyTrack of ["rulebook", "online"]) {
    const names = NAMES.slice(0, players);
    test(`two readings of the rules agree, ${players} players, ${spyTrack}`, () => {
      for (let seed = 1; seed <= GAMES; seed++)
        run(seed, () =>
          sideBySide(
            createGame(names, { spyTrack }, seed),
            seeded(seed * 31 + players),
          ),
        );
    });
    test(`they agree in crowded positions, ${players} players, ${spyTrack}`, () => {
      for (let seed = 1; seed <= GAMES * 2; seed++)
        run(seed, () => {
          const s = crowded(players, { spyTrack }, seed);
          sideBySide(s, seeded(seed * 37 + players));
        });
    });
  }

test("every kind of decision and every event came up", () => {
  if (process.env.SEEN) console.log(seen);
  for (const what of [
    ...["main", "bribe", "bribeOffer", "place", "take", "tax", "gift", "build"],
    ...["infrastructure", "move", "betray", "prize", "battle", "battleRemove"],
    ...["safeHouse", "blackmail", "debt", "trimCourt", "trimHand", "rumor"],
    ...["swapHands", "pashtunwali", "rebuke", "confidenceFailure"],
  ])
    assert.ok(seen[what] > 5, `${what}: ${seen[what] ?? 0}`);
  for (let id = 101; id <= 116; id++) {
    if (id !== 111) assert.ok(seen[`bought ${id}`], `${id} never bought`);
    assert.ok(seen[`dropped ${id}`], `${id} never discarded`);
  }
});
