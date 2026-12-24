// The checks for cards with a special ability, by card id and by the wording
// in data/cards.json. court-cards.test.js runs them and fails if one is missing.
import { rulerOf, spyTrack } from "../game/state.js";
import { decision } from "../game/engine.js";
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
  put,
  settle,
  table,
  task,
} from "./helpers.js";

const none = (list) => assert.deepEqual(list, []);
/** Seat 0 (afghan) starts an action with an ordinary card. */
const begin = (s, action, left = 2) => {
  s.pending.unshift({ type: action, p: 0, left });
  return s;
};
/** Runs a Dominance Check; the others are still in the deck. */
function runCheck(s) {
  s.pending.unshift({ type: "rebuke", p: 0 }, { type: "dominanceCheck" });
  return act(s, "region:punjab");
}

// ---- 15 and 83: Bodyguards
const bodyguards = {
  "No player, including the owner, can betray the owner's political cards.": (
    id,
  ) => {
    const s = table([
      { court: [id, 90], rupees: 5 },
      { court: [93], rupees: 5 },
      { rupees: 5 },
    ]);
    for (const p of [0, 1, 2]) {
      const now = structuredClone(s);
      put(now, p, 90);
      put(now, p, 93);
      now.pending.unshift({ type: "betray", p });
      assert.deepEqual(ids(now), ["betray:93"]);
    }
  },
  "The owner's non-political cards, including this one, can be betrayed.": (
    id,
  ) => {
    const s = put(
      put(put(table([{ rupees: 5 }, { court: [id, 90, 13] }]), 0, id), 0, 90),
      0,
      13,
    );
    assert.deepEqual(ids(begin(s, "betray")), [`betray:${id}`, "betray:13"]);
  },
  "Protection ends as soon as this card leaves the court.": (id) => {
    let s = put(put(table([{ rupees: 9 }, { court: [id, 90] }]), 0, id), 0, 90);
    s = act(begin(s, "betray"), `betray:${id}`);
    assert.deepEqual(ids(begin(s, "betray")), ["betray:90"]);
  },
};

// ---- 41 and 72: Safe House. Seat 0 battles on card 9 in seat 2's court.
const raid = (id, spies = 1, rank = 2) => {
  const s = table([{}, { court: [id] }, { court: [9] }]);
  put(s, 0, 9, 3);
  put(s, 1, 9, spies);
  return act(begin(s, "battle", rank), "battle:card:9");
};
const safeHouse = {
  "The owner is asked once per spy removed in battle, and may decline.": (
    id,
  ) => {
    let s = act(raid(id, 2), "remove:p1@card:9", "remove:p1@card:9");
    assert.equal(decision(s, 1).choices.length, 2);
    s = act(s, `place:card:${id}`);
    assert.equal(task(s), "safeHouse");
    s = act(s, "decline");
    assert.equal(task(s), "main");
    assert.equal(at(s, 1, id), 1);
    assert.equal(at(s, 1, "supply"), 9);
  },
  "A spy removed from this card may return to it.": (id) => {
    const s = put(put(table([{}, { court: [id] }]), 0, id), 1, id);
    const after = act(
      begin(s, "battle"),
      `battle:card:${id}`,
      `remove:p1@card:${id}`,
      `place:card:${id}`,
    );
    assert.equal(at(after, 1, id), 1);
  },
  "Not offered when the spy was lost to a discard or betrayal.": (id) => {
    const s = put(put(table([{ rupees: 4 }, { court: [id, 9] }]), 0, 9), 1, 9);
    const after = act(begin(s, "betray"), "betray:9");
    assert.equal(task(after), "main");
    assert.equal(at(after, 1, "supply"), 10);
  },
  "An owner of both Safe Houses chooses which one.": () => {
    const s = raid(41);
    s.players[1].court.push(72);
    s.unused = s.unused.filter((x) => x !== 72);
    s.deck = s.deck.filter((x) => x !== 72);
    const after = act(s, "remove:p1@card:9");
    assert.deepEqual(ids(after), ["place:card:41", "place:card:72", "decline"]);
    assert.equal(at(act(after, "place:card:72"), 1, 72), 1);
  },
};

