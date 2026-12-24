// Every court card, against the checks listed for it in data/cards.json. The
// expected result is read from the check's wording, which was written from the
// printed card, not from the icon data the engine uses.
import { readFile } from "node:fs/promises";
import { packed } from "../scripts/pack-cards.js";
import catalogue from "../data/cards.json" with { type: "json" };
import { test } from "node:test";
import { CARDS, COURT_CARDS } from "../game/data.js";
import { ABILITY_CHECKS } from "./abilities.js";
import {
  act,
  assert,
  at,
  ids,
  leverage,
  offers,
  put,
  settle,
  story,
  table,
  task,
} from "./helpers.js";
import {
  courtLimit,
  handLimit,
  influence,
  stars,
  winners,
} from "../game/state.js";
import { decision } from "../game/engine.js";

const checks = new Map(catalogue.courtCards.map((c) => [c.id, c.tests]));

test("data/cards.js holds the same cards as data/cards.json", async () => {
  const file = new URL("../data/cards.js", import.meta.url);
  // If this fails, run: node scripts/pack-cards.js
  assert.equal(await readFile(file, "utf8"), packed());
});

const lower = (word) => word.toLowerCase();
const other = (coalition) => (coalition === "british" ? "russian" : "british");

const GENERIC = [
  [/^Play: resolves in this order: (.*)\.$/, playsInOrder],
  [
    /^Play while loyal to another coalition: .*loyalty becomes (\w+), .*counts as 1 influence\.$/,
    playsAsPatriot,
  ],
  [/^Offers (exactly: (.*); one of them per turn|no action)\.$/, offersActions],
  [
    /^In court: court limit rises by (\d)\.$/,
    (id, n) => limitRises(id, n, courtLimit),
  ],
  [
    /^In court: hand limit rises by (\d)\.$/,
    (id, n) => limitRises(id, n, handLimit),
  ],
  [/^In court: shelters (\d) more rupees? from tax\.$/, shelters],
  [/^In court: adds (\d) to the final tie-break\.$/, breaksTies],
  [
    /^Discarding it as the owner's last (\w+) political card removes/,
    overthrows,
  ],
  [
    /^Leaving the court costs its owner 2 rupees; with 0 rupees the owner discards 2 other cards\.$/,
    repays,
  ],
  [/^Betrayed: no prize is offered\.$/, (id) => betrayed(id, null)],
  [
    /^Betrayed: the betrayer may take it as an? (\w+) prize, changing loyalty if needed\.$/,
    betrayed,
  ],
];

for (const id of COURT_CARDS)
  test(`${id} ${CARDS[id].name}`, async (t) => {
    for (const text of checks.get(id)) {
      const generic = GENERIC.find(([pattern]) => pattern.test(text));
      const special = ABILITY_CHECKS[id]?.[text];
      assert.ok(generic || special, `no check is written for: ${text}`);
      await t.test(text, () =>
        special
          ? special(id)
          : generic[1](id, ...text.match(generic[0]).slice(1)),
      );
    }
  });

function playsInOrder(id, list) {
  const { patriot } = CARDS[id];
  const loyalty = patriot ?? "russian";
  const wanted = list.split("; ").flatMap((part) => {
    let m;
    if ((m = part.match(/^favored suit becomes (\w+)$/)))
      return [`suit ${m[1]}`];
    if (part === "take 2 rupees") return ["leverage"];
    if ((m = part.match(/^(\d) tribes? in (\w+)$/)))
      return Array(+m[1]).fill(`tribe ${lower(m[2])}`);
    if ((m = part.match(/^(\d) sp(?:y|ies) on (\w+) court cards$/)))
      return Array(+m[1]).fill(`spy ${lower(m[2])}`);
    if ((m = part.match(/^(\d) (\S+) arm(?:y|ies) in (\w+)$/)))
      return Array(+m[1]).fill(
        `${m[2] === "loyalty-coloured" ? loyalty : lower(m[2])} army ${lower(m[3])}`,
      );
    if ((m = part.match(/^(\d) (\S+) roads? on borders of (\w+)$/)))
      return Array(+m[1]).fill(
        `${m[2] === "loyalty-coloured" ? loyalty : lower(m[2])} road ${lower(m[3])}`,
      );
    assert.fail(`cannot read "${part}"`);
  });
  const suit = list.match(/favored suit becomes (\w+)/)?.[1];
  const before = table([{ loyalty, hand: [id] }, {}, {}], {
    favored: suit === "political" ? "economic" : "political",
  });
  const after = settle(act(before, `play:${id}:left`));
  const seen = story(before, after).flatMap((e) => {
    if (e.suit) return [`suit ${e.suit}`];
    if (/leverage/.test(e.text)) return ["leverage"];
    if (!e.piece) return [];
    const owner = e.piece.split("-")[0];
    if (owner === "p0")
      return e.to.startsWith("card:")
        ? [`spy ${CARDS[e.to.slice(5)].region}`]
        : [`tribe ${e.to}`];
    return e.to.includes("-")
      ? [
          `${owner} road ${e.to.split("-").includes(CARDS[id].region) ? CARDS[id].region : e.to}`,
        ]
      : [`${owner} army ${e.to}`];
  });
  assert.deepEqual(seen, wanted);
  assert.equal(
    after.players[0].rupees,
    4 + (wanted.includes("leverage") ? 2 : 0),
  );
  assert.deepEqual(after.players[0].court, [id]);
  assert.equal(after.turn.actions, 1);
}

