// The rules that are not about one card: setup, the core actions, bribes,
// cleanup, scoring, and the spec's list of awkward combinations.
import { test } from "node:test";
import { CARDS, COURT_CARDS } from "../game/data.js";
import { createGame, decision, transition } from "../game/engine.js";
import { rulerOf, splitPoints, spyMoves } from "../game/state.js";
import {
  act,
  assert,
  at,
  deck,
  ids,
  lasting,
  leverage,
  market,
  offers,
  pull,
  put,
  settle,
  table,
  task,
} from "./helpers.js";

const none = (list) => assert.deepEqual(list, []);
const begin = (s, action, left = 2) => {
  s.pending.unshift({ type: action, p: s.turn.p, left });
  return s;
};
const money = (s) => s.market.map((row) => row.map((x) => x.rupees));
const vps = (s) => s.players.map((pl) => pl.vp);
const checks = (s) => s.log.filter((e) => e.check).map((e) => e.check);

test("setup deals six piles for each player count", () => {
  for (let n = 2; n <= 5; n++) {
    const s = createGame(
      Array(n)
        .fill("x")
        .map((x, i) => x + i),
      {},
      n,
    );
    const order = [];
    for (let col = 0; col < 6; col++)
      for (const row of s.market) order.push(row[col].card);
    order.push(...s.deck);
    const size = 5 + n;
    const piles = [size, size + 2, size + 2, size + 2, size + 2, size + 2].map(
      (k) => order.splice(0, k),
    );
    none(order);
    const events = piles.map(
      (p) => p.filter((id) => CARDS[id].event && !CARDS[id].check).length,
    );
    const dominance = piles.map(
      (p) => p.filter((id) => CARDS[id].check).length,
    );
    assert.deepEqual(
      [events, dominance],
      [
        [0, 2, 1, 1, 1, 1],
        [0, 0, 1, 1, 1, 1],
      ],
    );
    assert.equal(s.unused.length, 100 - 6 * size + 6);
    assert.deepEqual([s.favored, s.players[0].rupees], ["political", 4]);
  }
  assert.throws(() => createGame(["one"]), /2 to 5/);
  assert.throws(() => createGame(["a", "b"], { typo: 1 }), /Unknown option/);
});

test("the last player to choose a loyalty takes the first turn", () => {
  const s = createGame(["a", "b", "c"], {}, 3);
  const first = s.pending[0].p;
  const now = act(s, "loyalty:afghan", "loyalty:afghan", "loyalty:russian");
  assert.equal(now.turn.p, (first + 2) % 3);
  assert.equal(task(now), "main");
});

test("the same seed gives the same game", () => {
  assert.deepEqual(
    createGame(["a", "b"], {}, 5),
    createGame(["a", "b"], {}, 5),
  );
  assert.notDeepEqual(
    createGame(["a", "b"], {}, 5).deck,
    createGame(["a", "b"], {}, 6).deck,
  );
});

test("only the acting seat can choose, and only what is offered", () => {
  const s = table([{}, {}]);
  const copy = structuredClone(s);
  assert.throws(() => transition(s, 1, "end"), /not your decision/);
  assert.throws(() => transition(s, 0, "buy:999"), /not available/);
  none(decision(s, 1).choices);
  act(s, "end");
  assert.deepEqual(s, copy, "the old state is untouched");
});

test("purchase", async (t) => {
  await t.test(
    "pays one rupee to each card on the left and collects what is there",
    () => {
      const s = market(table([{}, {}]), 0, 3, undefined, 2);
      const card = s.market[0][3].card;
      const now = act(s, `buy:${card}`);
      assert.deepEqual(money(now), [
        [1, 1, 1, 0, 0, 0],
        [0, 0, 0, 0, 0, 0],
      ]);
      assert.deepEqual(
        [now.players[0].rupees, now.players[0].hand],
        [3, [card]],
      );
      none(offers(now, `buy:${now.market[0][1].card}`)); // it was paid this turn
    },
  );
  await t.test("costs double while military is favored", () => {
    const s = table([{}, {}], { favored: "military" });
    const now = act(s, `buy:${s.market[0][2].card}`);
    assert.deepEqual(
      [money(now)[0], now.players[0].rupees],
      [[2, 2, 0, 0, 0, 0], 0],
    );
    none(offers(s, `buy:${s.market[0][3].card}`));
  });
  await t.test(
    "pays the other row for an empty space, and nobody when both are empty",
    () => {
      const s = market(
        market(market(table([{}, {}]), 0, 0, null), 0, 1, null),
        1,
        1,
        null,
      );
      const now = act(s, `buy:${s.market[0][2].card}`);
      assert.deepEqual(
        [money(now)[1][0], now.removed, now.players[0].rupees],
        [1, 1, 2],
      );
    },
  );
});

