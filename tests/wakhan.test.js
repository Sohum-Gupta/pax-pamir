// Wakhan, the automated opponent: rulebook pages 16 to 18.
import test from "node:test";
import { WAKHAN_CARDS } from "../data/wakhan.js";
import { title } from "../game/data.js";
import {
  actorOf,
  createGame,
  decision,
  preview,
  transition,
} from "../game/engine.js";
import { imagine } from "../game/guess.js";
import { assertInvariants } from "../game/invariants.js";
import { pickMove } from "../game/policy.js";
import {
  aiArrows,
  influence,
  loyaltyOf,
  rulerOf,
  rules,
} from "../game/state.js";
import { viewFor } from "../game/view.js";
import {
  act,
  assert,
  at,
  deck,
  ids,
  leverage,
  market,
  put,
  story,
  table,
} from "./helpers.js";

const W = 1;
/**
 * Ana, Wakhan and maybe Ben, with Wakhan about to act. `card` is the one she
 * drew, and `next` the one whose back shows.
 */
function hers(
  wakhan = {},
  { card = 1, next = 2, ana = { loyalty: "russian" }, ben, ...rest } = {},
) {
  const s = table([ana, wakhan, ...(ben ? [ben] : [])], {
    turn: W,
    ...rest,
    options: { wakhan: W },
  });
  s.players[W].loyalty = null;
  s.pending = [{ type: "wakhan", p: W, next: 0, bonus: false }];
  s.wakhan.seen = [card];
  s.wakhan.deck = [
    next,
    ...WAKHAN_CARDS.map((c) => c.id).filter((id) => id !== card && id !== next),
  ];
  return s;
}
const step = (s) => {
  const { choices } = decision(s, W);
  assert.equal(choices.length, 1, "she never has a choice");
  return choices[0];
};
/** Takes her next step, after checking which it is. */
const does = (s, id) => {
  assert.equal(step(s).id, id);
  return act(s, id);
};
/** An empty market, so that a test can say what is for sale. */
function shop(s, ...slots) {
  for (const [row, line] of s.market.entries())
    line.forEach((_, col) => market(s, row, col, null));
  for (const [row, col, id, money] of slots) market(s, row, col, id, money);
  return s;
}
const court = (s, p = W) => s.players[p].court;

test("her 24 cards are those the publisher printed", () => {
  // Read off the fronts and backs of the print-and-play file, in its order:
  // loyalties | regions | red arrow | black arrow | first row | first column.
  const printed = `
    RAB|Tr Kab Kan Pe He Pu|2|3|top|3
    ABR|Pe Pu Kan He Tr Kab|1|2|bottom|4
    BRA|Pu Pe He Kan Tr Kab|2|4|top|2
    RAB|Kan Kab He Pu Tr Pe|1|5|top|1
    BAR|Pe Kan He Tr Kab Pu|1|2|top|4
    BRA|He Pe Tr Kab Pu Kan|1|1|top|5
    ARB|Pu Tr Kab Pe Kan He|2|5|bottom|1
    BRA|Tr Pe Pu Kan He Kab|2|5|bottom|1
    RBA|Kab Pu Kan Pe He Tr|2|6|top|0
    ABR|Pe Kan Kab He Pu Tr|2|1|bottom|5
    ARB|Pu Pe He Kan Kab Tr|2|1|top|5
    BAR|Kan He Pe Kab Tr Pu|2|5|top|1
    ABR|He Kab Tr Pu Pe Kan|1|3|top|3
    ARB|Kab Tr Pe Pu Kan He|1|4|bottom|2
    RBA|Tr Kab Pu Pe He Kan|2|3|bottom|3
    ARB|Pu Tr Pe Kan Kab He|1|6|top|0
    RBA|Tr Kan Pe He Pu Kab|1|1|bottom|5
    RBA|Kab Pu Kan He Pe Tr|1|4|top|2
    RAB|Kan He Pu Tr Kab Pe|1|3|bottom|3
    RAB|Kan He Kab Tr Pe Pu|2|2|bottom|2
    BAR|He Kan Tr Kab Pu Pe|1|6|bottom|0
    BAR|Kab He Pu Tr Pe Kan|2|6|bottom|0
    BRA|He Pu Tr Kab Kan Pe|2|4|bottom|2
    ABR|Pe Tr Kab Pu Kan He|2|2|top|4`;
  const short = (r) => title(r).slice(0, r.startsWith("k") ? 3 : 2);
  assert.deepEqual(
    WAKHAN_CARDS.map((c) =>
      [
        c.loyalties.map((x) => x[0].toUpperCase()).join(""),
        c.regions.map(short).join(" "),
        c.red + 1,
        c.black + 1,
        c.rows[0],
        c.columns[0],
      ].join("|"),
    ),
    printed.trim().split(/\n\s*/),
  );
  for (const [i, c] of WAKHAN_CARDS.entries()) {
    assert.equal(c.id, i + 1);
    assert.equal(c.actions[2], "radicalize");
    assert.deepEqual([...c.rows].sort(), ["bottom", "top"]);
    assert.ok(c.columns.every((x, j) => x === (c.columns[0] + j) % 6));
  }
});

