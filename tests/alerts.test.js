// Turn alerts: who gets one and when, and that a browser could read it.
import assert from "node:assert/strict";
import {
  createDecipheriv,
  createECDH,
  createPublicKey,
  hkdfSync,
  randomBytes,
  verify,
} from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { openApi } from "../server/api.js";
import { openStore } from "../server/file.js";
import { cleanPhone } from "../server/push.js";

const dirs = [];
after(() => dirs.forEach((dir) => rmSync(dir, { recursive: true })));

/** A browser that can receive alerts. */
function browser(name = "phone", origin = "https://game.example") {
  const pair = createECDH("prime256v1");
  const point = pair.generateKeys();
  const auth = randomBytes(16);
  const phone = {
    endpoint: `https://fcm.googleapis.com/fcm/send/${name}`,
    p256dh: point.toString("base64url"),
    auth: auth.toString("base64url"),
    origin,
  };
  /** Written from RFC 8291, apart from the server's code. */
  function read(body) {
    const salt = body.subarray(0, 16);
    const theirs = body.subarray(21, 21 + body[20]);
    const about = Buffer.concat([
      Buffer.from("WebPush: info\0"),
      point,
      theirs,
    ]);
    const secret = hkdfSync(
      "sha256",
      pair.computeSecret(theirs),
      auth,
      about,
      32,
    );
    const part = (what, n) =>
      Buffer.from(
        hkdfSync(
          "sha256",
          Buffer.from(secret),
          salt,
          `Content-Encoding: ${what}\0`,
          n,
        ),
      );
    const open = createDecipheriv(
      "aes-128-gcm",
      part("aes128gcm", 16),
      part("nonce", 12),
    );
    open.setAuthTag(body.subarray(-16));
    const text = Buffer.concat([
      open.update(body.subarray(21 + body[20], -16)),
      open.final(),
    ]);
    assert.equal(text.at(-1), 2);
    return JSON.parse(text.subarray(0, -1));
  }
  return { phone, read };
}

/** A server whose alerts land in `sent`, and a started table on it. */
async function table({ names = ["Ana", "Ben"], ...settings } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "pax-pamir-"));
  dirs.push(dir);
  const sent = [];
  const statuses = []; // of the next answers, or else all is well
  let api;
  let store;
  const start = () => {
    store = openStore(dir);
    api = openApi(store, {
      limits: { create: 1e6, all: 1e6 },
      awayAfter: 20,
      alertAfter: { away: 30, here: 120 },
      push: {
        pauses: [5, 5],
        newFor: 0,
        fetcher: async (url, request) => {
          sent.push({ url, ...request });
          return new Response(null, { status: statuses.shift() ?? 201 });
        },
      },
      ...settings,
    });
  };
  start();
  async function call(path, { key, body, signal } = {}) {
    const answer = await api.answer({
      method: body ? "POST" : "GET",
      url: new URL(`http://x/api/${path}`),
      headers: (name) =>
        name === "authorization" ? `Bearer ${key}` : undefined,
      visitor: "x",
      body: body && [Buffer.from(JSON.stringify(body))],
      signal: signal ?? new AbortController().signal,
    });
    return { code: answer.status, ...answer.value };
  }
  const made = await call("rooms", { body: { name: names[0] } });
  const { id } = made.room;
  const keys = [made.key];
  for (const name of names.slice(1)) {
    const body = { name, invite: made.invite };
    keys.push((await call(`rooms/${id}/join`, { body })).key);
  }
  const act = (p, action, body = {}) =>
    call(`rooms/${id}/${action}`, { key: keys[p], body });
  await act(0, "start");
  const look = (p) => call(`rooms/${id}`, { key: keys[p] });
  return {
    id,
    sent,
    act,
    look,
    answers: (...list) => statuses.push(...list),
    alerts: (p, { phone }, on = true) => act(p, "alerts", { on, phone }),
    /** Whoever is awaited makes the first move they can. Says who is next. */
    async move() {
      const { clock } = await look(0);
      const seat = await look(clock.actor);
      const { id: choice } = seat.view.decision.choices[0];
      const next = await act(clock.actor, "move", { move: seat.move, choice });
      assert.equal(next.code, 200, next.error);
      return next.clock.actor;
    },
    /** Keeps a page open at seat `p`, until the function it gives is called. */
    open(p, hidden = false) {
      const gone = new AbortController();
      const { signal } = gone;
      const path = `rooms/${id}/wait${hidden ? "?hidden" : ""}`;
      (async () => {
        let since = "";
        while (!signal.aborted) {
          const sign = `${path}${hidden ? "&" : "?"}since=${since}`;
          const news = await call(sign, { key: keys[p], signal });
          since = news.stamp ?? since;
        }
      })();
      return () => gone.abort();
    },
    restart() {
      api.close();
      store.close();
      start();
    },
    close() {
      api.close();
      store.close();
    },
  };
}
/** Waits for as many alerts as there should be, and a little for more. */
async function sentIs(t, count) {
  for (let i = 0; i < 500 && t.sent.length < count; i++) await sleep(10);
  await sleep(150);
  assert.equal(t.sent.length, count);
}
const first = async (t) => (await t.look(0)).clock.actor;

