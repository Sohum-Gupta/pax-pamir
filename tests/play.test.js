// The program behind the Mac app, with stand-ins for Cloudflare's tunnel program
// and for the Mac's "open" command.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("../scripts/play.js", import.meta.url));
const freePort = () =>
  new Promise((done) => {
    const server = createServer().listen(0, () => {
      const { port } = server.address();
      server.close(() => done(port));
    });
  });

test("the app's host opens a table, replaces a lost address and stops with the app", async () => {
  const dir = mkdtempSync(join(tmpdir(), "pax-pamir-"));
  const tunnel = join(dir, "tunnel");
  // Each start has a new address, and the first one is lost at once.
  writeFileSync(
    tunnel,
    `#!/bin/sh
n=$(cat "${dir}/count" 2>/dev/null || echo 0); echo $((n + 1)) > "${dir}/count"
echo "https://try-$n.trycloudflare.com" >&2
echo "Registered tunnel connection" >&2
[ $n = 0 ] && sleep 1 && exit 1
exec sleep 60
`,
    { mode: 0o755 },
  );
  writeFileSync(join(dir, "open"), "#!/bin/sh\n", { mode: 0o755 });
  // Answers the question whether the new name can be looked up yet.
  const lookup = join(dir, "lookup.mjs");
  writeFileSync(
    lookup,
    `const real = fetch;
globalThis.fetch = async (url, ...rest) =>
  String(url).startsWith("https:") ? Response.json({ Status: 0, Answer: [1] }) : real(url, ...rest);`,
  );
  const port = await freePort();
  const child = spawn(
    process.execPath,
    ["--no-warnings", "--import", lookup, script, "--app"],
    {
      env: {
        ...process.env,
        PORT: port,
        DATA_DIR: dir,
        CLOUDFLARED: tunnel,
        PATH: `${dir}${delimiter}${process.env.PATH}`,
      },
    },
  );
  const stopped = new Promise((done) => child.on("exit", done));
  let said = "";
  child.stdout.on("data", (x) => (said += x));
  child.stderr.on("data", (x) => (said += x));
  const until = async (look) => {
    for (let i = 0; i < 200; i++) {
      const found = await look();
      if (found) return found;
      await new Promise((r) => setTimeout(r, 50));
    }
    assert.fail(`This never happened. It said:\n${said}`);
  };
  try {
    await until(() => said.includes(`@ready http://localhost:${port}/`));
    const base = `http://localhost:${port}/api/rooms`;
    const friend = { "cf-connecting-ip": "192.0.2.1" };
    const open = (headers) =>
      fetch(base, {
        method: "POST",
        headers,
        body: JSON.stringify({ name: "Ana" }),
      }).then((x) => x.json());
    const { key, room } = await open();
    const look = () =>
      fetch(`${base}/${room.id}`, {
        headers: { authorization: `Bearer ${key}` },
      }).then((x) => x.json());
    const address = (n) => `https://try-${n}.trycloudflare.com`;
    await until(async () => (await look()).address === address(0));
    const later = await until(async () => {
      const now = await look();
      return now.address === address(1) && now;
    });
    assert.equal(later.opening, false);

    assert.ok(!said.includes("@guests"), "the app itself is not a guest");
    await open(friend);
    await until(() => said.includes("@guests yes"));

    // The browser's page hands over, and no other website can.
    child.stdin.write("browser\n");
    const send = (origin) =>
      fetch("http://localhost:3000/hand-over", {
        method: "POST",
        headers: { origin },
        body: '{"pax-pamir-name":"Ana"}',
      }).then(
        (x) => x.status,
        () => 0,
      );
    if (await until(() => said.includes("busy") || send("https://a.example"))) {
      if (!said.includes("busy")) {
        assert.equal(await send("https://a.example"), 403);
        assert.equal(await send("http://localhost:3000"), 204);
        await until(() => said.includes('@browser {"pax-pamir-name":"Ana"}'));
      }
    }
    child.stdin.end();
    assert.equal(await stopped, 0);
  } finally {
    child.kill("SIGKILL");
    rmSync(dir, { recursive: true });
  }
});
