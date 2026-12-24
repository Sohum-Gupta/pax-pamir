// Hosts games from this computer: starts the server, opens a temporary public
// address through a Cloudflare quick tunnel (free, no account), and opens the
// table. Everything stops when this program does.
//
//   node scripts/play.js          friends can join from anywhere
//   node scripts/play.js --home   only from the same Wi-Fi
//   node scripts/play.js --app    run by the Mac app (mac/), see talkToApp
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { homedir, networkInterfaces } from "node:os";
import { join } from "node:path";
import { createApp } from "../server/app.js";

const VERSION = "2026.12.2";
const SUMS = {
  arm64: "9a01239dc2fbdb1af4b7ea7230db612069ae2e6a2ca4466ee70e18b04b7156e3",
  x64: "f64432dc7b116f78f70853900cc2bb2fd8bc2d9b38acd704b23dcdce2cacfa97",
};
const mac = process.platform === "darwin";
// Outside the game's folder, so that a newer copy finds the same tables.
const home =
  process.env.DATA_DIR ??
  (mac
    ? join(homedir(), "Library", "Application Support", "Pax Pamir")
    : join(homedir(), ".pax-pamir"));
const inApp = process.argv.includes("--app");
// The app's window remembers its seats by address, so its port stays the same
// and is one that other programs are unlikely to want.
const PORTS = { browser: 3000, app: 5859 };
const port = Number(process.env.PORT ?? PORTS[inApp ? "app" : "browser"]);
const local = `http://localhost:${port}/`;

/** The tunnel program: installed already, kept from last time, or downloaded. */
async function tunnelProgram() {
  if (process.env.CLOUDFLARED) return process.env.CLOUDFLARED;
  if (spawnSync("cloudflared", ["--version"]).status === 0)
    return "cloudflared";
  const kept = join(home, `cloudflared-${VERSION}`);
  if (existsSync(kept)) return kept;
  if (!mac) throw new Error("cloudflared is not installed");
  console.log("Getting Cloudflare's tunnel program, once (about 20 MB)...");
  const chip = process.arch === "arm64" ? "arm64" : "x64";
  const file = `cloudflared-darwin-${chip === "x64" ? "amd64" : chip}.tgz`;
  const response = await fetch(
    `https://github.com/cloudflare/cloudflared/releases/download/${VERSION}/${file}`,
  );
  if (!response.ok) throw new Error("the download failed");
  const data = Buffer.from(await response.arrayBuffer());
  if (createHash("sha256").update(data).digest("hex") !== SUMS[chip])
    throw new Error("the download is not the file we expected");
  const packed = join(home, file);
  writeFileSync(packed, data);
  if (spawnSync("tar", ["-xzf", packed, "-C", home]).status !== 0)
    throw new Error("the download could not be unpacked");
  renameSync(join(home, "cloudflared"), kept);
  return kept;
}

let tunnel = null;
let address = null;
let opening = !process.argv.includes("--home");
let closing = false;
/** Resolves once friends can reach the address, and fails if that never works. */
async function openTunnel() {
  const program = await tunnelProgram();
  if (closing) throw new Error("it is closing");
  const mine = (tunnel = spawn(
    program,
    ["tunnel", "--no-autoupdate", "--url", `http://localhost:${port}`],
    { stdio: ["ignore", "ignore", "pipe"] },
  ));
  const gone = new Promise((done) => {
    mine.on("exit", done);
    mine.on("error", done);
  });
  const url = await new Promise((done, fail) => {
    const slow = setTimeout(() => fail(new Error("no answer")), 40_000);
    gone.then(() => {
      clearTimeout(slow);
      fail(new Error("it stopped"));
    });
    let text = "";
    let found = null;
    mine.stderr.on("data", (part) => {
      // After a long sleep Cloudflare may have given the address up. The
      // program would go on asking for it forever.
      if (/Unauthorized/.test(part)) mine.kill();
      if (text === null) return;
      text += part;
      found ??= text.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/)?.[0];
      // The address works once a connection is registered behind it.
      if (!found || !text.includes("Registered tunnel connection")) return;
      text = null;
      clearTimeout(slow);
      done(found);
    });
  });
  await listed(url);
  return { url, gone };
}

/** Keeps a public address open. Calls `settled` after the first attempt. */
async function keepAddress(settled) {
  let pause = 5000;
  while (!closing) {
    let gone = null;
    try {
      const open = await openTunnel();
      address = open.url;
      gone = open.gone;
      pause = 5000;
    } catch (error) {
      tunnel?.kill();
      if (closing) return;
      console.log(`No public address yet (${error.message}).`);
      address = nearby();
    }
    opening = false;
    app.refresh();
    settled();
    if (gone) {
      await gone;
      if (closing) return;
      console.log("The public address stopped working. Getting a new one...");
      address = null;
      opening = true;
      app.refresh();
    } else {
      await new Promise((done) => setTimeout(done, pause));
      pause = Math.min(pause * 2, 300_000);
    }
  }
}

/**
 * Waits until the new name can be looked up everywhere. Opening a link before
 * that makes a network remember "not found" for a minute. So this asks a public
 * directory over HTTPS, and never this computer's own.
 */