test("an alert reaches the player whose turn it is, and only a browser can read it", async () => {
  const t = await table();
  const p = 1 - (await first(t)); // whoever is next
  const mine = browser();
  assert.equal((await t.alerts(p, mine)).code, 200);
  while ((await t.move()) !== p);
  await sentIs(t, 1);
  const [{ url, headers, body }] = t.sent;
  assert.equal(url, mine.phone.endpoint);
  assert.deepEqual(mine.read(body), {
    table: t.id,
    title: "It is your turn",
    body: `Pax Pamir with ${["Ana", "Ben"][1 - p]}`,
  });
  assert.throws(() => browser().read(body));
  const [, token, key] = headers.authorization.match(/^vapid t=(.+), k=(.+)$/);
  const [head, claims, signature] = token.split(".");
  const point = Buffer.from(key, "base64url");
  const jwk = {
    kty: "EC",
    crv: "P-256",
    x: point.subarray(1, 33).toString("base64url"),
    y: point.subarray(33).toString("base64url"),
  };
  assert.ok(
    verify(
      "sha256",
      Buffer.from(`${head}.${claims}`),
      {
        key: createPublicKey({ key: jwk, format: "jwk" }),
        dsaEncoding: "ieee-p1363",
      },
      Buffer.from(signature, "base64url"),
    ),
  );
  const { aud, sub, exp } = JSON.parse(Buffer.from(claims, "base64url"));
  assert.equal(aud, "https://fcm.googleapis.com");
  assert.equal(sub, "https://game.example");
  assert.ok(exp * 1000 < Date.now() + 24 * 3600_000);
  assert.ok(headers.topic.length <= 32);
  // One alert for one turn, whatever happens in it.
  await t.act(1 - p, "chat", { text: "Your turn!" });
  await sentIs(t, 1);
  t.close();
});

test("nobody is alerted while they look, but they are once they leave", async () => {
  // Long enough that a busy machine still leaves before the alert is due.
  const t = await table({ alertAfter: { away: 30, here: 1000 } });
  const p = 1 - (await first(t));
  await t.alerts(p, browser());
  let leave = t.open(p);
  await sleep(20);
  while ((await t.move()) !== p);
  await sleep(1200);
  assert.equal(t.sent.length, 0);
  while ((await t.move()) === p);
  while ((await t.move()) !== p);
  leave(); // the phone is locked right after the other's move
  await sentIs(t, 1);
  while ((await t.move()) === p);
  leave = t.open(p, true); // a page behind other windows
  await sleep(50);
  while ((await t.move()) !== p);
  await sentIs(t, 2);
  leave();
  t.close();
});

test("an alert survives a restart, and a turn that ended needs none", async () => {
  const t = await table({ alertAfter: { away: 400, here: 400 } });
  const p = 1 - (await first(t));
  await t.alerts(p, browser());
  while ((await t.move()) !== p);
  t.restart();
  await sentIs(t, 1);
  while ((await t.move()) === p);
  while ((await t.move()) !== p);
  while ((await t.move()) === p); // at once
  await sleep(500);
  await sentIs(t, 1);
  t.close();
});