export const ABILITY_CHECKS = {
  1: {
    "A battle on any court card, not only this one, cannot select this player's spies.":
      () => {
        const s = table([{}, { court: [1] }, { court: [9] }]);
        for (const p of [0, 1, 2]) put(s, p, 9);
        assert.deepEqual(ids(act(begin(s, "battle"), "battle:card:9")), [
          "remove:p2@card:9",
          "done",
        ]);
      },
    "A battle site whose only enemy spies are protected is not offered.":
      () => {
        const s = table([{ court: [39] }, { court: [1, 9] }], {
          favored: "military",
        });
        put(put(s, 0, 9), 1, 9);
        none(offers(s, "act:39:battle"));
      },
    "Discarding or betraying a card still returns this player's spies on it.":
      () => {
        const s = put(put(table([{}, { court: [1, 9] }]), 0, 9), 1, 9);
        assert.equal(at(act(begin(s, "betray"), "betray:9"), 1, "supply"), 10);
      },
  },
  3: {
    "After a successful check: blocks are cleared first, then two Afghan armies stand in Kabul.":
      () => {
        const s = table([
          { loyalty: "british" },
          { loyalty: "afghan", court: [3], vp: 3 },
        ]);
        put(
          put(put(s, "british", "herat", 6), "afghan", "kabul", 2),
          "russian",
          "herat-kabul",
        );
        const after = runCheck(s);
        assert.equal(after.players[0].vp, 5);
        assert.equal(at(after, "afghan", "kabul"), 2);
        assert.equal(
          at(after, "afghan", "supply") +
            at(after, "british", "supply") +
            at(after, "russian", "supply"),
          34,
        );
      },
    "After an unsuccessful check: two Afghan armies are added.": () => {
      const s = put(
        table([{}, { loyalty: "afghan", court: [3] }]),
        "afghan",
        "kabul",
        1,
      );
      assert.equal(at(runCheck(s), "afghan", "kabul"), 3);
    },
    "Not triggered when the check ended the game.": () => {
      const s = table([{ vp: 9 }, { loyalty: "afghan", court: [3] }]);
      const after = runCheck(s);
      assert.equal(after.phase, "over");
      assert.equal(at(after, "afghan", "kabul"), 0);
    },
    "With no Afghan blocks in supply, the owner chooses blocks from play to move.":
      () => {
        const s = table([
          { loyalty: "russian" },
          { loyalty: "afghan", court: [3] },
        ]);
        put(put(s, "afghan", "herat", 11), "afghan", "herat-kabul", 1);
        put(s, "russian", "persia", 12); // no coalition is dominant
        let after = runCheck(s);
        assert.equal(decision(after, 1).type, "place");
        assert.deepEqual(ids(after), ["take:herat", "take:herat-kabul"]);
        after = act(after, "take:herat-kabul");
        // The road was just placed as an army, so only Herat is left to take.
        assert.equal(task(after), "main");
        assert.equal(at(after, "afghan", "kabul"), 2);
        assert.equal(at(after, "afghan", "herat"), 10);
      },
    "Kabul's ruler is recalculated.": () => {
      const s = table([
        { loyalty: "russian" },
        { loyalty: "afghan", court: [3] },
      ]);
      put(put(s, 0, "kabul", 2), 1, "kabul", 1);
      assert.equal(rulerOf(s, "kabul"), 0);
      assert.equal(rulerOf(runCheck(s), "kabul"), 1);
    },
  },
  5: {
    "Can tax a player who has any court card, whatever its region.": () => {
      const s = table([{ court: [5] }, { court: [98] }]);
      assert.ok(ids(begin(s, "tax")).includes("tax:player:1"));
      const without = table([{}, { court: [98] }]);
      none(
        offers(market(begin(without, "tax"), 0, 0, undefined, 1), "tax:player"),
      );
    },
    "Cannot tax a player with an empty court.": () => {
      const build = (options) =>
        market(
          begin(table([{ court: [5] }, {}], { options }), "tax"),
          0,
          0,
          undefined,
          1,
        );
      none(offers(build({}), "tax:player"));
      assert.deepEqual(
        offers(build({ claimTaxesEmptyCourts: true }), "tax:player"),
        ["tax:player:1"],
      );
    },
    "Tax shelter still applies.": () => {
      const s = table([{ court: [5] }, { court: [12], rupees: 4 }]);
      const after = act(begin(s, "tax", 3), "tax:player:1");
      assert.equal(after.players[1].rupees, 3);
      assert.equal(task(after), "main", "nothing else can be taxed");
    },
    "Gives no right to build, and collects no bribes.": () => {
      none(
        offers(
          table([{ court: [5], rupees: 9 }, {}], { favored: "political" }),
          "act:5:build",
        ),
      );
      const s = table([{ hand: [9] }, { court: [5] }]);
      assert.equal(act(s, "play:9:left").players[0].court[0], 9);
    },
    "Applies to a tax action taken with any of the owner's cards.": () => {
      const s = table([{ court: [5, 90] }, { court: [98] }]);
      assert.ok(ids(act(s, "act:90:tax")).includes("tax:player:1"));
    },
  },
  15: bodyguards,
  17: {
    "A battle in Kabul cannot select the owner's tribes.": () => {
      const s = put(
        put(
          table([{ loyalty: "afghan" }, { court: [17] }]),
          "afghan",
          "kabul",
          2,
        ),
        1,
        "kabul",
      );
      put(s, "russian", "kabul");
      assert.deepEqual(ids(act(begin(s, "battle"), "battle:kabul")), [
        "remove:russian@kabul",
        "done",
      ]);
    },
    "The owner's tribes in other regions can be selected.": () => {
      const s = put(
        put(table([{ loyalty: "afghan" }, { court: [17] }]), "afghan", "herat"),
        1,
        "herat",
      );
      assert.deepEqual(ids(act(begin(s, "battle"), "battle:herat")), [
        "remove:p1@herat",
        "done",
      ]);
    },
    "Riots in Kabul and Rebuke still remove the tribes.": () => {
      const s = put(table([{}, { court: [17] }]), 1, "kabul", 2);
      const rebuke = structuredClone(s);
      rebuke.pending.unshift({ type: "rebuke", p: 0 });
      assert.equal(at(act(rebuke, "region:kabul"), 1, "kabul"), 0);
      assert.equal(at(act(market(s, 0, 0, 112), "end"), 1, "kabul"), 0);
    },
  },
  21: {
    // Seat 0: 21 (punjab), 9 (kabul), 25 (punjab), 16 (kabul), 28 (punjab), 95.
    "One move takes a spy between any two cards of the same region.": () => {
      const s = put(table([{ court: [21, 9, 26, 16, 28, 96] }, {}]), 0, 9);
      assert.ok(ids(begin(s, "move")).includes("move:spy:card:9>card:16"));
      assert.ok(!ids(s).includes("move:spy:card:9>card:28"));
    },
    "Normal neighbours remain adjacent.": () => {
      const s = put(table([{ court: [21, 9, 26, 16, 28, 96] }, {}]), 0, 9);
      assert.ok(ids(begin(s, "move")).includes("move:spy:card:9>card:26"));
    },
    "With Well-Connected, one doubled move may combine a region hop and a normal step.":
      () => {
        const s = put(
          table([{ court: [21, 9, 26, 56, 16, 28, 96, 98] }, {}]),
          0,
          9,
        );
        // 9 hops to 16, then steps to 28.
        assert.ok(ids(begin(s, "move", 1)).includes("move:spy:card:9>card:28"));
      },
    "Does not apply to other players' spies.": () => {
      const s = put(
        table([{ court: [9, 26, 28, 96, 16] }, { court: [21] }]),
        0,
        26,
      );
      put(s, 0, 9);
      const moves = offers(begin(s, "move"), "move:spy:card:9>");
      assert.ok(!moves.includes("move:spy:card:9>card:16"));
    },
  },
  24: {
    "A hostage card is used with no bribe prompt.": () => {
      const s = put(
        table([{ court: [24, 9] }, {}], { favored: "economic" }),
        1,
        9,
        2,
      );
      market(s, 0, 0, undefined, 2);
      assert.equal(task(act(s, "act:9:tax")), "tax");
    },
    "Playing a card into a region ruled by someone else still costs a bribe.":
      () => {
        const s = put(table([{ court: [24], hand: [9] }, {}]), 1, "kabul", 2);
        assert.equal(task(act(s, "play:9:left")), "bribe");
      },
  },
  41: safeHouse,
  42: {
    "A card is played into a region ruled by someone else with no bribe prompt.":
      () => {
        const s = put(table([{ court: [42], hand: [9] }, {}]), 1, "kabul", 2);
        assert.deepEqual(act(s, "play:9:left").players[0].court, [9, 42]);
      },
    "A hostage card still costs a bribe.": () => {
      const s = put(table([{ court: [42, 9] }, {}]), 1, 9, 2);
      market(s, 0, 0, undefined, 2);
      assert.equal(task(act(s, "act:9:tax")), "bribe");
    },
  },
  43: {
    "Offered at the start of the owner's turn only, and may be declined.":
      () => {
        const s = deck(table([{ court: [43] }, { court: [39] }]), []);
        let now = act(s, "end");
        assert.equal(decision(now, 1).type, "main");
        now = act(now, "end");
        assert.deepEqual(ids(now), [
          "place:card:43",
          "place:card:39",
          "decline",
        ]);
        now = act(now, "decline");
        assert.equal(task(now), "main");
        assert.equal(at(now, 0, "supply"), 10);
      },
    "A Kandahar card holding any player's spy is not a target.": () => {
      const s = put(
        put(deck(table([{ court: [39, 44] }, { court: [43] }]), []), 0, 39),
        1,
        44,
      );
      assert.deepEqual(ids(act(s, "end")), ["place:card:43", "decline"]);
    },
    "Not offered when every Kandahar court card has a spy.": () => {
      const s = put(deck(table([{}, { court: [43] }]), []), 0, 43);
      assert.equal(task(act(s, "end")), "main");
    },
    "Costs no action.": () => {
      const s = deck(table([{}, { court: [43] }]), []);
      const now = act(s, "end", "place:card:43");
      assert.equal(now.turn.actions, 2);
      assert.equal(at(now, 1, 43), 1);
    },
  },
  51: {
    "A loyal army crosses a border that has no road.": () => {
      const s = put(
        table([{ loyalty: "british", court: [51] }, {}]),
        "british",
        "herat",
      );
      assert.equal(
        at(
          act(begin(s, "move"), "move:army:herat>kabul", "done"),
          "british",
          "kabul",
        ),
        1,
      );
    },
    "With Nationalism, the owner's tribes also move without a road.": () => {
      const s = put(
        table([{ loyalty: "british", court: [51] }, {}]),
        0,
        "herat",
      );
      none(offers(s, "move"));
      lasting(s, 110, "nationalism", 0);
      assert.ok(ids(begin(s, "move")).includes("move:tribe:herat>persia"));
    },
    "Regions that share no border remain unreachable in one move.": () => {
      const s = put(
        table([{ loyalty: "british", court: [51] }, {}]),
        "british",
        "herat",
      );
      assert.ok(!ids(begin(s, "move")).includes("move:army:herat>punjab"));
    },
  },
  54: {
    "Offered at the start of the owner's turn only, and may be declined.":
      () => {
        const s = deck(table([{ court: [54] }, { court: [61] }]), []);
        let now = act(s, "end");
        assert.equal(decision(now, 1).type, "main");
        now = act(now, "end");
        assert.deepEqual(ids(now), [
          "place:card:54",
          "place:card:61",
          "decline",
        ]);
        assert.equal(at(act(now, "decline"), 0, "supply"), 10);
      },
    "A Herat card holding any player's spy is not a target.": () => {
      const s = put(deck(table([{ court: [61] }, { court: [54] }]), []), 0, 61);
      assert.deepEqual(ids(act(s, "end")), ["place:card:54", "decline"]);
    },
    "An owner of both Blackmail cards gets one placement for each.": () => {
      const s = deck(table([{}, { court: [54, 43] }]), []);
      const now = act(s, "end", "place:card:54", "place:card:43");
      assert.equal(task(now), "main");
      assert.equal(at(now, 1, 54) + at(now, 1, 43), 2);
    },
  },
  56: {
    "One move takes a spy one or two cards along the track.": () => {
      const s = put(table([{ court: [9, 13, 16, 56, 61, 96, 98] }, {}]), 0, 56);
      assert.deepEqual(
        offers(begin(s, "move", 1), "move:spy"),
        [13, 16, 61, 96].map((id) => `move:spy:card:56>card:${id}`),
      );
    },
    "A rank 2 move action takes a single spy up to four cards.": () => {
      const s = put(
        table([{ court: [9, 13, 16, 56, 61, 96, 98, 10, 11, 60] }, {}], {}),
        0,
        9,
      );
      const now = act(
        begin(s, "move", 2),
        "move:spy:card:9>card:16",
        "move:spy:card:16>card:61",
      );
      assert.equal(at(now, 0, 61), 1);
      assert.equal(task(now), "main");
    },
    "Armies are unaffected.": () => {
      const s = put(
        table([{ loyalty: "british", court: [56] }, {}]),
        "british",
        "persia",
      );
      put(put(s, "british", "persia-herat"), "british", "herat-kabul");
      assert.deepEqual(offers(begin(s, "move"), "move:army"), [
        "move:army:persia>herat",
      ]);
    },
  },
  66: {
    "A Herat card in the last column costs 0, and no rupees are placed on other cards.":
      () => {
        const s = market(table([{ court: [66], rupees: 0 }, {}]), 0, 5, 61);
        const now = act(s, "buy:61");
        assert.deepEqual(now.players[0].hand, [61]);
        assert.equal(
          now.market.flat().reduce((n, x) => n + x.rupees, 0),
          0,
        );
      },
    "Cards to its left can still be bought this turn.": () => {
      const s = market(table([{ court: [66], rupees: 0 }, {}]), 0, 5, 61);
      const first = s.market[0][0].card;
      assert.ok(ids(act(s, "buy:61")).includes(`buy:${first}`));
    },
    "The purchase still uses an action.": () => {
      const s = market(table([{ court: [66] }, {}]), 0, 5, 61);
      assert.equal(act(s, "buy:61").turn.actions, 1);
    },
    "Rupees on the bought card are still collected.": () => {
      const s = market(table([{ court: [66], rupees: 0 }, {}]), 0, 5, 61, 3);
      assert.equal(act(s, "buy:61").players[0].rupees, 3);
    },
    "Free also when military is favored.": () => {
      const s = market(
        table([{ court: [66], rupees: 0 }, {}], { favored: "military" }),
        0,
        5,
        61,
      );
      assert.equal(act(s, "buy:61").players[0].rupees, 0);
    },
  },
  68: {
    "A Persia card costs 0 in any column, and no rupees are placed.": () => {
      for (let col = 0; col < 6; col++) {
        const now = act(
          market(table([{ court: [68], rupees: 0 }, {}]), 1, col, 75),
          "buy:75",
        );
        assert.equal(
          now.market.flat().reduce((n, x) => n + x.rupees, 0),
          0,
        );
      }
    },
    "The Riots in Persia event is not a Persia card and costs its normal price.":
      () => {
        const s = market(table([{ court: [68], rupees: 4 }, {}]), 0, 3, 113);
        assert.equal(act(s, "buy:113").players[0].rupees, 4 - 3 + 3);
      },
    "The purchase still uses an action.": () => {
      assert.equal(
        act(market(table([{ court: [68] }, {}]), 0, 5, 75), "buy:75").turn
          .actions,
        1,
      );
    },
  },
  70: {
    "A Russian patriot costs 0 in any column, and no rupees are placed.":
      () => {
        for (let col = 0; col < 6; col++) {
          const now = act(
            market(
              table([{ loyalty: "russian", court: [70], rupees: 0 }, {}]),
              0,
              col,
              100,
            ),
            "buy:100",
          );
          assert.equal(
            now.market.flat().reduce((n, x) => n + x.rupees, 0),
            0,
          );
        }
      },
    "A card whose prize is Russian but which is not a Russian patriot costs its normal price.":
      () => {
        const s = market(
          table([{ loyalty: "russian", court: [70], rupees: 4 }, {}]),
          0,
          3,
          13,
        );
        assert.equal(act(s, "buy:13").players[0].rupees, 1);
      },
    "The purchase still uses an action.": () => {
      const s = market(
        table([{ loyalty: "russian", court: [70] }, {}]),
        0,
        5,
        100,
      );
      assert.equal(act(s, "buy:100").turn.actions, 1);
    },
  },
  72: {
    "Same tests as Charles Masson (41).": (id) =>
      Object.values(safeHouse).forEach((run) => run(id)),
    "With both Safe Houses in different courts, each owner is asked only about their own spies.":
      () => {
        const s = table([{}, { court: [41] }, { court: [72, 9] }]);
        put(put(put(s, 0, 9, 3), 1, 9), 2, 9);
        const now = act(
          begin(s, "battle"),
          "battle:card:9",
          "remove:p2@card:9",
          "remove:p1@card:9",
        );
        assert.deepEqual(
          [now.pending[0].p, ids(now)],
          [1, ["place:card:41", "decline"]],
        );
        const next = act(now, "place:card:41");
        assert.deepEqual(
          [next.pending[0].p, ids(next)],
          [2, ["place:card:72", "decline"]],
        );
      },
  },
  78: {
    "Works with a build action taken on any of the owner's cards.": () => {
      const s = put(table([{ court: [78, 27], rupees: 2 }, {}]), 0, "punjab");
      const now = act(s, "act:27:build", "place:punjab");
      assert.equal(task(now), "infrastructure");
    },
    "The extra block is free and goes to a region the owner rules, or one of its borders.":
      () => {
        const s = put(table([{ court: [78], rupees: 9 }, {}]), 0, "punjab");
        const now = act(s, "act:78:build", "place:punjab", "done");
        assert.deepEqual(ids(now), [
          "place:punjab",
          "place:kabul-punjab",
          "place:kandahar-punjab",
        ]);
        assert.equal(act(now, "place:kabul-punjab").players[0].rupees, 7);
      },
    "With Nation Building the extra is still one block.": () => {
      const s = lasting(
        put(table([{ court: [78], rupees: 2 }, {}]), 0, "punjab"),
        112,
        "nation-building",
        0,
      );
      const now = act(
        s,
        "act:78:build",
        "place:punjab",
        "place:punjab",
        "place:punjab",
      );
      assert.equal(task(now), "main");
      assert.equal(at(now, "afghan", "punjab"), 3);
    },
  },
  83: {
    "Same tests as Durrani Royal Guard (15).": (id) =>
      Object.values(bodyguards).forEach((run) => run(id)),
    "A player with both keeps the protection when one is discarded.": () => {
      const s = put(
        put(table([{ rupees: 9 }, { court: [15, 83, 90] }]), 0, 15),
        0,
        90,
      );
      const now = act(begin(s, "betray"), "betray:15");
      none(offers(now, "act"));
      assert.equal(decision(begin(now, "betray"), 0).choices.length, 0);
    },
  },
  91: {
    "Its action is a bonus action under every favored suit.": (id) =>
      bonusAlways(id, "betray"),
    "Purchase prices do not change.": () => {
      const s = table([{ court: [91], rupees: 5 }, {}], {
        favored: "economic",
      });
      assert.equal(act(s, `buy:${s.market[0][5].card}`).players[0].rupees, 0);
    },
    "It still acts only once per turn.": () => {
      const s = put(
        put(table([{ court: [91, 9, 13], rupees: 8 }, {}]), 0, 9),
        0,
        13,
      );
      const now = settle(act(s, "act:91:betray", "betray:9"));
      none(offers(now, "act:91"));
    },
  },
  97: {
    "A battle in Transcaspia cannot select the owner's tribes.": () => {
      const s = put(
        put(table([{}, { court: [97] }]), "afghan", "transcaspia", 2),
        1,
        "transcaspia",
      );
      put(s, "russian", "transcaspia");
      assert.deepEqual(ids(act(begin(s, "battle"), "battle:transcaspia")), [
        "remove:russian@transcaspia",
        "done",
      ]);
    },
    "Rebuke in Transcaspia still removes the tribes.": () => {
      const s = put(table([{}, { court: [97] }]), 1, "transcaspia", 2);
      s.pending.unshift({ type: "rebuke", p: 0 });
      assert.equal(at(act(s, "region:transcaspia"), 1, "transcaspia"), 0);
    },
  },
  99: {
    "Its action is a bonus action under every favored suit.": (id) =>
      bonusAlways(id, "battle"),
    "Purchase prices do not change unless military really is the favored suit.":
      () => {
        const price = (favored) => {
          const s = table(
            [{ loyalty: "russian", court: [99], rupees: 10 }, {}],
            { favored },
          );
          return 10 - act(s, `buy:${s.market[0][5].card}`).players[0].rupees;
        };
        assert.deepEqual(
          ["political", "intelligence", "economic", "military"].map(price),
          [5, 5, 5, 10],
        );
      },
  },
};

function bonusAlways(id, action) {
  for (const favored of ["political", "intelligence", "economic", "military"]) {
    const s = table([{ loyalty: "russian", court: [id, 9], rupees: 4 }, {}], {
      favored,
    });
    put(put(put(s, 0, 9), "russian", "herat"), "british", "herat");
    s.turn.actions = 0;
    assert.equal(act(s, `act:${id}:${action}`).turn.actions, 0);
  }
}
