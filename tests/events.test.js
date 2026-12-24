// Every event card, against the checks listed for it in data/cards.json.
import catalogue from "../data/cards.json" with { type: "json" };
import { test } from "node:test";
import { CARDS, CHECKS, EVENTS } from "../game/data.js";
import { decision } from "../game/engine.js";
import { startSession, play, undo } from "../game/history.js";
import { influence, inPlay, isFavored, priceOf } from "../game/state.js";
import { viewFor } from "../game/view.js";
import {
  act,
  assert,
  at,
  deck,
  ids,
  lasting,
  market,
  offers,
  pull,
  put,
  settle,
  table,
  task,
} from "./helpers.js";

const checks = new Map(catalogue.events.map((c) => [c.id, c.tests]));

const none = (list) => assert.deepEqual(list, []);
/** Seat 0 buys the event from the free column. */
const bought = (s, id) => act(market(s, 0, 0, id), `buy:${id}`);
/** Seat 0 ends the turn with the event in the leftmost column. */
const dropped = (s, id) => act(market(s, 0, 0, id), "end");
/** Resolves a Dominance Check while others remain in the deck. */
const runCheck = (s) => {
  const now = structuredClone(s);
  now.pending.unshift(
    { type: "rebuke", p: now.turn.p },
    { type: "dominanceCheck" },
  );
  return act(now, "region:punjab");
};
const cylinders = (s, p) => inPlay(s, `p${p}`).length;
const lastCheck = (s) => s.log.findLast((e) => e.check).check;

const checkCard = {
  "Bought: resolves at once and the buyer's turn continues.": (id) => {
    const now = bought(put(table([{}, {}]), 0, "gift:2"), id);
    assert.deepEqual(
      now.players.map((pl) => pl.vp),
      [3, 1],
    );
    assert.deepEqual([task(now), now.turn.p, now.turn.actions], ["main", 0, 1]);
    assert.ok(now.discard.includes(id));
  },
  "In the leftmost column at cleanup: resolves.": (id) => {
    const now = dropped(put(table([{}, {}]), 0, "gift:2"), id);
    assert.deepEqual(
      now.players.map((pl) => pl.vp),
      [3, 1],
    );
    assert.equal(now.turn.p, 1);
  },
  "Revealed while another is in the market: one check resolves and both cards leave.":
    (id) => {
      const second = CHECKS.find((c) => c !== id);
      const s = market(put(table([{}, {}]), 0, "gift:2"), 0, 3, id);
      const third = CHECKS.find((c) => c !== id && c !== second);
      deck(s, [second, 9, 13, third]);
      market(s, 1, 5, null);
      const now = act(s, "end");
      assert.deepEqual(
        now.players.map((pl) => pl.vp),
        [3, 1],
      );
      assert.ok(now.discard.includes(id) && now.discard.includes(second));
      assert.ok(now.market.flat().every((x) => x.card));
    },
  "The last of the four doubles the points.": (id) => {
    const s = put(table([{}, {}]), 0, "gift:2");
    for (const other of CHECKS.filter((c) => c !== id)) {
      pull(s, other);
      s.discard.push(other);
    }
    const now = bought(s, id);
    assert.deepEqual(
      now.players.map((pl) => pl.vp),
      [6, 2],
    );
    assert.equal(now.result.reason, "final-check");
  },
};

const riots = (region) => (id) => {
  const s = table([{ court: [] }, { court: [political(region)] }, {}]);
  put(
    put(put(put(s, 0, region), 1, region, 2), "afghan", region, 2),
    "british",
    border(region),
  );
  put(s, 2, political(region));
  const now = dropped(s, id);
  assert.equal(
    at(now, 0, region) + at(now, 1, region) + at(now, "afghan", region),
    0,
  );
  assert.equal(at(now, "british", border(region)), 1);
  none(now.players[1].court);
  assert.equal(at(now, 2, "supply"), 10);
};
const political = (region) =>
  ({ punjab: 26, herat: 57, kabul: 7, persia: 75 })[region];
const border = (region) =>
  ({
    punjab: "kabul-punjab",
    herat: "herat-kabul",
    kabul: "herat-kabul",
    persia: "persia-herat",
  })[region];

