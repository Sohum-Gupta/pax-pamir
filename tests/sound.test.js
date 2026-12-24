import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { playOut, seeded } from "../game/autoplay.js";
import { createGame } from "../game/engine.js";
import { createApp } from "../server/app.js";
import { soundsFor } from "../web/sound.js";

const sounds = new URL("../web/sound/", import.meta.url);

test("every move in whole games makes sounds that exist", () => {
  const heard = new Set();
  for (let seed = 1; seed <= 12; seed++) {
    const start = createGame(["Ana", "Ben", "Cy"], {}, seed);
    playOut(start, seeded(seed), (before, id, after) => {
      for (const name of soundsFor(before, after)) heard.add(name);
    });
  }
  for (const name of heard)
    assert.ok(existsSync(new URL(`${name}.mp3`, sounds)), name);
  for (const name of ["coins", "card", "block", "cylinder", "council"])
    assert.ok(heard.has(name), `${name} was never heard`);
});

test("the server sends part of a recording, which Safari insists on", async () => {
  const dir = mkdtempSync(join(tmpdir(), "pax-pamir-"));
  const app = createApp({ dir });
  await new Promise((done) => app.server.listen(0, "127.0.0.1", done));
  const url = `http://127.0.0.1:${app.server.address().port}/web/sound/tap.mp3`;
  const whole = readFileSync(new URL("tap.mp3", sounds));
  const get = async (range) => {
    const answer = await fetch(url, { headers: range ? { range } : {} });
    return [answer, Buffer.from(await answer.arrayBuffer())];
  };
  try {
    const [all, bytes] = await get();
    assert.equal(all.status, 200);
    assert.equal(all.headers.get("content-type"), "audio/mpeg");
    assert.deepEqual(bytes, whole);
    const [part, two] = await get("bytes=0-1");
    assert.equal(part.status, 206);
    assert.equal(
      part.headers.get("content-range"),
      `bytes 0-1/${whole.length}`,
    );
    assert.deepEqual(two, whole.subarray(0, 2));
    const [, tail] = await get("bytes=100-");
    assert.deepEqual(tail, whole.subarray(100));
    const [beyond] = await get(`bytes=${whole.length}-`);
    assert.equal(beyond.status, 200);
  } finally {
    await app.close();
    rmSync(dir, { recursive: true });
  }
});
