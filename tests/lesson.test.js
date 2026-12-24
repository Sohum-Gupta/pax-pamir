// Every step of the lesson has to be possible under the real rules, and what it
// says about the table has to be true there.
import assert from "node:assert/strict";
import test from "node:test";
import { CARDS } from "../game/data.js";
import {
  CHAPTERS,
  advance,
  back,
  lessonView,
  newLesson,
  retry,
  standing,
} from "../game/lesson.js";
import { influence } from "../game/state.js";

const SOLUTIONS = [
  ["act:6:build", "place:kabul", "play:74:left", "buy:103"],
  // The check also comes by itself when the turn ends.
  ["play:74:left", "act:6:build", "place:kabul", "end"],
];
/** Walks a chapter, calling `visit` at every step, and returns what follows. */
function walk(chapter, visit = () => {}, pick = (choices) => choices[0]) {
  let lesson = newLesson(chapter);
  while (lesson.chapter === chapter && !lesson.done) {
    const now = lessonView(lesson);
    visit(now, lesson);
    if (now.step.goal) {
      for (const id of SOLUTIONS[0]) lesson = advance(lesson, id);
      continue;
    }
    lesson = advance(
      lesson,
      now.act ? pick(now.view.decision.choices).id : null,
    );
  }
  return lesson;
}

CHAPTERS.forEach(({ title }, chapter) =>
  test(`Lesson ${chapter + 1}, ${title}: every step can be played`, () => {
    for (const pick of [(c) => c[0], (c) => c.at(-1)]) {
      const after = walk(
        chapter,
        ({ view, act, step }) => {
          if (act) assert.ok(view.decision.choices.length, step.say);
          for (const [, name] of step.say.matchAll(/\*\*(.+?)\*\*/g)) {
            // A card in bold has to be somewhere the player can see it.
            const card = Object.values(CARDS).find((c) => c.name === name);
            if (!act || !card) continue;
            const seen = [
              ...view.market.flat().map((x) => x.card),
              ...view.players.flatMap((pl) => [
                ...pl.court.map((x) => x.card),
                ...(pl.hand ?? []),
              ]),
            ];
            assert.ok(seen.includes(card.id), `${name} is not on the table`);
          }
        },
        pick,
      );
      assert.equal(after.done ? CHAPTERS.length : after.chapter, chapter + 1);
    }
  }),
);

const at = (chapter, words) => {
  let found = null;
  walk(chapter, (now, lesson) => {
    if (now.step.say.includes(words)) found ??= standing(lesson).game;
  });
  assert.ok(found, `no step says "${words}"`);
  return found;
};
const points = (s) => s.players.map((pl) => pl.vp);
test("What the lesson claims about the table is true", () => {
  const seen = (chapter, words) => {
    let view = null;
    walk(chapter, (now) => {
      if (now.step.say.includes(words)) view ??= now.view;
    });
    return view;
  };
  const taken = seen(1, "Blue just took");
  assert.equal(taken.players[1].rupees, 5);
  assert.ok(!taken.market.flat().some((x) => x.card === 59));
  assert.equal(seen(2, "red ring").rulers.herat, 0);
  assert.equal(seen(3, "lead of three").dominant, null);
  assert.deepEqual(
    seen(4, "Baluchi Chiefs").players[1].court.map((x) => x.card),
    [52],
  );
  assert.equal(seen(4, "no ruler").rulers.kandahar, null);
  assert.deepEqual(
    seen(5, "held hostage").players[1].court.map((x) => x.hostage),
    [
      { to: 0, amount: 1 },
      { to: 0, amount: 1 },
    ],
  );
  assert.equal(influence(at(5, "from 1 to 2"), 0), 2);
  assert.equal(seen(6, "lead of four").dominant, "british");
  assert.deepEqual(points(at(6, "Most influence got")), [5, 3, 0]);
  assert.equal(seen(6, "would **fail**").dominant, null);
  assert.deepEqual(points(at(6, "most cylinders got")), [6, 3, 3]);
  assert.deepEqual(seen(7, "Tan's three tribes").checkNow, [1, 0, 3]);
});

test("The puzzle has its solutions, and says why an attempt failed", () => {
  const start = advance(newLesson(7));
  for (const solution of SOLUTIONS) {
    const after = solution.reduce(advance, start);
    assert.equal(standing(after).at, 2);
  }
  const early = advance(start, "buy:103");
  assert.match(standing(early).failed, /no coalition led by four/);
  assert.throws(() => advance(early, "end"), /not what this step/);
  assert.deepEqual(retry(early), start);
  const shared = ["act:6:build", "place:kabul", "buy:103"].reduce(
    advance,
    start,
  );
  assert.match(standing(shared).failed, /as much influence/);
});

test("Only the right move is taken, and steps can be taken back", () => {
  const lesson = advance(newLesson(1));
  assert.throws(() => advance(lesson, "buy:59"), /not what this step/);
  assert.throws(() => advance(lesson), /not what this step/);
  assert.throws(() => advance(newLesson(1), "buy:61"), /nothing to play/);
  assert.deepEqual(back(advance(lesson, "buy:61")), lesson);
  assert.deepEqual(back(newLesson(1)), newLesson(0));
  for (const chapter of [-1, 99, "map", "__proto__", null])
    assert.throws(() => standing(newLesson(chapter)), /no such chapter/);
});