test("she takes the first turn, and the player after her chooses a loyalty last", () => {
  for (const n of [2, 3])
    for (let wakhan = 0; wakhan < n; wakhan++) {
      let s = createGame(["A", "B", "C"].slice(0, n), { wakhan }, 5);
      const chose = [];
      while (s.pending[0].type === "loyalty") {
        chose.push(actorOf(s));
        s = act(s, ids(s)[0]);
      }
      assert.equal(chose.length, n - 1);
      assert.equal(chose.at(-1), (wakhan + 1) % n);
      assert.equal(actorOf(s), wakhan);
      assert.equal(s.players[wakhan].loyalty, null);
      assert.equal(s.wakhan.seen.length, 1);
      assert.equal(s.wakhan.deck.length, 23);
    }
  assert.throws(() => createGame(["A", "B"], { wakhan: 2 }, 1));
  assert.throws(() => createGame(["A", "B", "C", "D"], { wakhan: 0 }, 1));
  assert.equal(createGame(["A", "B"], {}, 1).wakhan, undefined);
});

test("the last card of her deck is never used: all are shuffled first", () => {
  let s = hers({}, { card: 1, next: 2 });
  s.wakhan.seen = WAKHAN_CARDS.map((c) => c.id).filter((id) => id !== 7);
  s.wakhan.deck = [7];
  shop(s);
  s = act(s, "end", "end");
  assert.equal(actorOf(s), W);
  assert.equal(s.wakhan.seen.length, 1);
  assert.equal(s.wakhan.deck.length, 23);
});

test("she leans to the leftmost coalition that nobody else serves", () => {
  // Card 1: Russian, Afghan, British.
  const lean = (ana, ben) =>
    loyaltyOf(
      hers({}, { ana: { loyalty: ana }, ben: ben && { loyalty: ben } }),
      W,
    );
  assert.equal(lean("british"), "russian");
  assert.equal(lean("russian"), "afghan");
  assert.equal(lean("russian", "afghan"), "british");
});

test("she rules with her tribes and the largest army of one coalition", () => {
  const s = hers();
  put(s, W, "kabul");
  put(s, "british", "kabul", 2);
  put(s, "afghan", "kabul", 1);
  put(s, 0, "kabul", 1);
  put(s, "russian", "kabul", 1);
  assert.equal(rulerOf(s, "kabul"), W, "3 against 2");
  put(s, 0, "kabul", 1);
  assert.equal(rulerOf(s, "kabul"), null, "3 against 3");
});

test("only patriots and prizes of the dominant coalition count for her", () => {
  // Patriots: 3 Afghan, 19 British. Prizes: 1 Russian, 5 Afghan.
  const s = hers({ court: [3, 19], prizes: [1, 5] });
  put(s, W, "gift:2");
  assert.equal(influence(s, W, "afghan"), 4);
  assert.equal(influence(s, W, "british"), 3);
  assert.equal(influence(s, W, "russian"), 3);
  put(s, "british", "kabul", 4);
  assert.equal(influence(s, W), 3);
});

