// Checks the Cloudflare version on Cloudflare's local runtime: the files, a
// whole game over the API with a restart in the middle, and a clock that runs
// out while nobody is there.
//
//   npm run test:cloud
//
// This downloads Cloudflare's tool, or give its path in WRANGLER.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { seeded } from "../game/autoplay.js";

const PORT = Number(process.env.PORT ?? 4571);
const home = `http://localhost:${PORT}`;
const data = mkdtempSync(join(tmpdir(), "pax-pamir-cloud-"));
const [program, ...first] = (
  process.env.WRANGLER ?? "npx --yes wrangler@4"
).split(" ");
let server = null;

async function start({ quiet = false } = {}) {
  server = spawn(
    program,
    [
      ...first,
      ...["dev", "--port", `${PORT}`],
      ...["--persist-to", data, "--inspector-port", "0"],
    ],
    {
      detached: true,
      env: { ...process.env, WRANGLER_SEND_METRICS: "false", CI: "true" },
      stdio: ["ignore", "ignore", "inherit"],
    },
  );
  // The front page does not touch the tables, so it wakes nothing.
  for (let i = 0; i < 120; i++) {
    const up = await fetch(quiet ? `${home}/web/` : `${home}/api/health`)
      .then((x) => x.ok)
      .catch(() => false);
    if (up) return;
    await sleep(500);
  }
  throw new Error("The server did not start.");
}
async function stop() {
  const ended = new Promise((done) => server.once("exit", done));
  process.kill(-server.pid, "SIGTERM");
  await ended;
}
async function call(path, { key, body } = {}) {
  const response = await fetch(`${home}/api/${path}`, {
    method: body ? "POST" : "GET",
    headers: key && { authorization: `Bearer ${key}` },
    body: body && JSON.stringify(body),
  });
  return { code: response.status, ...(await response.json()) };
}
async function table() {
  const made = await call("rooms", { body: { name: "Ana" } });
  assert.equal(made.code, 201);
  const { id } = made.room;
  const body = { name: "Ben", invite: made.invite };
  const { key } = await call(`rooms/${id}/join`, { body });
  const keys = [made.key, key];
  const act = (p, action, input = {}) =>
    call(`rooms/${id}/${action}`, { key: keys[p], body: input });
  const look = (p) => call(`rooms/${id}`, { key: keys[p] });
  const wait = (p, since) =>
    call(`rooms/${id}/wait?since=${since}`, { key: keys[p] });
  return { act, look, wait, id, keys };
}

try {
  await start();
  const page = await fetch(`${home}/`);
  assert.match(await page.text(), /<title>Pax Pamir/);
  assert.equal((await fetch(`${home}/server/rooms.js`)).status, 404);
  const part = await fetch(`${home}/web/sound/turn.mp3`, {
    headers: { range: "bytes=0-1" },
  });
  assert.equal(part.status, 206);
  assert.equal((await part.arrayBuffer()).byteLength, 2);

  const t = await table();
  let now = await t.act(0, "start");
  // Arriving is news too, so this waits until something else happens.
  const waiting = (async () => {
    let x = await t.wait(1, "");
    while (!x.chat.length) x = await t.wait(1, x.stamp);
    return x;
  })();
  await sleep(300);
  assert.ok((await t.look(0)).seats[1].here);
  await t.act(0, "chat", { text: "Hello" });
  assert.equal((await waiting).chat.at(-1).text, "Hello");
  // Alerts: the key is made here, and Google refuses a browser it never met.
  const { key: alertKey } = await call("alerts");
  assert.equal(Buffer.from(alertKey, "base64url").length, 65);
  const phone = {
    endpoint: "https://fcm.googleapis.com/fcm/send/nobody",
    p256dh: alertKey,
    auth: "A".repeat(22),
    origin: "https://example.com",
  };
  assert.equal((await t.act(1, "alerts", { on: true, phone })).code, 200);
  const tried = await t.act(1, "test-alert", { endpoint: phone.endpoint });
  assert.equal(tried.result, "gone");
  const random = seeded(7);
  let moves = 0;
  let slowest = 0;
  while (now.status === "playing") {
    const p = now.clock.actor;
    const seat = await t.look(p);
    const { choices } = seat.view.decision;
    const choice = choices[Math.floor(random() * choices.length)].id;
    const before = performance.now();
    now = await t.act(p, "move", { move: seat.move, choice });
    slowest = Math.max(slowest, performance.now() - before);
    assert.equal(now.code, 200, now.error);
    if (++moves === 60) {
      await stop();
      await start();
      assert.equal((await t.look(0)).move, now.move);
      assert.equal((await call("alerts")).key, alertKey);
    }
  }
  const { frames } = await call(`rooms/${t.id}/replay`, { key: t.keys[0] });
  assert.equal(now.status, "over");
  console.log(
    `A game of ${moves} moves, ${frames.length} in the replay, slowest answer ${Math.round(slowest)} ms.`,
  );

  const late = await table();
  await late.act(0, "timer", { op: "set", config: { turn: 30 } });
  now = await late.act(0, "start");
  await stop();
  await start({ quiet: true });
  await sleep(36_000);
  const then = Date.now();
  now = await late.look(0);
  const news = now.notices.find((n) => /ran out of time/.test(n.text));
  assert.ok(news, "The clock did not run out.");
  assert.ok(then - news.at > 500, "It only ran out when somebody looked.");
  console.log("A clock ran out while nobody was there.");
} finally {
  await stop();
  rmSync(data, { recursive: true, force: true });
}