const EVENT_CHECKS = {
  ...Object.fromEntries(CHECKS.map((id) => [id, checkCard])),
  105: {
    "Discarded: favored suit becomes military, unless Pashtunwali Values is active.":
      (id) => suitEvent(id, "military"),
    "Bought: the buyer's military cards act as bonus actions; prices do not change; other players are unaffected.":
      (id) => {
        const s = market(
          table([{ court: [38, 16] }, { court: [33] }]),
          0,
          5,
          13,
        );
        const now = bought(s, id);
        assert.ok(
          isFavored(now, 0, 38) &&
            isFavored(now, 0, 16) &&
            !isFavored(now, 1, 33),
        );
        assert.equal(priceOf(now, 0, 13), 5);
        assert.ok(!isFavored(runCheck(now), 0, 38));
      },
  },
  106: {
    "Discarded: gifts add 0 influence for everyone at the next check, but still count as cylinders in play.":
      (id) => {
        const now = dropped(
          put(put(table([{}, {}]), 0, "gift:2"), 1, "gift:4"),
          id,
        );
        assert.deepEqual([influence(now, 0), influence(now, 1)], [1, 1]);
        assert.deepEqual([cylinders(now, 0), cylinders(now, 1)], [1, 1]);
      },
    "Bought: each of the buyer's gifts adds 2 at the next check.": (id) => {
      const now = bought(
        put(put(put(table([{}, {}]), 0, "gift:2"), 0, "gift:4"), 1, "gift:4"),
        id,
      );
      assert.deepEqual([influence(now, 0), influence(now, 1)], [5, 2]);
      const scored = runCheck(put(now, "afghan", "herat", 5));
      assert.deepEqual(lastCheck(scored).scores, [5, null]);
    },
    "Ends after that check.": (id) => {
      const s = put(put(table([{}, {}]), 0, "gift:2"), 1, "gift:2");
      for (const now of [
        dropped(structuredClone(s), id),
        bought(structuredClone(s), id),
      ]) {
        const after = runCheck(now);
        assert.deepEqual([influence(after, 0), influence(after, 1)], [2, 2]);
        assert.ok(after.discard.includes(id));
      }
    },
  },
  107: {
    "Discarded: nobody is asked for a bribe, for playing cards or for hostage actions.":
      (id) => {
        const s = put(
          put(table([{}, { court: [9], hand: [13] }]), 0, "kabul", 2),
          0,
          9,
          2,
        );
        market(s, 1, 0, undefined, 2);
        const now = dropped(s, id);
        assert.equal(task(act(now, "act:9:tax")), "tax");
        assert.ok(act(now, "play:13:left").players[1].court.includes(13));
        assert.equal(task(act(settle(runCheck(now), 1), "act:9:tax")), "bribe");
      },
    "Bought: only the buyer may skip a bribe, and may still choose to pay it.":
      (id) => {
        const s = put(
          put(table([{ hand: [9] }, { hand: [61] }]), 1, "kabul", 1),
          0,
          "herat",
          1,
        );
        const now = act(bought(deck(s, []), id), "play:9:left");
        assert.deepEqual(ids(now), ["pay", "skip", "offer:0", "cancel"]);
        assert.equal(act(now, "skip").players[0].rupees, 4);
        assert.equal(act(now, "pay").players[0].rupees, 3);
        const next = act(
          now,
          "skip",
          "place:herat-kabul",
          "end",
          "play:61:left",
        );
        assert.deepEqual(ids(next), ["pay", "offer:0", "cancel"]);
      },
  },
  108: {
    "Discarded: all prizes are lost; loyalties, gifts and patriots stay.": (
      id,
    ) => {
      const s = put(
        table([
          { prizes: [4] },
          { loyalty: "british", prizes: [25], court: [36] },
        ]),
        1,
        "gift:2",
      );
      const now = dropped(s, id);
      none(now.players.flatMap((pl) => pl.prizes));
      assert.deepEqual(
        [now.players[1].loyalty, now.players[1].court, influence(now, 1)],
        ["british", [36], 3],
      );
    },
    "Bought: the chosen player's patriots add 0 influence at the next check; prizes and gifts still count.":
      (id) => {
        const s = put(
          table([
            {},
            { loyalty: "british", prizes: [25], court: [36, 37] },
            {},
          ]),
          1,
          "gift:2",
        );
        const now = act(bought(s, id), "rumor:1");
        assert.equal(influence(now, 1), 3);
        assert.equal(influence(runCheck(now), 1), 5);
      },
    "A patriot played later by that player also adds 0.": (id) => {
      const s = deck(table([{}, { loyalty: "british", hand: [36] }]), []);
      const now = act(bought(s, id), "rumor:1", "end", "play:36:left");
      assert.equal(influence(now, 1), 1);
    },
  },
  109: {
    "Discarded: every tribe and army in Punjab leaves, roads stay, and each affected player is overthrown there.":
      riots("punjab"),
    "Bought: a lead of 2 blocks is dominant at the next check, for every coalition; the check after needs 4 again.":
      (id) => {
        for (const [p, coalition] of ["afghan", "british"].entries()) {
          const s = put(
            put(table([{}, {}]), coalition, "herat", 3),
            "russian",
            "herat",
            1,
          );
          const now = runCheck(bought(s, id));
          assert.equal(lastCheck(now).coalition, coalition);
          assert.equal(now.players[p].vp, 5);
        }
        const s = put(
          put(table([{}, { vp: 4 }]), "afghan", "herat", 3),
          "russian",
          "herat",
          1,
        );
        const now = put(
          put(runCheck(bought(s, id)), "afghan", "herat", 3),
          "russian",
          "herat",
          1,
        );
        assert.equal(lastCheck(runCheck(now)).coalition, null);
      },
  },
  110: {
    "Discarded: every tribe and army in Herat leaves, roads stay, and each affected player is overthrown there.":
      riots("herat"),
    "Bought: the buyer's tribes move along loyal roads and count as strength in battle.":
      (id) => {
        const s = put(
          put(
            put(table([{ court: [55] }, {}]), 0, "herat", 2),
            "afghan",
            "herat-kabul",
          ),
          "british",
          "herat",
          3,
        );
        const now = bought(s, id);
        assert.deepEqual(offers(act(now, "act:55:move"), "move"), [
          "move:tribe:herat>kabul",
        ]);
        const fight = act(now, "act:55:battle", "battle:herat");
        assert.equal(decision(fight, 0).left, 1);
        none(offers(s, "act:55:battle"));
      },
    "Moving the last tribe out of a region overthrows the buyer there.": (
      id,
    ) => {
      const s = put(
        put(table([{ court: [55, 9] }, {}]), 0, "herat"),
        "afghan",
        "herat-kabul",
      );
      const now = act(bought(s, id), "act:9:move", "move:tribe:herat>kabul");
      assert.deepEqual(now.players[0].court, [9]);
    },
  },
  111: {
    "Never offered for purchase.": (id) => {
      const s = market(table([{ rupees: 20 }, {}]), 0, 0, id);
      none(offers(s, `buy:${id}`));
    },
    "A rupee paid to it leaves the game, for purchases and for action costs.": (
      id,
    ) => {
      let s = market(table([{}, {}]), 0, 0, id);
      s = act(s, `buy:${s.market[0][2].card}`);
      assert.deepEqual(
        [s.removed, s.market[0][0].rupees, s.market[0][1].rupees],
        [1, 0, 1],
      );
      s = market(table([{ court: [12] }, {}]), 0, 5, id);
      s = act(s, "act:12:gift", "gift:4");
      assert.deepEqual(
        [
          s.removed,
          s.market[0][5].rupees,
          s.market[0][4].rupees,
          s.market[1][5].rupees,
        ],
        [1, 0, 1, 1],
      );
    },
    "Sliding onto a space with rupees removes those rupees.": (id) => {
      const s = market(market(table([{}, {}]), 0, 0, 116, 3), 0, 1, id);
      const now = act(s, "end");
      assert.deepEqual(
        [now.market[0][0], now.removed],
        [{ card: id, rupees: 0 }, 3],
      );
    },
    "Leftmost at cleanup: discarded with no effect.": (id) => {
      const s = table([{ court: [16], hand: [9] }, {}]);
      const now = dropped(s, id);
      assert.ok(now.discard.includes(id));
      assert.deepEqual(
        [now.players, now.pieces, now.favored],
        [s.players, s.pieces, s.favored],
      );
    },
  },
  112: {
    "Discarded: every tribe and army in Kabul leaves, roads stay, and each affected player is overthrown there.":
      riots("kabul"),
    "Bought: 2, 4 or 6 rupees place up to 2, 4 or 6 blocks.": (id) => {
      const s = put(table([{ court: [14], rupees: 6 }, {}]), 0, "kabul", 1);
      const now = act(bought(s, id), "act:14:build");
      for (const n of [2, 4, 6]) {
        const built = act(now, ...Array(n).fill("place:kabul"));
        assert.deepEqual(
          [built.players[0].rupees, at(built, "afghan", "kabul")],
          [6 - n, n],
        );
        assert.equal(task(built), n === 6 ? "main" : "build");
      }
      assert.equal(act(now, "place:kabul", "done").players[0].rupees, 4);
    },
  },
  113: {
    "Discarded: every tribe and army in Persia leaves, roads stay, and each affected player is overthrown there.":
      riots("persia"),
    "Bought: the buyer gains 3 rupees.": (id) =>
      assert.equal(bought(table([{}, {}]), id).players[0].rupees, 7),
    "Persian Influence does not make it free.": (id) => {
      const s = market(table([{ court: [68], rupees: 1 }, {}]), 0, 2, id);
      none(offers(s, `buy:${id}`));
    },
  },
  114: {
    "Discarded: each player with cards in hand chooses one to discard; an empty hand skips.":
      (id) => {
        const s = dropped(table([{ hand: [9, 13] }, {}, { hand: [16] }]), id);
        assert.deepEqual(
          [s.pending[0].p, ids(s)],
          [0, ["discard:9", "discard:13"]],
        );
        const next = act(s, "discard:13");
        assert.deepEqual([next.pending[0].p, ids(next)], [2, ["discard:16"]]);
        const now = act(next, "discard:16");
        assert.deepEqual(
          now.players.map((pl) => pl.hand),
          [[9], [], []],
        );
        assert.equal(now.turn.p, 1);
      },
    "Bought: the two hands swap, including when either is empty; other players see only the hand sizes.":
      (id) => {
        for (const [a, b] of [
          [[9, 13], [16]],
          [[], [16]],
          [[9], []],
          [[], []],
        ]) {
          const s = bought(table([{ hand: a }, { hand: b }, {}]), id);
          const now = act(s, "swap:1");
          assert.deepEqual([now.players[0].hand, now.players[1].hand], [b, a]);
          const view = viewFor(now, 2);
          assert.deepEqual(
            view.players.map((pl) => [pl.hand, pl.handCount]),
            [
              [null, b.length],
              [null, a.length],
              [[], 0],
            ],
          );
          const said = now.log
            .slice(s.log.length)
            .map((e) => JSON.stringify(e))
            .join();
          for (const card of [...a, ...b])
            assert.ok(!said.includes(CARDS[card].name));
        }
      },
    "The swap cannot be undone.": (id) => {
      const s = startSession(bought(table([{ hand: [9] }, {}, {}]), id));
      assert.throws(() => undo(play(s, 0, "swap:1"), 0), /exchanged/);
    },
  },
  115: {
    "Discarded: favored suit becomes intelligence.": (id) =>
      suitEvent(id, "intelligence"),
    "Bought: the chosen suit is favored at once, and suit icons on played cards and discarded events do nothing.":
      (id) => {
        let s = table([{ hand: [32, 31], loyalty: "british" }, {}]);
        s = act(bought(s, id), "suit:economic");
        assert.equal(s.favored, "economic");
        assert.equal(act(s, "play:31:left").favored, "economic");
        s = structuredClone(s);
        market(s, 0, 0, 105);
        assert.equal(act(s, "end").favored, "economic");
      },
    "After the next check the suit stays until an icon changes it.": (id) => {
      const s = runCheck(
        act(bought(table([{ hand: [31] }, {}]), id), "suit:economic"),
      );
      assert.equal(s.favored, "economic");
      assert.equal(act(s, "play:31:left").favored, "intelligence");
    },
  },
  116: {
    "Discarded: favored suit becomes political, unless Pashtunwali Values is active.":
      (id) => suitEvent(id, "political"),
    "Bought: the buyer picks one region; roads stay; every affected player, including the buyer, is overthrown there.":
      (id) => {
        const s = table([{ court: [7] }, { court: [5] }]);
        put(
          put(put(put(s, 0, "kabul", 2), 1, "kabul"), "russian", "kabul", 2),
          "russian",
          "kabul-punjab",
        );
        const now = act(bought(s, id), "region:kabul");
        assert.deepEqual(
          now.players.map((pl) => pl.court),
          [[], []],
        );
        assert.deepEqual(
          [at(now, "russian", "kabul"), at(now, "russian", "kabul-punjab")],
          [0, 1],
        );
        assert.equal(ids(bought(table([{}, {}]), id)).length, 6);
      },
  },
};

function suitEvent(id, suit) {
  const start = () => table([{}, {}], { favored: "economic" });
  assert.equal(dropped(start(), id).favored, suit);
  if (id !== 115) {
    const s = lasting(start(), 115, "pashtunwali-values");
    assert.equal(dropped(s, id).favored, "economic");
  }
}

for (const id of [...CHECKS, ...EVENTS])
  test(`${id} ${CARDS[id].name}`, async (t) => {
    for (const text of checks.get(id)) {
      const run = EVENT_CHECKS[id]?.[text];
      assert.ok(run, `no check is written for: ${text}`);
      await t.test(text, () => run(id));
    }
  });