test("a Dominance Check scores her as loyal to any coalition", () => {
  const s = hers({ court: [19], rupees: 6 }, { card: 1 });
  put(s, "british", "kabul", 4);
  shop(s, [0, 0, 101]);
  const after = does(s, "wakhan:buy:101");
  assert.deepEqual(
    after.players.map((pl) => pl.vp),
    [0, 5],
  );
});

test("her ambition: the check only when it gives her the most points", () => {
  const s = hers({ rupees: 6 }, { card: 7 });
  shop(s, [0, 0, 101], [1, 0, 9]);
  put(s, 0, "gift:2");
  put(s, 0, "gift:4");
  // Nobody dominates, and Ana has two gifts in play against nothing.
  assert.equal(step(s).id, "wakhan:buy:9");
  put(s, W, "herat");
  put(s, W, "gift:2");
  put(s, W, "gift:4");
  assert.equal(step(s).id, "wakhan:buy:101");
});

test("she works down her card and starts again at the top", () => {
  // Card 1: tax, military if favored, radicalize.
  let s = hers({ court: [16], rupees: 2 }, { card: 1, next: 2 });
  shop(s, [0, 0, 9], [0, 1, 30, 2], [0, 2, 8]);
  s = does(s, "wakhan:16:tax");
  assert.equal(s.players[W].rupees, 3);
  // The top row's leftmost card, by the back of card 2.
  assert.deepEqual(aiArrows(s), { row: 0, column: 0 });
  s = does(s, "wakhan:buy:9");
  assert.deepEqual(court(s), [9, 16], "the red arrow points to the top: left");
  assert.equal(s.turn.actions, 0);
  assert.equal(step(s).id, "end");
});

test("she uses her favored cards last, from the left, as bonus actions", () => {
  let s = hers(
    { court: [28, 9], rupees: 8 },
    { card: 23, favored: "economic" },
  );
  shop(s, [0, 1, 63, 3], [1, 5, 9, 2]);
  // Card 23 lists nothing she can do but buying.
  s = does(s, "wakhan:buy:63");
  s = does(s, "wakhan:28:tax");
  assert.equal(s.turn.actions, 1);
});

test("the arrows pick a card, or the next to its left, or the other row", () => {
  // Card 1 points at the lower row of card 5's back, and at its number 0.
  const start = () => hers({ rupees: 9 }, { card: 3, next: 5 });
  // Card 3: red 1, black 3. Card 5: top, bottom and 4 5 0 1 2 3.
  assert.deepEqual(aiArrows(start()), { row: 1, column: 1 });
  let s = shop(start(), [1, 1, 9], [1, 0, 30], [0, 1, 48]);
  assert.equal(step(s).id, "wakhan:buy:9");
  s = shop(start(), [1, 2, 9], [1, 0, 30], [0, 1, 48]);
  assert.equal(step(s).id, "wakhan:buy:30");
  s = shop(start(), [1, 2, 9], [0, 1, 48], [0, 0, 30]);
  assert.equal(step(s).id, "wakhan:buy:48");
});

test("with a check in the market she buys for or against dominance", () => {
  const start = () => hers({ rupees: 2 }, { card: 7 });
  // Nobody dominates: the most spies and tribes. 101 is too dear for her.
  let s = shop(start(), [0, 5, 101], [0, 0, 9], [0, 1, 56], [1, 1, 87]);
  assert.equal(step(s).id, "wakhan:buy:56");
  // Dominance: a patriot of that coalition, however small.
  s = shop(start(), [0, 5, 101], [0, 0, 20], [0, 1, 56], [1, 1, 12]);
  put(s, "british", "kabul", 4);
  assert.equal(step(s).id, "wakhan:buy:20");
  // No such patriot: armies and roads.
  s = shop(start(), [0, 5, 101], [0, 0, 87], [0, 1, 56], [1, 1, 12]);
  put(s, "british", "kabul", 4);
  assert.equal(step(s).id, "wakhan:buy:12");
});

test("she never buys Public Withdrawal", () => {
  const s = shop(hers({ rupees: 9 }, { card: 7 }), [0, 0, 111]);
  assert.equal(step(s).id, "end");
});