test("taxing back a rupee does not make that card buyable again", () => {
  const s = table([{ court: [61] }, {}]);
  const first = s.market[0][0].card;
  const now = act(
    s,
    `buy:${s.market[0][1].card}`,
    "act:61:tax",
    `tax:card:${first}`,
  );
  assert.equal(now.turn.actions, 0);
  now.turn.actions = 1;
  none(offers(now, `buy:${first}`));
});

test("bribes", async (t) => {
  const s = put(table([{ hand: [9] }, {}, {}]), 1, "kabul", 3);
  const asked = act(s, "play:9:left");
  await t.test("full payment cannot be refused", () => {
    const now = act(asked, "pay");
    assert.deepEqual(
      now.players.map((pl) => pl.rupees),
      [1, 7, 4],
    );
    assert.equal(now.pending[0].p, 0);
  });
  await t.test("backing out costs nothing", () => {
    const now = act(asked, "cancel");
    assert.deepEqual([now.turn.actions, now.players[0].hand], [2, [9]]);
  });
  await t.test(
    "a lower offer needs agreement, and only a better one can follow",
    () => {
      const offer = act(asked, "offer:1");
      assert.deepEqual(
        [offer.pending[0].p, ids(offer)],
        [1, ["accept", "refuse"]],
      );
      assert.deepEqual(
        act(offer, "accept").players.map((pl) => pl.rupees),
        [3, 5, 4],
      );
      const refused = act(offer, "refuse");
      assert.deepEqual(ids(refused), ["pay", "offer:2", "cancel"]);
      assert.deepEqual(ids(act(refused, "cancel", "play:9:right")), [
        "pay",
        "offer:2",
        "cancel",
      ]);
    },
  );
  await t.test("a player who cannot afford it can still ask", () => {
    const poor = put(table([{ hand: [9], rupees: 1 }, {}]), 1, "kabul", 3);
    assert.deepEqual(ids(act(poor, "play:9:left")), [
      "offer:0",
      "offer:1",
      "cancel",
    ]);
  });
  await t.test("a hostage bribe leaves enough for the action itself", () => {
    const held = put(
      put(table([{ court: [10], rupees: 3 }, {}]), 1, 10, 2),
      0,
      10,
    );
    const now = act(put(held, 0, "kabul"), "act:10:build");
    assert.deepEqual(ids(now), ["offer:0", "offer:1", "cancel"]);
  });
  await t.test("a tie for most spies holds nothing hostage", () => {
    const tied = put(
      put(market(table([{ court: [9] }, {}, {}]), 0, 0, undefined, 1), 1, 9),
      2,
      9,
    );
    assert.equal(task(act(tied, "act:9:tax")), "tax");
  });
});

test("ruling a region", () => {
  const s = table([
    { loyalty: "afghan" },
    { loyalty: "afghan" },
    { loyalty: "british" },
  ]);
  assert.equal(rulerOf(s, "kabul"), null);
  put(s, "afghan", "kabul", 2);
  assert.equal(rulerOf(s, "kabul"), null, "armies alone do not rule");
  put(s, 0, "kabul");
  assert.equal(rulerOf(s, "kabul"), 0);
  put(s, 1, "kabul");
  assert.equal(rulerOf(s, "kabul"), null, "a tie");
  put(s, 0, "kabul");
  assert.equal(rulerOf(s, "kabul"), 0);
  put(s, "russian", "kabul", 4);
  assert.equal(
    rulerOf(s, "kabul"),
    null,
    "a coalition nobody plays still counts",
  );
});

test("action costs go to the rightmost cards of both rows", () => {
  const s = put(
    market(table([{ court: [27], rupees: 6 }, {}]), 0, 5, null),
    0,
    "punjab",
  );
  const now = act(s, "act:27:build", ...Array(3).fill("place:punjab"));
  assert.deepEqual(money(now), [
    [0, 0, 1, 1, 1, 0],
    [0, 0, 0, 1, 1, 1],
  ]);
});

test("building ends when the money does", () => {
  const s = put(table([{ court: [27], rupees: 3 }, {}]), 0, "punjab");
  assert.equal(task(act(s, "act:27:build", "place:kabul-punjab")), "main");
  none(offers(table([{ court: [27], rupees: 9 }, {}]), "act:27:build"));
});

