// Online tables over real HTTP, on a server that is restarted along the way.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { seeded } from "../game/autoplay.js";
import { createApp } from "../server/app.js";
import { openStore } from "../server/file.js";

const dir = mkdtempSync(join(tmpdir(), "pax-pamir-"));
let app;
let base;
async function open(limits = { create: 1e6, all: 1e6 }, more = {}) {
  app = createApp({ dir, limits, botDelay: 1, ...more });
  await new Promise((done) => app.server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${app.server.address().port}`;
}
before(() => open());
after(async () => {
  await app.close();
  rmSync(dir, { recursive: true });
});

async function call(path, { key, body, headers } = {}) {
  const response = await fetch(`${base}/api/${path}`, {
    method: body ? "POST" : "GET",
    headers: { ...(key && { authorization: `Bearer ${key}` }), ...headers },
    body: body && JSON.stringify(body),
  });
  return { code: response.status, ...(await response.json()) };
}
/** A table with these people, as functions that act for each seat. */
async function table(...names) {
  const made = await call("rooms", { body: { name: names[0] } });
  assert.equal(made.code, 201);
  const { id } = made.room;
  const keys = [made.key];
  for (const name of names.slice(1)) {
    const body = { name, invite: made.invite };
    const joined = await call(`rooms/${id}/join`, { body });
    assert.equal(joined.code, 200);
    keys.push(joined.key);
  }
  return {
    id,
    keys,
    invite: made.invite,
    look: (p) => call(`rooms/${id}`, { key: keys[p] }),
    act: (p, action, body = {}) =>
      call(`rooms/${id}/${action}`, { key: keys[p], body }),
  };
}
const until = async (look, good) => {
  for (let i = 0; i < 500; i++) {
    const x = await look();
    if (good(x)) return x;
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.fail("This never happened.");
};

test("seats need the invitation, a free name and an open lobby", async () => {
  const t = await table("Ana", "Ben");
  const join = (body) => call(`rooms/${t.id}/join`, { body });
  assert.equal((await join({ name: "Cy", invite: "wrong" })).code, 403);
  assert.equal((await join({ name: "ana", invite: t.invite })).code, 409);
  assert.equal((await join({ name: " ", invite: t.invite })).code, 400);
  assert.equal((await call(`rooms/${t.id}`)).code, 403);
  assert.equal((await call("rooms/nope", { key: "x" })).code, 404);
  assert.equal((await t.act(1, "start")).code, 403);
  assert.equal((await t.act(1, "constructor")).code, 404);
  assert.equal((await t.act(0, "start")).code, 200);
  assert.equal((await join({ name: "Cy", invite: t.invite })).code, 409);
});

test("the host can change the lobby, and a removed player is out", async () => {
  const t = await table("Ana", "Ben");
  await t.act(0, "bot");
  const now = await t.act(0, "options", {
    options: { openHands: true, junk: 1 },
  });
  assert.deepEqual(Object.keys(now.options).sort(), [
    "claimTaxesEmptyCourts",
    "openHands",
    "spyTrack",
  ]);
  assert.equal((await t.act(1, "remove", { seat: 2 })).code, 403);
  const after = await t.act(0, "remove", { seat: 1 });
  assert.deepEqual(
    after.seats.map((x) => x.name),
    ["Ana", "Maya"],
  );
  assert.equal((await t.look(1)).code, 403);
});

test("a whole game keeps hands private and survives a restart", async () => {
  const t = await table("Ana", "Ben", "Cy");
  await t.act(0, "start");
  const rng = seeded(4);
  let moves = 0;
  let undone = 0;
  for (;;) {
    const views = await Promise.all([0, 1, 2].map(t.look));
    views.forEach((x, p) => {
      assert.equal(x.view.seat, p);
      x.view.players.forEach((pl, q) => assert.equal(!!pl.hand, p === q));
      for (const secret of ["deck", "rng", "unused", "pending"])
        assert.ok(!(secret in x.view));
    });
    const { actor } = views[0].view.decision;
    if (actor === null) break;
    const { move, view } = views[actor];
    const wrong = (actor + 1) % 3;
    if (moves % 40 === 0) {
      const id = view.decision.choices[0].id;
      const cheat = await t.act(wrong, "move", { move, choice: id });
      assert.equal(cheat.code, 400);
      const old = await t.act(actor, "move", { move: move - 1, choice: id });
      assert.equal(old.code, 409);
    }
    if (moves === 60) {
      await app.close();
      await open();
    }
    // The policy needs only the choices, which are in the view.
    const choice = pickFrom(view.decision.choices, rng);
    const next = await t.act(actor, "move", { move, choice });
    assert.equal(next.code, 200, next.error);
    moves++;
    if (moves % 7 === 0 && next.travel.undo) {
      const back = await t.act(actor, "undo", { move: next.move });
      assert.equal(back.move, next.move + 1);
      assert.deepEqual(back.view, view);
      const again = await t.act(actor, "redo", { move: back.move });
      assert.deepEqual(again.view, next.view);
      undone++;
    }
  }
  assert.ok(undone);
  const last = await t.look(0);
  assert.equal(last.code, 200);
  assert.ok(last.view.result.winners.length);
  const { frames } = await call(`rooms/${t.id}/replay`, { key: t.keys[1] });
  assert.deepEqual(
    frames.map((x) => x.n),
    frames.map((x) => x.n).sort((a, b) => a - b),
  );
  const logs = frames.map((x) => x.log);
  logs.forEach((n, i) => assert.ok(!i || n > logs[i - 1], "frames move on"));
  assert.equal(logs.at(-1), last.view.log.length);
  for (const { view } of frames) {
    assert.ok(view.players.every((pl) => pl.hand === null));
    assert.deepEqual(view.decision.choices, []);
  }
});
/** Mostly ends turns, so that a game stays short. */
function pickFrom(choices, rng) {
  const end = choices.find((c) => c.id === "end");
  if (end && rng() < 0.55) return end.id;
  return choices[Math.floor(rng() * choices.length)].id;
}

test("waiting answers as soon as something changes, for every seat", async () => {
  const t = await table("Ana", "Ben");
  const wait = (p, since = "") =>
    call(`rooms/${t.id}/wait?since=${since}`, { key: t.keys[p] });
  const first = await wait(1);
  assert.equal(first.me, 1);
  assert.deepEqual(
    first.seats.map((x) => x.here),
    [false, true],
  );
  let news = wait(1, first.stamp);
  await t.act(0, "start");
  const started = await news;
  assert.equal(started.status, "playing");
  news = wait(1, started.stamp);
  await t.act(0, "chat", { text: "<b>hello</b>" });
  assert.equal((await news).chat[0].text, "<b>hello</b>");
  // A stamp from before a restart is never mistaken for the current one.
  const { stamp } = await t.look(1);
  await app.close();
  await open();
  assert.notEqual((await wait(1, stamp)).stamp, stamp);
});

test("a player who lost their seat gets back in with the host's new link", async () => {
  const t = await table("Ana", "Ben");
  await t.act(0, "start");
  assert.equal((await t.act(1, "relink", { seat: 0 })).code, 403);
  assert.equal((await t.act(0, "relink", { seat: 0 })).code, 409);
  const { granted, notices } = await t.act(0, "relink", { seat: 1 });
  assert.match(notices.at(-1).text, /new link for Ben/);
  assert.equal((await t.look(1)).code, 403);
  const back = await call(`rooms/${t.id}`, { key: granted.key });
  assert.equal(back.me, 1);
  assert.ok(!("granted" in back));
});

test("computer seats and stand-ins finish a game by themselves", async () => {
  const t = await table("Ana");
  await t.act(0, "bot");
  await t.act(0, "start");
  const on = await t.act(0, "auto", { seat: 0, on: true });
  assert.ok(on.seats[0].auto);
  await until(
    () => t.look(0),
    (x) => x.view.log.length > 12,
  );
  const off = await t.act(0, "auto", { seat: 0, on: false });
  assert.equal(off.code, 200);
  await until(
    () => t.look(0),
    (x) => x.view.decision.actor === 0 && !x.seats[0].auto,
  );
  await t.act(0, "auto", { seat: 0, on: true });
  await until(
    () => t.look(0),
    (x) => x.status === "over",
  );
});

test("Wakhan takes a seat, plays by herself and leaves room for one more", async () => {
  const t = await table("Ana");
  assert.equal((await t.act(0, "wakhan")).code, 200);
  assert.equal((await t.act(0, "wakhan")).code, 409, "only one Wakhan");
  const lobby = await t.look(0);
  assert.deepEqual(
    lobby.seats.map((x) => [x.name, x.bot, x.level]),
    [
      ["Ana", false, undefined],
      ["Wakhan", true, "wakhan"],
    ],
  );
  const level = { seat: 1, level: "easy" };
  assert.equal((await t.act(0, "level", level)).code, 400);
  assert.equal((await t.act(0, "bot")).code, 200);
  assert.equal((await t.act(0, "bot")).code, 409, "three seats at most");
  const late = { name: "Cy", invite: t.invite };
  assert.equal(
    (await call(`rooms/${t.id}/join`, { body: late })).code,
    409,
    "nor can a friend sit down",
  );
  const now = await t.act(0, "start");
  assert.equal(now.view.wakhan.seat, 1);
  assert.ok(!("wakhan" in now.options));
  await t.act(0, "auto", { seat: 0, on: true });
  const end = await until(
    () => t.look(0),
    (x) => x.status === "over",
  );
  assert.ok(end.view.log.some((l) => l.wakhan));

  const full = await table("Ana", "Ben", "Cy");
  assert.equal((await full.act(0, "wakhan")).code, 409);
  assert.equal((await full.act(1, "wakhan")).code, 403);
  const named = await table("Ana", "wakhan");
  assert.equal((await named.act(0, "wakhan")).code, 409);
});

test("the computer plays on when time runs out, but not for time the server was off", async () => {
  const t = await table("Ana", "Ben");
  const config = { turn: 60 };
  assert.equal((await t.act(1, "timer", { op: "set", config })).code, 403);
  await t.act(0, "timer", { op: "set", config });
  let now = await t.act(0, "start");
  const { actor } = now.view.decision;
  const real = Date.now;
  await app.close();
  try {
    Date.now = () => real() + 3_600_000;
    await open();
    now = await t.look(0);
    assert.equal(now.move, 0);
    assert.ok(now.clock.remaining > 55_000);
    // A sleeping computer is the same, but shorter silences count.
    Date.now = () => real() + 7_200_000;
    assert.ok((await t.look(0)).clock.remaining > 55_000);
    for (const s of [25, 50, 65]) {
      Date.now = () => real() + 7_200_000 + s * 1000;
      await t.look(0);
    }
    await t.act(0, "auto", { seat: 1 - actor, on: false }); // looks again
    now = await until(
      () => t.look(0),
      (x) => x.move > 0,
    );
  } finally {
    Date.now = real;
  }
  assert.ok(now.notices.some((n) => /ran out of time/.test(n.text)));
  assert.ok(now.view.players[actor].loyalty);
});

test("a paused table takes no moves until the host resumes it", async () => {
  const t = await table("Ana", "Ben");
  await t.act(0, "start");
  await t.act(0, "timer", { op: "pause" });
  const { view, move } = await t.look(0);
  const { actor } = view.decision;
  const seat = await t.look(actor);
  const choice = seat.view.decision.choices[0].id;
  assert.equal((await t.act(actor, "move", { move, choice })).code, 409);
  await t.act(0, "timer", { op: "resume" });
  assert.equal((await t.act(actor, "move", { move, choice })).code, 200);
});

test("the host starts, changes, extends and removes the clock mid-game", async () => {
  const t = await table("Ana", "Ben");
  const { clock, view } = await t.act(0, "start");
  assert.equal(clock.remaining, null);
  assert.equal((await t.act(1, "timer", { op: "restart" })).code, 403);
  let now = await t.act(0, "timer", { op: "restart" });
  assert.equal(now.clock.config.turn, 300);
  const seat = now.clock.actor;
  const add = { op: "add", seconds: 60 };
  now = await t.act(0, "timer", { ...add, seat });
  assert.ok(now.clock.remaining > 350_000);
  assert.equal((await t.act(0, "timer", { ...add, seat: 1 - seat })).code, 409);
  const config = { turn: 0, bank: 900, increment: 20 };
  now = await t.act(0, "timer", { op: "set", config });
  assert.equal(now.clock.bank[0], 900_000);
  now = await t.act(0, "timer", { op: "stop" });
  assert.equal(now.clock.remaining, null);
  assert.equal(now.clock.last.bank, 900);
  assert.deepEqual(now.view, (await t.look(0)).view);
  assert.equal(now.view.decision.title, view.decision.title);
  assert.equal(now.notices.filter((n) => n.clock).length, 4);
});

test("a repeated request acts once, and gets a full answer", async () => {
  const key = "k".repeat(32);
  const make = () => call("rooms", { body: { name: "Ana", key } });
  const made = await make();
  assert.equal((await make()).room.id, made.room.id);
  const { id } = made.room;
  const body = { name: "Ben", invite: made.invite, key: "b".repeat(32) };
  await call(`rooms/${id}/join`, { body });
  const again = await call(`rooms/${id}/join`, { body });
  assert.equal(again.code, 200);
  assert.equal(again.room.seats.length, 2);
  const act = (action, body, p = key) =>
    call(`rooms/${id}/${action}`, { key: p, body });
  const { move, view } = await act("start", {});
  const p = view.decision.actor ? body.key : key;
  const seat = await call(`rooms/${id}`, { key: p });
  const choice = seat.view.decision.choices[0].id;
  const input = { move, choice, once: "x" };
  assert.equal((await act("move", input, p)).move, move + 1);
  const repeated = await act("move", input, p);
  assert.deepEqual([repeated.code, repeated.move], [200, move + 1]);
  await act("chat", { text: "Hi", once: "y" });
  assert.equal((await act("chat", { text: "Hi", once: "y" })).chat.length, 1);
});

test("a player who lost their browser asks at the door and is let in", async () => {
  const t = await table("Ana", "Ben", "Cy");
  const at = (path, body) => call(`rooms/${t.id}/${path}`, { body });
  const { invite } = t;
  assert.equal((await at("door", { invite: "wrong" })).code, 403);
  assert.equal((await at("door", { invite })).open, true);
  await t.act(0, "start");
  const door = await at("door", { invite });
  assert.equal(door.open, false);
  assert.deepEqual(Object.keys(door.seats[0]), ["name", "bot", "here"]);
  const key = "n".repeat(32);
  const ask = () => at("ask", { invite, seat: 1, key });
  assert.equal((await ask()).answer, "wait");
  assert.equal((await call(`rooms/${t.id}`, { key })).code, 403);
  assert.equal((await t.look(2)).asks.length, 0);
  const [{ id }] = (await t.look(0)).asks;
  const yes = { ask: id, yes: true };
  assert.equal((await t.act(2, "admit", yes)).code, 403);
  assert.equal((await t.act(0, "admit", yes)).asks.length, 0);
  assert.equal((await ask()).answer, "in");
  assert.equal((await call(`rooms/${t.id}`, { key })).me, 1);
  assert.equal((await t.look(1)).code, 403);

  // Anybody can let the host back in, and a no stays a no.
  const host = { invite, seat: 0, key: "h".repeat(32) };
  await at("ask", host);
  const [who] = (await t.look(2)).asks;
  await t.act(2, "admit", { ask: who.id, yes: false });
  assert.equal((await at("ask", host)).answer, "no");
  assert.equal((await t.look(0)).asks.length, 0);
});

test("a seat lost before the game is found again, not doubled", async () => {
  const t = await table("Ana", "Ben", "Cy");
  const { invite } = t;
  const ask = (seat, name, key) =>
    call(`rooms/${t.id}/ask`, { body: { invite, seat, name, key } });
  const key = "c".repeat(32);
  assert.equal((await ask(2, "Cy", key)).answer, "wait");
  // Seats move up when somebody leaves, and so does the question.
  await t.act(0, "remove", { seat: 1 });
  const [who] = (await t.look(0)).asks;
  assert.equal(who.seat, 1);
  assert.equal((await ask(2, "Cy", "d".repeat(32))).code, 409);
  await t.act(0, "admit", { ask: who.id, yes: true });
  assert.equal((await ask(2, "Cy", key)).answer, "in");
  const { me, seats } = await call(`rooms/${t.id}`, { key });
  assert.deepEqual([me, seats.length], [1, 2]);

  // Undo has nothing to take back in a lesson, and a seat can still go.
  await t.act(0, "learn");
  assert.equal((await t.act(0, "undo", { move: 0 })).code, 409);
  // What people said stays theirs.
  const dee = await call(`rooms/${t.id}/join`, {
    body: { invite, name: "Dee" },
  });
  for (const [who, text] of [
    [key, "from Cy"],
    [dee.key, "from Dee"],
  ])
    await call(`rooms/${t.id}/chat`, { key: who, body: { text } });
  const left = await t.act(0, "remove", { seat: 1 });
  assert.equal(left.seats.length, 2);
  assert.deepEqual(
    left.chat.map((m) => left.seats[m.seat]?.name),
    [undefined, "Dee"],
  );
});

test("a lesson goes on when the one it waited for leaves", async () => {
  await app.close();
  await open(undefined, { awayAfter: 20 });
  const t = await table("Ana", "Ben");
  await t.act(0, "learn");
  const stop = new AbortController();
  const [stay, go] = [0, 1].map(
    (p) =>
      (signal, since = "") =>
        fetch(`${base}/api/rooms/${t.id}/wait?since=${since}`, {
          headers: { authorization: `Bearer ${t.keys[p]}` },
          signal,
        }).then((r) => r.json()),
  );
  // Ana's browser keeps listening, Ben's stops.
  let on = true;
  const ana = (async () => {
    let since = "";
    while (on) since = (await stay(stop.signal, since)).stamp ?? since;
  })().catch(() => {});
  await go();
  await t.act(0, "lesson", { op: "next", step: "0.0" });
  await until(
    () => t.look(0),
    ({ lesson }) => lesson.picks.length === 1 && !lesson.ready.length,
  );
  on = false;
  stop.abort();
  await ana;
  await app.close();
  await open();
});

test("the host chooses how well a computer plays", async () => {
  const t = await table("Ana", "Ben");
  await t.act(0, "bot");
  const level = (p, level, seat = 2) => t.act(p, "level", { seat, level });
  assert.equal((await level(1, "easy")).code, 403);
  assert.equal((await level(0, "genius")).code, 400);
  assert.equal((await level(0, "easy", 1)).code, 400);
  assert.equal((await level(0, "easy")).seats[2].level, "easy");
  await t.act(0, "start");
  assert.equal((await level(0, "hard")).code, 409);
});

test("a chapter that was rewritten since starts again", async () => {
  const t = await table("Ana", "Ben");
  await t.act(0, "learn");
  await t.act(0, "lesson", { op: "chapter", chapter: 2, step: "0.0" });
  await app.close();
  const store = openStore(dir);
  const room = store.load(t.id);
  store.save({
    ...room,
    lesson: { ...room.lesson, picks: [null, "act:none", null] },
  });
  store.close();
  await open();
  const { lesson } = await t.look(1);
  assert.deepEqual([lesson.chapter, lesson.picks], [2, []]);
});

test("odd addresses are refused and do not stop the server", async () => {
  for (const path of ["a".repeat(3000), "%", "%00", "app.js/x", "nothing"])
    assert.equal((await fetch(`${base}/web/${path}`)).status, 404);
  assert.equal((await fetch(`${base}/web`)).status, 200);
});

test("a download that is broken off leaves no file open", async () => {
  const files = () => readdirSync("/dev/fd").length;
  const song = readdirSync(new URL("../web/sound/", import.meta.url)).find(
    (name) => name.endsWith(".mp3"),
  );
  const start = files();
  for (let i = 0; i < 20; i++) {
    const stop = new AbortController();
    const answer = await fetch(`${base}/web/sound/${song}`, {
      signal: stop.signal,
    });
    await answer.body.getReader().read();
    stop.abort();
  }
  await until(files, (now) => now < start + 10);
});

test("somebody else runs the table while the host is long gone", async () => {
  await app.close();
  await open(undefined, { hostAway: 30 });
  const t = await table("Ana", "Ben");
  await t.act(0, "start");
  const here = t.act.bind(null, 1, "timer", { op: "pause" });
  assert.equal((await here()).code, 403);
  const waiting = call(`rooms/${t.id}/wait?since=`, { key: t.keys[1] });
  await waiting;
  await new Promise((done) => setTimeout(done, 40));
  assert.equal((await t.look(1)).host, true);
  assert.equal((await here()).code, 200);
  await call(`rooms/${t.id}/wait?since=`, { key: t.keys[0] });
  assert.equal((await t.look(1)).host, false);
  await app.close();
  await open();
});

test("the page asks for all of its modules at once", async () => {
  const page = await (await fetch(`${base}/web/`)).text();
  const listed = [...page.matchAll(/"modulepreload" href="([^"]+)"/g)];
  const at = (path, from) => new URL(path, new URL(from, `${base}/web/`)).href;
  const found = new Set();
  const visit = async (url) => {
    if (found.has(url)) return;
    found.add(url);
    const code = await (await fetch(url)).text();
    for (const [, next] of code.matchAll(/(?:from|import) "(\.[^"]+\.js)"/g))
      await visit(at(next, url));
  };
  await visit(at("app.js", ""));
  assert.deepEqual(listed.map(([, x]) => at(x, "")).sort(), [...found].sort());
});

test("one address cannot flood the server", async () => {
  await app.close();
  await open({ create: 2, all: 5 });
  const codes = [];
  for (let i = 0; i < 6; i++) {
    const { code } = await call("rooms", { body: { name: "Ana" } });
    codes.push(code);
  }
  assert.deepEqual(codes, [201, 201, 429, 429, 429, 429]);
  await app.close();
  await open();
});

test("other sites, broken requests and private files are refused", async () => {
  const headers = { origin: "https://elsewhere.example" };
  const body = { name: "Ana" };
  assert.equal((await call("rooms", { body, headers })).code, 403);
  const broken = await fetch(`${base}/api/rooms`, {
    method: "POST",
    body: "{",
  });
  assert.equal(broken.status, 400);
  const long = { name: "x".repeat(9000) };
  assert.equal((await call("rooms", { body: long })).code, 413);
  for (const path of ["server/app.js", "var/pax-pamir.sqlite", "package.json"])
    assert.equal((await fetch(`${base}/${path}`)).status, 404);
  const page = await fetch(`${base}/web/`);
  assert.equal(page.status, 200);
  const etag = page.headers.get("etag");
  const again = await fetch(`${base}/web/`, {
    headers: { "if-none-match": etag },
  });
  assert.equal(again.status, 304);
});

test("a table can take the lesson together, then play", async () => {
  const t = await table("Ana", "Ben");
  // Both browsers are open, so the lesson waits for both.
  const stop = new AbortController();
  const waiting = [0, 1].map((p) =>
    fetch(`${base}/api/rooms/${t.id}/wait?since=`, {
      headers: { authorization: `Bearer ${t.keys[p]}` },
      signal: stop.signal,
    }).then((r) => r.json()),
  );
  await Promise.all(waiting);
  assert.equal((await t.act(1, "learn")).code, 403);
  assert.equal((await t.act(0, "lesson", { op: "next" })).code, 409);
  const { lesson } = await t.act(0, "learn");
  assert.deepEqual(lesson, { chapter: 0, picks: [], ready: [], hands: 0 });

  const next = (p, step) => t.act(p, "lesson", { op: "next", step });
  assert.deepEqual((await next(0, "0.0")).lesson.ready, [0]);
  assert.deepEqual((await next(1, "0.0")).lesson.picks, [null]);
  // A press that comes too late does not skip a step.
  assert.deepEqual((await next(1, "0.0")).lesson.picks, [null]);
  assert.deepEqual((await next(1, "0.1")).lesson.ready, [1]);
  assert.equal(
    (await t.act(1, "lesson", { op: "force", step: "0.1" })).code,
    403,
  );
  await t.act(0, "lesson", { op: "force", step: "0.1" });
  await t.act(0, "lesson", { op: "force", step: "0.2" });
  const pick = (p, choice) =>
    t.act(p, "lesson", { op: "pick", step: "0.3", choice });
  assert.equal((await pick(1, "loyalty:afghan")).code, 409);
  assert.equal((await pick(0, "end")).code, 400);
  assert.equal((await pick(0, "loyalty:afghan")).lesson.picks.length, 4);

  // The controls go round, and a friend who is late can still sit down.
  const jump = (chapter) =>
    t.act(0, "lesson", { op: "chapter", step: "0.4", chapter });
  assert.equal((await jump("map")).code, 400);
  assert.equal((await jump(1)).lesson.hands, 1);
  const body = { name: "Cy", invite: t.invite };
  assert.equal((await call(`rooms/${t.id}/join`, { body })).code, 200);
  const game = await t.act(0, "start");
  assert.equal(game.status, "playing");
  assert.equal(game.lesson, null);
  assert.equal(game.taught, true);
  assert.equal(game.view.players.length, 3);
  stop.abort();
});

test("only the host's own yes gives away the host's seat while they are here", async () => {
  const t = await table("Ana", "Ben");
  await t.act(0, "start");
  const stop = new AbortController();
  const follow = async (p, signal) => {
    let since = "";
    while (!signal.aborted)
      ({ stamp: since } = await fetch(
        `${base}/api/rooms/${t.id}/wait?since=${since}`,
        { headers: { authorization: `Bearer ${t.keys[p]}` }, signal },
      ).then((x) => x.json()));
  };
  const here = follow(0, stop.signal).catch(() => {});
  await until(
    () => t.look(1),
    (x) => x.seats[0].here,
  );
  const body = { invite: t.invite, seat: 0, key: "k".repeat(32) };
  assert.equal((await call(`rooms/${t.id}/ask`, { body })).answer, "wait");
  assert.deepEqual((await t.look(1)).asks, []);
  const [who] = (await t.look(0)).asks;
  assert.equal((await t.act(1, "admit", { ask: who.id, yes: true })).code, 403);
  assert.equal((await t.look(0)).code, 200);
  stop.abort();
  await here;
});

test("a seat is a number and nothing else", async () => {
  const t = await table("Ana", "Ben");
  await t.act(0, "start");
  for (const seat of [
    "__proto__",
    "constructor",
    "length",
    "1",
    [1],
    1.5,
    {},
  ]) {
    assert.equal((await t.act(0, "auto", { seat, on: true })).code, 409);
    assert.equal((await t.act(0, "relink", { seat })).code, 409);
    const body = { invite: t.invite, seat, key: "k".repeat(32) };
    assert.equal((await call(`rooms/${t.id}/ask`, { body })).code, 409);
  }
  assert.deepEqual(Object.keys(Array.prototype), []);
});

test("a clock or a phone that is missing is refused politely", async () => {
  const t = await table("Ana", "Ben");
  const body = { op: "set", config: null };
  assert.ok((await t.act(0, "timer", body)).code < 500);
  const phone = await t.act(0, "alerts", { on: true, phone: null });
  assert.equal(phone.code, 400);
});