test("she plays what she buys at once, or discards it without the bribe", () => {
  const start = (rupees) => {
    const s = shop(hers({ rupees }, { card: 7, next: 1 }), [0, 0, 9]);
    put(s, 0, "kabul", 2);
    return s;
  };
  let s = does(start(2), "wakhan:buy:9");
  assert.deepEqual(court(s), [9]);
  assert.deepEqual(
    s.players.map((pl) => pl.rupees),
    [6, 0],
  );
  s = does(start(1), "wakhan:buy:9");
  assert.deepEqual(court(s), []);
  assert.ok(s.discard.includes(9));
  assert.equal(s.players[W].rupees, 1);
  assert.equal(s.turn.actions, 1, "it still took an action");
});

test("a patriot changes neither her court nor her loyalty", () => {
  const s = shop(hers({ court: [3] }, { card: 7 }), [0, 0, 84]);
  const after = does(s, "wakhan:buy:84");
  assert.deepEqual([...court(after)].sort(), [3, 84].sort());
  assert.equal(after.players[W].loyalty, null);
  // Card 7 leans to the Afghans, so these Russian regulars bring their armies.
  assert.equal(at(after, "afghan", "persia"), 2);
  assert.equal(at(after, "russian", "persia"), 0);
});

test("roads follow her regions, and start over when these run out", () => {
  // Card 7: Punjab, Transcaspia, Kabul, Persia, Kandahar, Herat. From Herat
  // there are roads to Transcaspia, Persia and Kandahar.
  const s = shop(hers({}, { card: 7 }), [0, 0, 63]);
  const after = does(s, "wakhan:buy:63");
  const roads = Object.entries(after.pieces).filter(
    ([id, place]) => id.startsWith("afghan-") && place !== "supply",
  );
  assert.equal(new Set(roads.map(([, place]) => place)).size, 3);
});

test("spies go to the best card where she has not the most", () => {
  // Card 4 (Stoddart) sends a spy to a card of Kabul.
  const start = () =>
    shop(
      hers(
        { court: [16] },
        { card: 7, ana: { loyalty: "russian", court: [8, 13] } },
      ),
      [0, 0, 4],
    );
  let s = does(start(), "wakhan:buy:4");
  assert.equal(at(s, W, 13), 1, "a rival's card, equal rank, higher number");
  s = start();
  put(s, W, 13);
  s = does(s, "wakhan:buy:4");
  assert.equal(at(s, W, 8), 1);
});

test("tax: the richest player first, and the market only without one", () => {
  const start = (ana, ben) => {
    const s = hers(
      { court: [16], rupees: 0 },
      {
        ana: { loyalty: "russian", court: [8], rupees: ana },
        ben: { loyalty: "british", court: [13], rupees: ben },
      },
    );
    put(s, W, "kabul");
    return shop(s, [0, 0, 9, 1]);
  };
  const purses = (s) => s.players.map((pl) => pl.rupees);
  assert.deepEqual(purses(does(start(9, 5), "wakhan:16:tax")), [8, 1, 5]);
  assert.deepEqual(purses(does(start(5, 9), "wakhan:16:tax")), [5, 1, 8]);
  assert.deepEqual(
    purses(does(start(1, 1), "wakhan:16:tax")),
    [1, 1, 1],
    "both are within their shelter",
  );
});

test("build: as many as she can pay, in the first region she rules", () => {
  // Card 7: Punjab comes before Kabul.
  const s = hers({ court: [17], rupees: 5 }, { card: 7 });
  put(s, W, "kabul");
  put(s, W, "punjab");
  const after = does(s, "wakhan:17:build");
  assert.equal(at(after, "afghan", "punjab"), 2);
  assert.equal(after.players[W].rupees, 1);
});