test("gifts can be bought in any order", () => {
  const s = act(
    table([{ court: [12], rupees: 6 }, {}]),
    "act:12:gift",
    "gift:6",
  );
  assert.deepEqual([at(s, 0, "gift:6"), s.players[0].rupees], [1, 0]);
});

test("the favored suit can change in the middle of a turn", () => {
  const s = market(
    table([{ hand: [31], court: [90, 4, 71], loyalty: "british" }, {}]),
    0,
    0,
    undefined,
    5,
  );
  let now = act(s, "act:90:tax", "done");
  assert.equal(now.turn.actions, 2, "political was favored");
  now = settle(act(now, "play:31:left")); // now intelligence is
  assert.equal(now.turn.actions, 1);
  now = put(now, 0, 4);
  now = act(now, "act:4:move", "done");
  assert.equal(now.turn.actions, 1);
});

test("battles", async (t) => {
  const s = table([
    { loyalty: "afghan" },
    { loyalty: "afghan" },
    { loyalty: "british" },
  ]);
  put(
    put(put(s, "afghan", "herat", 2), "afghan", "herat-kabul"),
    "british",
    "herat-kabul",
  );
  put(put(put(s, 0, "herat"), 1, "herat"), 2, "herat", 2);
  const fight = act(begin(structuredClone(s), "battle", 3), "battle:herat");
  await t.test(
    "spare your coalition and its players, and reach the borders",
    () => {
      assert.deepEqual(ids(fight), [
        "remove:british@herat-kabul",
        "remove:p2@herat",
        "done",
      ]);
    },
  );
  await t.test("remove no more than your armies there", () => {
    assert.equal(decision(fight, 0).left, 2);
    assert.equal(
      task(act(fight, "remove:p2@herat", "remove:p2@herat")),
      "main",
    );
  });
  await t.test(
    "can remove spies of players who share your loyalty, never your own",
    () => {
      const spies = put(
        put(
          table([{ loyalty: "afghan", court: [9] }, { loyalty: "afghan" }]),
          0,
          9,
        ),
        1,
        9,
      );
      assert.deepEqual(ids(act(begin(spies, "battle"), "battle:card:9")), [
        "remove:p1@card:9",
        "done",
      ]);
    },
  );
});

test("the spy track", async (t) => {
  const build = (options) =>
    table([{ court: [9, 13] }, { court: [16] }, { court: [26, 61, 28] }, {}], {
      options,
    });
  await t.test(
    "rulebook: your leftmost card touches the next player's rightmost",
    () => {
      const s = build({});
      assert.deepEqual(spyMoves(s, 0, 9).sort(), [13, 16]);
      assert.deepEqual(
        spyMoves(s, 0, 16).sort((a, b) => a - b),
        [9, 28],
      );
      assert.deepEqual(spyMoves(s, 0, 13).sort(), [26, 9].sort());
    },
  );
  await t.test(
    "online: your rightmost card touches the next player's leftmost",
    () => {
      const s = build({ spyTrack: "online" });
      assert.deepEqual(
        spyMoves(s, 0, 13).sort((a, b) => a - b),
        [9, 16],
      );
      assert.deepEqual(
        spyMoves(s, 0, 16).sort((a, b) => a - b),
        [13, 26],
      );
    },
  );
  await t.test("one lone card leads nowhere", () =>
    none(spyMoves(table([{ court: [9] }, {}]), 0, 9)),
  );
});

test("cleanup", async (t) => {
  await t.test("recalculates the court limit after each discard", () => {
    // Three plain cards plus one political card: four allowed, five held.
    const s = deck(table([{ court: [9, 13, 16, 61, 26] }, {}]), []);
    const now = act(s, "end");
    assert.equal(task(now), "trimCourt");
    assert.equal(task(act(now, "discard:26")), "trimCourt");
    assert.equal(act(now, "discard:9").turn.p, 1);
  });
  await t.test("trims the hand after the court", () => {
    const s = deck(
      table([{ court: [9, 13, 16, 1], hand: [61, 26, 28] }, {}]),
      [],
    );
    const now = act(s, "end");
    assert.equal(act(now, "discard:9").turn.p, 1);
    assert.deepEqual(ids(act(now, "discard:1")), [
      "discard:61",
      "discard:26",
      "discard:28",
    ]);
  });
  await t.test("is only for the current player", () => {
    const s = deck(
      table([{}, { court: [9, 13, 16, 61], hand: [26, 28, 33] }]),
      [],
    );
    assert.equal(task(act(s, "end")), "main");
  });
  await t.test(
    "slides cards with their rupees, then draws column by column, top row first",
    () => {
      const s = deck(
        market(
          market(market(table([{}, {}]), 0, 1, null), 1, 5, null),
          0,
          4,
          undefined,
          2,
        ),
        [9, 13],
      );
      const row = s.market[0].map((x) => x.card);
      const now = act(s, "end");
      assert.deepEqual(
        now.market[0].map((x) => x.card),
        [row[0], ...row.slice(2), 9],
      );
      assert.deepEqual(
        [now.market[0][3].rupees, now.market[1][5].card],
        [2, 13],
      );
    },
  );
});

