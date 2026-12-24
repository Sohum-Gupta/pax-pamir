// Undo, saving, and what each seat is allowed to see.
import { test } from "node:test";
import { CARDS } from "../game/data.js";
import { actorOf } from "../game/engine.js";
import {
  canTravel,
  load,
  play,
  redo,
  save,
  startSession,
  undo,
} from "../game/history.js";
import { viewFor } from "../game/view.js";
import { act, assert, deck, market, put, table } from "./helpers.js";

const none = (list) => assert.deepEqual(list, []);

test("undo and redo restore the exact state", () => {
  const start = startSession(
    market(table([{ court: [61] }, {}]), 1, 0, undefined, 1),
  );
  const first = start.game.market[0][2].card;
  const one = play(start, 0, `buy:${first}`);
  const two = play(one, 0, "act:61:tax");
  assert.deepEqual(undo(two, 0).game, one.game);
  const back = undo(undo(two, 0), 0);
  assert.deepEqual(back.game, start.game);
  assert.equal(back.revision, 4);
  assert.deepEqual(redo(redo(back, 0), 0).game, two.game);
  assert.throws(() => undo(back, 0), /begun/);
  assert.throws(() => undo(two, 1), /not your decision/);
  none(play(back, 0, "act:61:tax").redo);
});

test("undo never crosses a card draw, a paid bribe or another player's decision", () => {
  const s = table([{}, {}]);
  const drawn = play(
    play(startSession(s), 0, `buy:${s.market[0][0].card}`),
    0,
    "end",
  );
  assert.throws(() => undo(drawn, 1), /drawn/);
  const quiet = play(startSession(deck(table([{}, {}]), [])), 0, "end");
  assert.throws(() => undo(quiet, 1), /another player/);
  const asked = play(
    startSession(put(table([{ hand: [9] }, {}]), 1, "kabul", 2)),
    0,
    "play:9:left",
  );
  assert.ok(canTravel(asked, 0).undo);
  assert.throws(() => undo(play(asked, 0, "pay"), 0), /bribe/);
  const answered = play(play(asked, 0, "offer:1"), 1, "refuse");
  assert.throws(() => undo(answered, 0), /another player/);
});

test("ending a turn can be undone while cards are still being discarded", () => {
  const s = play(
    startSession(table([{ court: [9, 13, 16, 61] }, {}])),
    0,
    "end",
  );
  assert.equal(s.game.pending[0].type, "trimCourt");
  assert.equal(undo(s, 0).game.pending[0].type, "main");
});

test("a saved game loads, and one from another version is refused", () => {
  const s = play(
    startSession(market(table([{ court: [61] }, {}]), 1, 0, undefined, 1)),
    0,
    "act:61:tax",
  );
  assert.deepEqual(load(save(s)), s);
  const old = structuredClone(s);
  old.game.version = 0;
  assert.throws(() => load(JSON.stringify(old)), /different version/);
});

test("a view hides hands, the deck, unused cards, the seed and unfinished work", () => {
  const s = table([{ hand: [9, 13] }, { hand: [61] }, {}]);
  const secret = ["deck", "unused", "rng", "pending", "bank", "commit"];
  for (const seat of [0, 1, 2, null]) {
    const view = viewFor(s, seat);
    for (const key of secret) assert.ok(!(key in view), key);
    assert.deepEqual(
      view.players.map((pl) => pl.hand),
      [[9, 13], [61], []].map((h, p) => (p === seat ? h : null)),
    );
    const text = JSON.stringify(view);
    for (const id of [
      ...(seat === 0 ? [61] : seat === 1 ? [9, 13] : [9, 13, 61]),
      ...s.deck,
    ])
      assert.ok(
        !text.includes(`"${CARDS[id].name}`) &&
          !text.includes(`Play ${CARDS[id].name}`),
        CARDS[id].name,
      );
    assert.equal(view.decision.choices.length > 0, seat === 0);
  }
  const open = viewFor(
    table([{ hand: [9] }, {}], { options: { openHands: true } }),
    1,
  );
  assert.deepEqual(open.players[0].hand, [9]);
});

test("a bribe about a hidden card is only described to the players it concerns", () => {
  const s = act(
    put(table([{ hand: [9] }, {}, {}]), 1, "kabul", 2),
    "play:9:left",
  );
  for (const seat of [1, 2])
    assert.ok(!JSON.stringify(viewFor(s, seat)).includes(CARDS[9].name));
  const asked = act(s, "offer:0");
  assert.equal(actorOf(asked), 1);
  assert.equal(viewFor(asked, 1).decision.card, 9);
});

test("changing a view does not change the game", () => {
  const s = table([{ hand: [9] }, {}]);
  const copy = structuredClone(s);
  const view = viewFor(s, 0);
  view.players[0].hand.push(1);
  view.market[0][0].card = null;
  view.log.push("x");
  assert.deepEqual(s, copy);
});