test("move: armies cross borders without roads, towards rival tribes", () => {
  // Card 12: Kandahar, Herat, Persia, Kabul, Transcaspia, Punjab.
  const start = () => {
    const s = shop(hers({ court: [32], rupees: 0 }, { card: 12 }));
    put(s, "british", "kabul", 3);
    put(s, 0, "herat", 1);
    put(s, 0, "kabul", 3);
    return s;
  };
  let s = does(start(), "wakhan:32:move");
  assert.equal(at(s, "british", "herat"), 1, "one tribe, one army");
  assert.equal(at(s, "british", "kabul"), 2);
  // She does not give up a region she rules.
  s = start();
  put(s, W, "kabul", 1);
  assert.equal(rulerOf(s, "kabul"), W);
  assert.notEqual(step(s).id, "wakhan:32:move");
  assert.ok(rules(s, W, "kabul"));
});

test("battle: tribes, then armies, then roads, and only of her rivals", () => {
  // Card 5: Persia, Kandahar, Herat, Transcaspia, Kabul, Punjab. She leans
  // to the British, and nobody serves the Afghans.
  const start = () => {
    const s = shop(hers({ court: [98, 34], rupees: 0 }, { card: 5 }));
    put(s, "british", "punjab", 2);
    put(s, "afghan", "punjab", 1);
    return s;
  };
  let s = start();
  assert.equal(step(s).id, "end", "Afghan armies are nobody's");
  put(s, "russian", "punjab", 1);
  s = does(s, "wakhan:34:battle");
  assert.equal(at(s, "afghan", "punjab"), 1);
  assert.equal(at(s, "russian", "punjab"), 0);
});

test("battle: the red arrow says which player to hit first", () => {
  const hit = (next) => {
    const s = shop(
      hers(
        { court: [34], rupees: 0 },
        {
          card: 5,
          next,
          ana: { loyalty: "russian" },
          ben: { loyalty: "afghan" },
        },
      ),
    );
    put(s, "british", "punjab", 1);
    put(s, 0, "punjab");
    put(s, 2, "punjab");
    const after = does(s, "wakhan:34:battle");
    return [at(after, 0, "punjab"), at(after, 2, "punjab")];
  };
  // Card 5's red arrow reads the upper word: "top" on card 1, "bottom" on 2.
  assert.deepEqual(hit(1), [1, 0], "left, the next player clockwise");
  assert.deepEqual(hit(2), [0, 1], "right");
});

test("battle where most spies are, with her spies against theirs", () => {
  // Card 14 starts with a battle on the court card with the most spies.
  const s = shop(
    hers(
      { court: [38], rupees: 0 },
      { card: 14, ana: { loyalty: "russian", court: [8, 13] } },
    ),
  );
  put(s, W, 13);
  put(s, 0, 13);
  put(s, W, 8);
  put(s, 0, 8, 2);
  const after = does(s, "wakhan:38:battle");
  assert.equal(at(after, 0, 8), 1);
  assert.equal(at(after, 0, 13), 1);
});

test("betray: only cards with a prize, which she always takes", () => {
  // Card 8: tax, betray, radicalize. Card 9 has no prize, card 13 has.
  const s = shop(
    hers(
      { court: [26], rupees: 3 },
      { card: 8, ana: { loyalty: "russian", court: [9, 13] } },
    ),
  );
  put(s, W, 9);
  put(s, W, 13);
  const after = does(s, "wakhan:26:betray");
  assert.deepEqual(after.players[W].prizes, [13]);
  assert.equal(after.players[W].loyalty, null);
  assert.equal(after.players[W].rupees, 1);
});

test("a gift costs the least she can pay", () => {
  const s = hers({ court: [12], rupees: 9 }, { card: 7, favored: "economic" });
  shop(s);
  const after = does(s, "wakhan:12:gift");
  assert.equal(after.players[W].rupees, 7);
  assert.equal(at(after, W, "gift:2"), 1);
});

test("cleanup: non-political, non-patriot, unleveraged and low ranks first", () => {
  const start = (...cards) => {
    const s = shop(hers({ court: cards, rupees: 0 }, { card: 5 }));
    return act(s, "end");
  };
  assert.deepEqual(
    court(start(7, 3, 8, 9, 13, 10)),
    [7, 3, 8, 13, 10].slice(0, 5),
  );
  assert.ok(!court(start(3, 9, 13, 11)).includes(9));
  const s = shop(hers({ court: [9, 13, 40, 46], rupees: 0 }, { card: 5 }));
  leverage(s, 46);
  assert.deepEqual(court(act(s, "end")), [13, 40, 46]);
});