test("scoring", async (t) => {
  await t.test("ties split the places they cover, rounded down", () => {
    assert.deepEqual(splitPoints([4, 4, 2], [3, 1]), [2, 2, 0]);
    assert.deepEqual(splitPoints([4, 2, 2], [3, 1]), [3, 0, 0]);
    assert.deepEqual(splitPoints([0, 0, 0], [3, 1]), [1, 1, 1]);
    assert.deepEqual(splitPoints([3, null, 3, 1], [5, 3, 1]), [4, 0, 4, 1]);
    assert.deepEqual(splitPoints([3, 3, 3, 3, 1], [10, 6, 2]), [4, 4, 4, 4, 0]);
    assert.deepEqual(splitPoints([null, null], [5, 3, 1]), [0, 0]);
  });
  const check = (s) => act(market(s, 0, 0, 101), "buy:101");
  await t.test(
    "a dominant coalition needs four more blocks than each other",
    () => {
      const base = () =>
        put(
          put(table([{}, { vp: 3 }]), "afghan", "herat", 5),
          "british",
          "herat",
          1,
        );
      assert.equal(checks(check(base()))[0].coalition, "afghan");
      assert.equal(
        at(check(base()), "british", "supply"),
        12,
        "blocks are cleared",
      );
      const close = check(put(base(), "british", "herat", 1));
      assert.equal(checks(close)[0].coalition, null);
      assert.equal(at(close, "afghan", "herat"), 5);
    },
  );
  await t.test("a dominant coalition nobody serves scores nothing", () => {
    assert.deepEqual(
      vps(check(put(table([{}, {}]), "russian", "herat", 4))),
      [0, 0],
    );
  });
});

test("a lead of exactly four ends the game", () => {
  const run = (vp) =>
    act(market(put(table([{ vp }, {}]), 0, "gift:2"), 0, 0, 101), "buy:101");
  assert.deepEqual(
    [vps(run(2)), run(2).phase, run(2).result.reason],
    [[5, 1], "over", "lead"],
  );
  assert.deepEqual([vps(run(1)), run(1).phase], [[4, 1], "turn"]);
});

test("final ties go to red stars, then rupees, then are shared", () => {
  const run = (...seats) => {
    const s = table(seats.map((seat) => ({ loyalty: "afghan", ...seat })));
    for (const id of [102, 103, 104]) s.discard.push((pull(s, id), id));
    market(s, 0, 0, 101);
    return act(s, "buy:101").result.winners;
  };
  assert.deepEqual(run({ court: [16], rupees: 1 }, { rupees: 9 }), [0]);
  assert.deepEqual(run({ rupees: 1 }, { rupees: 9 }), [1]);
  assert.deepEqual(run({}, {}), [0, 1]);
});

// ---- The spec's awkward combinations

test("betraying a leveraged political card whose owner is broke, with tribes in its region", () => {
  const s = table([
    { rupees: 2, loyalty: "russian" },
    { court: [27, 9], hand: [13], rupees: 0 },
  ]);
  leverage(put(put(s, 1, "punjab", 2), 0, 27), 27);
  let now = act(begin(s, "betray"), "betray:27");
  assert.equal(
    at(now, 1, "punjab"),
    0,
    "overthrown before the debt is settled",
  );
  assert.deepEqual(
    [now.pending[0].p, ids(now)],
    [1, ["discard:13", "discard:9"]],
  );
  now = act(now, "discard:9", "discard:13");
  assert.deepEqual(
    [now.players[1].hand, now.players[1].court, task(now)],
    [[], [], "main"],
  );
});