function playsAsPatriot(id, word) {
  const loyalty = lower(word);
  assert.equal(CARDS[id].patriot, loyalty);
  const from = other(loyalty);
  // An ordinary patriot of the old coalition, and one card that stays.
  const patriot = COURT_CARDS.find(
    (c) =>
      CARDS[c].patriot === from &&
      !CARDS[c].ability &&
      !CARDS[c].impactIcons.includes("leverage"),
  );
  const stays = [16, 82].find((c) => c !== id);
  const s = table([
    { loyalty: from, hand: [id], court: [patriot, stays], prizes: [7] },
    {},
  ]);
  put(s, 0, "gift:2");
  put(s, 0, "gift:6");
  assert.equal(influence(s, 0), 5);
  const after = settle(act(s, `play:${id}:right`));
  const [pl] = after.players;
  assert.equal(pl.loyalty, loyalty);
  assert.deepEqual(pl.court, [stays, id]);
  assert.deepEqual(pl.prizes, []);
  assert.equal(at(after, 0, "gift:2") + at(after, 0, "gift:6"), 0);
  assert.ok(after.discard.includes(patriot) && after.discard.includes(7));
  assert.equal(influence(after, 0), 2);
}

/** A table where every kind of action is possible for seat 0. */
function busy(id) {
  const loyalty = CARDS[id].patriot ?? "russian";
  const s = table(
    [
      { loyalty, court: [id, 8], rupees: 12 },
      { loyalty: other(loyalty), court: [id === 16 ? 82 : 16], rupees: 9 },
    ],
    { favored: CARDS[id].suit === "political" ? "economic" : "political" },
  );
  put(s, 0, "herat", 1);
  put(s, loyalty, "herat", 4);
  put(s, loyalty, "herat-kabul", 1);
  put(s, other(loyalty), "herat", 3);
  put(s, 0, 8, 1);
  s.market[0][0].rupees += 5;
  s.bank += 5;
  return s;
}
function offersActions(id, _, list) {
  const s = busy(id);
  const mine = offers(s, `act:${id}:`);
  if (!list) return assert.deepEqual(mine, []);
  const wanted = list.split(/, (?=[a-z])/);
  assert.deepEqual(
    mine,
    wanted.map((x) => `act:${id}:${x.split(" ")[0]}`),
  );
  for (const text of wanted) {
    const [action] = text.split(" ");
    let now = act(s, `act:${id}:${action}`);
    assert.equal(
      now.turn.actions,
      CARDS[id].ability?.key.match(/savvy|irregulars/) ? 2 : 1,
    );
    const upTo = Number(text.match(/up to (\d)/)?.[1]);
    if (action === "tax" || action === "move")
      assert.equal(decision(now, 0).left, upTo);
    if (action === "battle") {
      now = act(now, "battle:herat");
      assert.equal(decision(now, 0).left, Math.min(upTo, 5));
    }
    if (action === "build") {
      for (let i = 0; i < upTo; i++) now = act(now, "place:herat");
      if (task(now) === "infrastructure") now = act(now, "place:herat");
      assert.equal(now.players[0].rupees, 12 - 2 * upTo);
    }
    if (action === "gift")
      assert.deepEqual(ids(now), ["gift:2", "gift:4", "gift:6"]);
    if (action === "betray") {
      assert.match(text, /cost 2/);
      now = act(now, "betray:8");
      assert.equal(now.players[0].rupees, 10);
    }
    while (task(now) !== "main")
      now = act(now, ids(now).find((x) => x === "done") ?? ids(now)[0]);
    assert.deepEqual(offers(now, `act:${id}:`), [], "acts once per turn");
  }
}

