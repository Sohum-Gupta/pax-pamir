// Hosts games from this computer: starts the server, opens a temporary public
// address through a Cloudflare quick tunnel (free, no account), and opens the
// table. Everything stops when this program does.
//
//   node scripts/play.js          friends can join from anywhere
//   node scripts/play.js --home   only from the same Wi-Fi
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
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
const port = Number(process.env.PORT ?? 3000);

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
let closing = false;
async function openTunnel() {
  const program = await tunnelProgram();
  tunnel = spawn(
    program,
    ["tunnel", "--no-autoupdate", "--url", `http://localhost:${port}`],
    { stdio: ["ignore", "ignore", "pipe"] },
  );
  return new Promise((done, fail) => {
    const slow = setTimeout(() => fail(new Error("no answer")), 40_000);
    let text = "";
    let url = null;
    tunnel.stderr.on("data", (part) => {
      if (address) return;
      text += part;
      url ??= text.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/)?.[0];
      // The address works once a connection is registered behind it.
      if (!url || !text.includes("Registered tunnel connection")) return;
      clearTimeout(slow);
      address = url;
      listed(url).then(done);
    });
    tunnel.on("error", fail);
    tunnel.on("exit", () => {
      clearTimeout(slow);
      fail(new Error("it stopped"));
      if (!address || closing) return;
      address = null;
      console.log(
        "\nThe public address stopped working. Close this window and start again.",
      );
    });
  });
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

const wifi = () =>
  Object.values(networkInterfaces())
    .flat()
    .find((x) => x.family === "IPv4" && !x.internal)?.address;

mkdirSync(home, { recursive: true });
const app = createApp({
  dir: home,
  address: () => address,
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

const local = `http://localhost:${port}/`;
const show = () => {
  if (mac && !process.env.NO_BROWSER) spawnSync("open", [local]);
};
app.server.on("error", async (error) => {
  if (error.code !== "EADDRINUSE") throw error;
  const running = await fetch(`${local}api/health`)
    .then((x) => x.json())
    .catch(() => null);
  if (running?.game === "pax-pamir") {
    console.log("Pax Pamir is already running in another window.");
    show();
  } else
    console.log(
      `Another program is using port ${port}. Close it and try again.`,
    );
  process.exit(1);
});
app.server.listen(port, async () => {
  // A sleeping Mac would drop everybody.
  if (mac)
    spawn("caffeinate", ["-i", "-w", String(process.pid)], { stdio: "ignore" });
  if (!process.argv.includes("--home")) {
    console.log("Opening an address for your friends...");
    try {
      await openTunnel();
    } catch (error) {
      tunnel?.kill();
      console.log(`That did not work (${error.message}).`);
    }
  }
  if (!address && wifi()) address = `http://${wifi()}:${port}`;
  console.log(`
Pax Pamir is running.

  You:      ${local}
  Friends:  open a table and send them its invitation link.
            ${address?.startsWith("https") ? "It works from anywhere." : "It works on the same Wi-Fi only."}

Keep this window open while you play. Closing it stops the game, and your
tables are still there next time. The friends' address is new each time, so
let them back in with Menu, Players, New link.
`);
  show();
});