test("unpaid leverage costs her no other cards", () => {
  const s = shop(hers({ court: [14, 3, 11, 47], rupees: 0 }, { card: 5 }));
  leverage(s, 14);
  s.players[W].court = [14, 3, 11, 47];
  put(s, 0, "gift:2");
  const after = act(s, "end");
  assert.equal(court(after).length, 3);
});

test("cards she is handed are played at once", () => {
  const s = shop(hers({ rupees: 9 }, { card: 7 }), [0, 0, 114]);
  s.players[0].hand = [];
  s.unused = s.unused.filter((id) => id !== 9 && id !== 48);
  s.deck = s.deck.filter((id) => id !== 9 && id !== 48);
  s.discard = s.discard.filter((id) => id !== 9 && id !== 48);
  s.players[0].hand = [9, 48];
  const after = does(s, "wakhan:buy:114");
  assert.deepEqual(after.players[0].hand, []);
  assert.deepEqual([...court(after)].sort(), [48, 9].sort());
  assert.equal(after.turn.actions, 1, "for no further action");
});

test("nobody can bargain with her over a bribe", () => {
  const s = hers({ rupees: 0 }, { ana: { hand: [9], rupees: 5 } });
  put(s, W, "kabul");
  s.pending = [{ type: "main", p: 0 }];
  s.turn.p = 0;
  const next = act(s, "play:9:left");
  assert.deepEqual(
    ids(next).filter((id) => id.startsWith("offer")),
    [],
  );
});

test("her next cards stay secret, and only the top back shows", () => {
  const s = hers({}, { card: 1, next: 2 });
  for (const seat of [null, 0]) {
    const view = viewFor(s, seat);
    assert.deepEqual(view.wakhan.arrows, { row: 0, column: 0 });
    assert.equal(view.wakhan.card, 1);
    assert.equal(view.wakhan.loyalty, "afghan");
    assert.equal(view.wakhan.line, 2);
    assert.ok(!JSON.stringify(view).includes('"seen"'));
    assert.ok(!Object.hasOwn(view.wakhan, "deck"));
  }
  assert.equal(viewFor(createGame(["A", "B"], {}, 1), 0).wakhan, null);
});

test("a computer player's plan does not read her deck", () => {
  const s = hers({}, { card: 1, next: 2 });
  const other = structuredClone(s);
  const [first, ...rest] = other.wakhan.deck;
  other.wakhan.deck = [first, ...rest.reverse()];
  const rng = () => {
    let n = 5;
    return () => (n = (n * 16807) % 2147483647) / 2147483647;
  };
  const a = imagine(s, 0, rng()).wakhan;
  assert.deepEqual(a, imagine(other, 0, rng()).wakhan);
  const back = (id) => {
    const { rows, columns } = WAKHAN_CARDS[id - 1];
    return [...rows, ...columns];
  };
  assert.deepEqual(back(a.deck[0]), back(2));
  assert.equal(new Set([...a.deck, ...a.seen]).size, 24);
});

test("whole games: against random and against thinking players", () => {
  let seed = 11;
  const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let game = 0; game < 60; game++) {
    const n = 2 + (game % 2);
    const wakhan = game % n;
    const level = game % 6 === 0 ? "medium" : null;
    let s = createGame(["A", "B", "C"].slice(0, n), { wakhan }, game + 1);
    let steps = 0;
    while (s.phase !== "over") {
      assert.ok(++steps < 3000, "a game ends");
      const p = actorOf(s);
      const { choices } = decision(s, p);
      if (p === wakhan) assert.equal(choices.length, 1);
      const id = level
        ? (pickMove(s, rng, level).id ?? pickMove(s, rng, level))
        : choices[Math.floor(rng() * choices.length)].id;
      s = transition(s, p, id);
      assertInvariants(s);
    }
    assert.deepEqual(JSON.parse(JSON.stringify(s)), s, "plain JSON");
    assert.ok(s.log.some((line) => line.wakhan));
  }
});