function limitRises(id, n, limit) {
  assert.equal(
    limit(
      table([{ court: [id], loyalty: CARDS[id].patriot ?? "afghan" }, {}]),
      0,
    ),
    limit(table([{}, {}]), 0) + Number(n),
  );
}
function shelters(id, n) {
  const loyalty = CARDS[id].patriot ?? "afghan";
  const build = (rupees) =>
    put(
      table(
        [
          { loyalty: "british", court: [90] },
          { loyalty, court: [id], rupees },
        ],
        { favored: "military" },
      ),
      0,
      CARDS[id].region,
    );
  assert.equal(stars(build(4), 1, "economic"), Number(n));
  assert.ok(!offers(build(Number(n)), "act:90:tax").length);
  assert.ok(
    offers(act(build(Number(n) + 1), "act:90:tax"), "tax:player:1").length,
  );
}
function breaksTies(id, n) {
  const loyalty = CARDS[id].patriot ?? "afghan";
  const s = table([
    { court: [id], loyalty, rupees: 0, vp: 3 },
    { rupees: 9, vp: 3 },
  ]);
  assert.equal(stars(s, 0, "military"), Number(n));
  assert.deepEqual(winners(s), [0]);
}
function overthrows(id, word) {
  const region = lower(word);
  const loyalty = CARDS[id].patriot ?? "russian";
  const enemy = other(loyalty);
  const base = () =>
    put(
      put(
        table([
          { loyalty: enemy, court: [38], rupees: 6 },
          { loyalty, court: [id], rupees: 4 },
        ]),
        1,
        region,
        2,
      ),
      0,
      id,
    );
  // Losing the card: its tribes go.
  let s = base();
  s.pending.unshift({ type: "betray", p: 0 });
  s = act(s, `betray:${id}`);
  assert.equal(at(s, 1, region), 0);
  // Losing the tribes: the card goes, and its spies go home.
  s = put(base(), enemy, region, 2);
  s = act(s, "act:38:battle", `battle:${region}`, `remove:p1@${region}`);
  assert.deepEqual(s.players[1].court, [id], "one tribe is still there");
  s = act(s, `remove:p1@${region}`);
  assert.deepEqual(s.players[1].court, []);
  assert.equal(at(s, 0, id), 0);
}
function repays(id) {
  const loyalty = CARDS[id].patriot ?? "russian";
  const lose = (rupees) => {
    const s = put(
      table([
        { rupees: 5 },
        { loyalty, court: [id, 16], hand: [9, 12], rupees },
      ]),
      0,
      id,
    );
    leverage(s, id);
    s.pending.unshift({ type: "betray", p: 0 });
    return act(s, `betray:${id}`);
  };
  assert.equal(lose(5).players[1].rupees, 3);
  let s = lose(0);
  assert.equal(task(s), "debt");
  assert.deepEqual(ids(s), ["discard:9", "discard:12", "discard:16"]);
  s = act(s, "discard:16", "discard:9");
  assert.notEqual(task(s), "debt");
  assert.deepEqual(
    [s.players[1].hand, s.players[1].court, s.players[1].rupees],
    [[12], [], 0],
  );
  assert.equal(act(lose(1), "discard:9").players[1].hand.length, 1);
}
function betrayed(id, word) {
  const prize = word && lower(word);
  const loyalty = CARDS[id].patriot ?? "russian";
  const start = (mine) => {
    const s = put(
      table([
        { loyalty: mine, rupees: 5 },
        { loyalty, court: [id] },
      ]),
      0,
      id,
    );
    put(s, 0, "gift:4");
    s.pending.unshift({ type: "betray", p: 0 });
    return act(s, `betray:${id}`);
  };
  if (!prize) {
    const s = start("afghan");
    assert.equal(task(s), "main");
    return assert.ok(s.discard.includes(id));
  }
  // Same loyalty: the prize adds to what is there.
  let s = act(start(prize), "accept");
  assert.deepEqual(
    [s.players[0].loyalty, s.players[0].prizes, influence(s, 0)],
    [prize, [id], 3],
  );
  // Another loyalty: gifts go, then the prize counts.
  s = act(start(other(prize)), "accept");
  assert.deepEqual(
    [s.players[0].loyalty, s.players[0].prizes, influence(s, 0)],
    [prize, [id], 2],
  );
  s = act(start(other(prize)), "refuse");
  assert.deepEqual(
    [s.players[0].loyalty, s.players[0].prizes, influence(s, 0)],
    [other(prize), [], 2],
  );
  assert.ok(s.discard.includes(id));
}