test("the prize is offered only after the owner has settled their debt", () => {
  const s = table([
    { rupees: 2, loyalty: "russian" },
    { court: [79, 9, 13], rupees: 1 },
  ]);
  leverage(put(s, 0, 79), 79);
  let now = act(begin(s, "betray"), "betray:79");
  assert.equal(task(now), "debt");
  now = act(now, "discard:9");
  assert.deepEqual([task(now), now.pending[0].p], ["prize", 0]);
  assert.equal(act(now, "accept").players[0].loyalty, "british");
});

test("a leverage repayment that forces out a second leveraged card", () => {
  const s = table([
    { rupees: 2 },
    { court: [14, 46, 9], hand: [13, 16], rupees: 0 },
  ]);
  leverage(put(s, 0, 14), 14, 46);
  let now = act(begin(s, "betray"), "betray:14", "discard:46");
  // One card is still owed for card 14, and two more for card 46.
  now = act(now, "discard:9", "discard:13");
  assert.equal(task(now), "debt");
  now = act(now, "discard:16");
  assert.equal(task(now), "main");
  none([...now.players[1].hand, ...now.players[1].court, ...now.leveraged]);
});

test("a patriot that drops a leveraged patriot, and with it a Bodyguards card", () => {
  const s = table([
    { loyalty: "british", court: [80, 15, 26], hand: [100], rupees: 1 },
    {},
  ]);
  leverage(s, 80);
  let now = act(s, "play:100:left");
  assert.equal(task(now), "debt");
  assert.deepEqual(ids(now), ["discard:100", "discard:15", "discard:26"]);
  now = act(now, "discard:15");
  assert.deepEqual(
    [now.players[0].court, now.players[0].loyalty],
    [[100, 26], "russian"],
  );
  assert.equal(at(now, "russian", "transcaspia"), 2);
});

test("a player who discards the card just played gets none of its icons", () => {
  const s = table([
    { loyalty: "british", court: [80], hand: [100], rupees: 1 },
    {},
  ]);
  leverage(s, 80);
  const now = act(s, "play:100:left", "discard:100");
  assert.equal(at(now, "russian", "transcaspia"), 0);
  assert.deepEqual([task(now), now.players[0].court], ["main", []]);
});

test("a riot that overthrows two players, one of them owing leverage", () => {
  const s = deck(
    table([
      { court: [26] },
      { court: [27, 25, 9], rupees: 1, loyalty: "afghan" },
    ]),
    [],
  );
  leverage(market(put(put(s, 0, "punjab"), 1, "punjab"), 0, 0, 109), 27);
  let now = act(s, "end");
  none(now.players[0].court);
  // Card 25 has to go anyway, so it can pay the debt.
  assert.deepEqual(
    [now.pending[0].p, ids(now)],
    [1, ["discard:25", "discard:9"]],
  );
  now = act(now, "discard:25");
  assert.deepEqual(
    [now.players[1].court, now.turn.p, task(now)],
    [[9], 1, "main"],
  );
});

test("Nationalism moves the last tribe out, and the acting card goes with it", () => {
  const s = lasting(
    table([{ court: [55, 9], loyalty: "russian" }, {}]),
    110,
    "nationalism",
    0,
  );
  put(put(put(s, 0, "herat"), "russian", "herat-kabul"), 0, 55);
  const now = act(s, "act:55:move", "move:tribe:herat>kabul");
  assert.deepEqual([now.players[0].court, at(now, 0, "supply")], [[9], 9]);
  assert.equal(task(now), "main");
});

test("instability twice in one refill, the second time on the final check", () => {
  const s = put(
    table([{ loyalty: "afghan" }, { loyalty: "british", vp: 3 }]),
    0,
    "gift:2",
  );
  market(s, 0, 2, 101);
  // 102 meets 101. Both leave. Then 103 is drawn, and 104 meets it.
  for (const [row, col] of [
    [0, 5],
    [1, 5],
  ])
    market(s, row, col, null);
  deck(s, [102, 9, 103, 104, 13]);
  const now = act(s, "end");
  assert.deepEqual(
    checks(now).map((c) => c.final),
    [false, true],
  );
  assert.deepEqual([vps(now), now.phase], [[9, 6], "over"]);
});

test("two events leave in one cleanup, the first a Dominance Check", () => {
  const s = put(
    put(table([{ vp: 0 }, { vp: 3 }]), "afghan", "kabul", 4),
    0,
    "kabul",
  );
  market(market(s, 0, 0, 101), 1, 0, 112);
  deck(s, [9, 13, 102]);
  const now = act(s, "end");
  // The check saw the armies and the tribe. The riot only came afterwards.
  assert.equal(checks(now)[0].coalition, "afghan");
  assert.equal(at(now, 0, "kabul"), 0);
  const order = now.log.flatMap((e) =>
    e.check ? ["check"] : e.region === "kabul" ? ["riot"] : [],
  );
  assert.deepEqual(order, ["check", "riot"]);
});