test("the computer's turns, a paused table and other seats give no alert", async () => {
  const t = await table();
  const p = 1 - (await first(t));
  const mine = browser();
  await t.alerts(1 - p, browser("other"));
  await t.alerts(p, mine);
  await t.act(0, "timer", { op: "pause" });
  await sleep(80);
  assert.equal(t.sent.length, 0);
  await t.act(0, "timer", { op: "resume" });
  await sentIs(t, 1);
  assert.deepEqual(
    t.sent.map((x) => x.url.split("/").at(-1)),
    ["other"],
  );
  await t.act(p, "auto", { seat: p, on: true });
  while ((await t.move()) !== p);
  await sentIs(t, 1);
  t.close();
});

test("a browser can turn alerts off, and one that is gone is forgotten", async () => {
  const t = await table();
  const p = 1 - (await first(t));
  const [one, two] = [browser("one"), browser("two")];
  await t.alerts(p, one);
  await t.alerts(p, one);
  await t.alerts(p, two);
  await t.alerts(p, two, false);
  const to = (x) => t.act(p, "test-alert", { endpoint: x.phone.endpoint });
  assert.equal((await to(one)).result, "sent");
  assert.equal((await to(two)).result, "gone");
  assert.equal(t.sent.length, 1);
  t.answers(410, 503); // new to the service, which is also busy
  assert.equal((await to(one)).result, "sent");
  assert.equal(t.sent.length, 4);
  t.answers(410, 410, 410);
  assert.equal((await to(one)).result, "gone");
  assert.equal((await to(one)).result, "gone");
  while ((await t.move()) !== p);
  await sentIs(t, 7);
  t.close();
});

test("a browser that its service does not know yet is not forgotten", async () => {
  let status = 410;
  const fetcher = async () => new Response(null, { status });
  const t = await table({ push: { pauses: [], fetcher } });
  const { phone } = browser();
  const { endpoint } = phone;
  await t.alerts(0, { phone });
  const send = async () => (await t.act(0, "test-alert", { endpoint })).result;
  assert.equal(await send(), "gone");
  status = 201;
  assert.equal(await send(), "sent");
  t.close();
});

test("no seat sees another's address, and a new holder starts without", async () => {
  const t = await table();
  await t.alerts(1, browser("secret-address"));
  for (const p of [0, 1])
    assert.ok(!JSON.stringify(await t.look(p)).includes("secret-address"));
  await t.act(0, "relink", { seat: 1 });
  if ((await first(t)) === 0) while ((await t.move()) === 0);
  await sleep(80);
  assert.equal(t.sent.length, 0);
  t.close();
});

test("alerts go only to the services of browser makers", async () => {
  const { phone } = browser();
  const at = (endpoint) => cleanPhone({ ...phone, endpoint });
  for (const good of [
    phone.endpoint,
    "https://web.push.apple.com/Q",
    "https://updates.push.services.mozilla.com/wpush/v2/g",
    "https://wns2-par02p.notify.windows.com/w/?token=B",
  ])
    assert.ok(at(good), good);
  for (const bad of [
    "http://fcm.googleapis.com/x",
    "https://fcm.googleapis.com.evil.example/x",
    "https://evilpush.apple.com/x",
    "https://127.0.0.1/x",
    "https://fcm.googleapis.com:8443/x",
    "nonsense",
  ])
    assert.equal(at(bad), null, bad);
  assert.equal(cleanPhone({ ...phone, p256dh: "AAAA" }), null);
  assert.equal(
    cleanPhone({ ...phone, origin: "https://x.example/path" }),
    null,
  );
  assert.equal(cleanPhone(), null);
  const t = await table();
  assert.equal((await t.act(1, "alerts", { on: true })).code, 400);
  t.close();
});

test("a tunnel's old address gets nothing, as it opens nothing", async () => {
  const t = await table({ address: () => "https://new.example" });
  await t.alerts(0, browser("old", "https://old.example"));
  await t.alerts(0, browser("new", "https://new.example"));
  const to = (name) =>
    t.act(0, "test-alert", {
      endpoint: `https://fcm.googleapis.com/fcm/send/${name}`,
    });
  assert.equal((await to("old")).result, "gone");
  assert.equal((await to("new")).result, "sent");
  t.close();
});