async function listed(url) {
  const { hostname } = new URL(url);
  for (let i = 0; i < 40; i++) {
    const answer = await fetch(
      `https://cloudflare-dns.com/dns-query?name=${hostname}&type=A`,
      {
        headers: { accept: "application/dns-json" },
        signal: AbortSignal.timeout(3000),
      },
    )
      .then((x) => x.json())
      .catch(() => null);
    if (answer?.Status === 0 && answer.Answer?.length) return;
    await new Promise((done) => setTimeout(done, 750));
  }
  console.log(
    "The address is slow to appear. Give it a minute before using it.",
  );
}

/** This computer on its own network, or null. */
function nearby() {
  const found = Object.values(networkInterfaces())
    .flat()
    .find((x) => x.family === "IPv4" && !x.internal);
  return found ? `http://${found.address}:${port}` : null;
}

mkdirSync(home, { recursive: true });
// Two servers must not share the saved tables.
if (!process.env.PORT) {
  for (const other of [PORTS.browser, PORTS.app]) {
    const running = await fetch(`http://localhost:${other}/api/health`, {
      signal: AbortSignal.timeout(2000),
    })
      .then((x) => x.json())
      .catch(() => null);
    if (running?.game !== "pax-pamir") continue;
    console.log(
      other === PORTS.app
        ? "Pax Pamir is already open, in its app. Play there."
        : "Pax Pamir is already running in a Terminal window.",
    );
    if (other === PORTS.browser && !inApp) show();
    process.exit(1);
  }
}

const app = createApp({
  dir: home,
  address: () => address,
  opening: () => opening,
  visitorHeader: "cf-connecting-ip",
});
async function stop() {
  if (closing) return;
  closing = true;
  tunnel?.kill();
  await app.close();
  process.exit(0);
}
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, stop);

function show() {
  if (mac && !process.env.NO_BROWSER) spawnSync("open", [local]);
}
app.server.on("error", (error) => {
  if (error.code !== "EADDRINUSE") throw error;
  console.log(`Another program is using port ${port}. Close it and try again.`);
  process.exit(1);
});
app.server.listen(port, async () => {
  // A sleeping Mac would drop everybody.
  if (mac)
    spawn("caffeinate", ["-i", "-w", String(process.pid)], { stdio: "ignore" });
  if (inApp) talkToApp();
  if (opening) {
    console.log("Opening an address for your friends...");
    await new Promise((settled) => keepAddress(settled));
  } else address = nearby();
  if (inApp) return;
  console.log(`
Pax Pamir is running.

  You:      ${local}
  Friends:  open a table and send them its invitation link.
            ${address?.startsWith("https") ? "It works from anywhere." : "It works on the same Wi-Fi only."}

Keep this window open while you play. Closing it stops the game, and your
tables are still there next time. The friends' address is new each time, so
send them the table's link again: Menu, Players.
`);
  show();
});

/**
 * The Mac app runs this program and reads its output. Plain lines are for
 * people. Lines with an @ are news for the app: @ready <address>,
 * @guests yes|no, and @browser <what a browser held>. The app writes "browser"
 * to ask for the last one, and closes the pipe when it goes away.
 */
function talkToApp() {
  console.log(`@ready ${local}`);
  process.stdin.on("end", stop).on("error", stop);
  process.stdin.on("data", (text) => {
    if (String(text).includes("browser")) askBrowser();
  });

  let seen = -Infinity;
  let before = "no";
  app.server.on("request", ({ headers, socket }) => {
    const here = /^(::1|(::ffff:)?127\.)/.test(socket.remoteAddress ?? "");
    if (headers["cf-connecting-ip"] || !here) seen = Date.now();
  });
  // An open table asks for news at least every 25 seconds.
  setInterval(() => {
    const now = Date.now() - seen < 40_000 ? "yes" : "no";
    if (now !== before) console.log(`@guests ${(before = now)}`);
  }, 2000);
}

let asking = null;
/**
 * A browser keeps its seats, saved game and lesson to itself, for the address
 * it played at. So this opens that address again, and the page hands them over.
 */
function askBrowser() {
  const origin = `http://localhost:${PORTS.browser}`;
  const open = () => spawnSync("open", [`${origin}/web/#hand-over`]);
  if (asking) return open();
  asking = createServer(async (request, response) => {
    // Any website can send requests here. Only our own page may be heard.
    if (request.headers.host !== new URL(origin).host)
      return response.writeHead(403).end();
    if (request.url !== "/hand-over")
      return app.server.emit("request", request, response);
    if (request.method !== "POST" || request.headers.origin !== origin)
      return response.writeHead(403).end();
    let text = "";
    for await (const part of request.setEncoding("utf8")) {
      text += part;
      if (text.length > 5e6) return response.writeHead(413).end();
    }
    try {
      console.log(`@browser ${JSON.stringify(JSON.parse(text))}`);
    } catch {
      return response.writeHead(400).end();
    }
    response.writeHead(204).end();
  });
  asking.on("error", () => {
    asking = null;
    console.log(`@browser busy`);
  });
  asking.listen(PORTS.browser, "localhost", open);
}