test("building with an empty supply can change who rules", () => {
  const s = put(
    table([{ court: [27], loyalty: "russian", rupees: 6 }, {}]),
    0,
    "punjab",
  );
  put(
    put(put(s, "russian", "punjab", 1), "british", "punjab", 1),
    "russian",
    "persia-herat",
    11,
  );
  assert.equal(rulerOf(s, "punjab"), 0);
  let now = act(s, "act:27:build");
  assert.deepEqual(ids(now).sort(), [
    "done",
    "take:persia-herat",
    "take:punjab",
  ]);
  now = act(now, "take:punjab", "place:kabul-punjab");
  assert.equal(rulerOf(now, "punjab"), null);
  assert.equal(
    task(now),
    "main",
    "with nothing ruled, the build action is over",
  );
});

test("reusing the last tribe of a region overthrows its owner there", () => {
  const s = table([{ court: [26, 9], hand: [4] }, {}]);
  put(put(put(s, 0, "punjab"), 0, "herat", 8), 0, "gift:2");
  let now = act(s, "play:4:left");
  assert.deepEqual(ids(now).sort(), [
    "take:gift:2",
    "take:herat",
    "take:punjab",
  ]);
  now = settle(act(now, "take:punjab"));
  assert.deepEqual(now.players[0].court, [4, 9]);
});

test("a piece placed this turn cannot be taken again", () => {
  const s = table([{ hand: [24] }, {}]); // two tribes, then an army
  put(s, 0, "gift:2");
  put(s, 0, "herat", 9);
  const now = act(s, "play:24:left", "take:herat");
  assert.deepEqual(ids(now).sort(), ["take:gift:2", "take:herat"]);
  assert.equal(at(now, 0, "punjab"), 1);
});

test("a market with the deck empty and rows of different length", () => {
  const s = deck(table([{ rupees: 9, court: [12], hand: [] }, {}]), []);
  for (const col of [1, 2, 3, 4, 5]) market(s, 0, col, null);
  for (const col of [3, 4, 5]) market(s, 1, col, null);
  const now = act(s, "act:12:gift", "gift:4");
  // The top row takes one rupee and the bottom row two. The fourth is lost.
  assert.deepEqual(
    [money(now)[0], money(now)[1], now.removed],
    [[1, 0, 0, 0, 0, 0], [0, 1, 1, 0, 0, 0], 1],
  );
  assert.equal(act(now, "end").turn.p, 1);
});

test("rupees on a discarded event wait for the next card", () => {
  const s = market(table([{}, {}]), 0, 0, 111);
  s.market[0][0].card = null;
  s.discard.push(111);
  market(s, 0, 0, null, 2);
  const next = s.market[0][1].card;
  assert.deepEqual(act(s, "end").market[0][0], { card: next, rupees: 2 });
});

test("an event that is discarded leaves its rupees to the next card", () => {
  const s = market(table([{}, {}]), 0, 0, 109, 2);
  market(s, 0, 1, undefined, 1);
  const next = s.market[0][1].card;
  const now = act(s, "end");
  assert.ok(now.discard.includes(109));
  assert.deepEqual(now.market[0][0], { card: next, rupees: 3 });
  assert.equal(now.removed, 0);
});

test("every court card without an ability can be played by any loyalty", () => {
  for (const id of COURT_CARDS)
    for (const loyalty of ["afghan", "british", "russian"]) {
      const now = settle(
        act(table([{ hand: [id], loyalty }, {}]), `play:${id}:right`),
      );
      assert.deepEqual(now.players[0].court, [id]);
    }
});

test("Blackmail is lost with its card, even before it could be used", () => {
  // Seat 0 has all ten cylinders out. Its only Kandahar tribe becomes the spy of
  // Herati Bandits, so Giljee Nobles (political, Kandahar) leaves the court.
  const s = table([{ court: [54, 43] }, { court: [44] }], { turn: 1 });
  put(put(s, 0, "kandahar"), 0, "kabul", 9);
  let now = act(s, "end");
  assert.equal(task(now), "blackmail");
  now = act(now, "take:kandahar", "place:card:54");
  assert.deepEqual(now.players[0].court, [54]);
  assert.equal(task(now), "main");
});
