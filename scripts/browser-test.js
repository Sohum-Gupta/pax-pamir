// Plays the real page in a real browser: whole games with real clicks, on a
// laptop, a tablet and a phone-sized window, then online tables with a reload,
// a friend who comes back and a server that crashes.
// It speaks the WebDriver protocol that every browser vendor ships a driver for,
// so it needs no packages.
//
//   npm run test:browser -- chrome|firefox|safari|webkit [games]
//
// With ALERTS=1 it also waits for real turn alerts, which come through Google's
// or Mozilla's own service, so that needs an open internet connection.
//
// The driver must be installed: chromedriver, geckodriver, safaridriver, or
// WebKitWebDriver (WebKitGTK, the closest thing to Safari on Linux). The
// variables DRIVER and BROWSER give their paths when they are not on the PATH.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const which = process.argv[2] ?? "chrome";
const games = Number(process.argv[3] ?? 1);
const { DRIVER, BROWSER, SHOTS, ALERTS } = process.env;
const KINDS = {
  chrome: {
    driver: "chromedriver",
    args: (port) => [`--port=${port}`],
    wants: {
      browserName: "chrome",
      "goog:chromeOptions": {
        args: ["--headless=new", "--no-sandbox"],
        ...(BROWSER && { binary: BROWSER }),
      },
    },
  },
  firefox: {
    driver: "geckodriver",
    args: (port) => ["--port", `${port}`],
    wants: {
      browserName: "firefox",
      "moz:firefoxOptions": {
        args: ["-headless"],
        prefs: {
          "permissions.default.desktop-notification": 1,
          "dom.push.connection.enabled": true, // off under WebDriver
          "alerts.useSystemBackend": false, // which a bare server lacks
        },
        ...(BROWSER && { binary: BROWSER }),
      },
    },
  },
  safari: {
    driver: "safaridriver",
    args: (port) => ["-p", `${port}`],
    wants: { browserName: "safari" },
  },
  webkit: {
    driver: "WebKitWebDriver",
    args: (port) => [`--port=${port}`],
    wants: {
      ...(BROWSER && {
        "webkitgtk:browserOptions": { binary: BROWSER, args: ["--automation"] },
      }),
    },
  },
};
const kind = KINDS[which];
if (!kind) throw new Error(`Unknown browser: ${which}`);

const PORT = Number(process.env.PORT ?? 3977);
const DRIVER_PORT = PORT + 1000;
const home = `http://localhost:${PORT}/`;
const data = mkdtempSync(join(tmpdir(), "pax-pamir-"));
const serve = () =>
  spawn(
    process.execPath,
    ["--disable-warning=ExperimentalWarning", "server/index.js"],
    {
      env: { ...process.env, PORT, DATA_DIR: data },
      stdio: ["ignore", "ignore", "inherit"],
    },
  );
let server = serve();
const driver = spawn(DRIVER ?? kind.driver, kind.args(DRIVER_PORT), {
  stdio: "ignore",
});
driver.on("error", (error) => {
  console.error(`Cannot start the driver: ${error.message}`);
  server.kill();
  process.exit(1);
});

// ---------------------------------------------------------------- WebDriver

let session = "";
async function call(method, path, body) {
  const answer = await fetch(`http://127.0.0.1:${DRIVER_PORT}${path}`, {
    method,
    ...(method === "POST" && {
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body ?? {}),
    }),
  });
  const { value } = await answer.json();
  if (value?.error)
    throw Object.assign(new Error(`${value.error}: ${value.message}`), {
      kind: value.error,
    });
  return value;
}
const on = (method, path, body) =>
  call(method, `/session/${session}${path}`, body);
const run = (script, ...args) => on("POST", "/execute/sync", { script, args });
const open = (url) => on("POST", "/url", { url });
async function until(what, script, ms = 15000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const value = await run(script);
    if (value) return value;
    await sleep(50);
  }
  throw new Error(`Waited too long for ${what}`);
}
/** Clicks as a person would, so anything lying on top of the spot is caught. */
async function click(css) {
  const found = await on("POST", "/element", {
    using: "css selector",
    value: css,
  });
  await on("POST", `/element/${Object.values(found)[0]}/click`);
}
async function shot(name) {
  if (SHOTS)
    writeFileSync(
      join(SHOTS, `${which}-${name}.png`),
      Buffer.from(await on("GET", "/screenshot"), "base64"),
    );
}
async function start() {
  for (let i = 0; ; i++)
    try {
      await fetch(`${home}api/health`);
      await call("GET", "/status");
      break;
    } catch (error) {
      if (i > 100) throw error;
      await sleep(100);
    }
  const made = await call("POST", "/session", {
    capabilities: { alwaysMatch: kind.wants },
  });
  session = made.sessionId;
  return `${made.capabilities.browserName} ${made.capabilities.browserVersion}`;
}

// ---------------------------------------------------------------- The page

const WATCH = `
  window.problems = [];
  addEventListener("error", (e) => problems.push(e.message ?? "a file failed to load"), true);
  addEventListener("unhandledrejection", (e) => problems.push(String(e.reason)));`;

/** What is wrong with the screen as it stands, as a list of complaints. */
const INSPECT = `
  const out = [...(window.problems ?? [])];
  const shown = (el) => el && el.getClientRects().length > 0;
  const app = document.querySelector("#app");
  if (document.documentElement.scrollWidth > innerWidth + 1) out.push("the page is wider than the window");
  if (!app.hidden) {
    const dial = document.querySelector("#dial");
    const mine = [...dial.querySelectorAll(".strip, dl")].filter(shown);
    if (mine.length !== 1 || !/points/.test(mine[0].innerText)) out.push("your own points are not on screen");
    const cash = [...dial.querySelectorAll(".strip li:nth-child(n), .cash")].filter(shown);
    if (!cash.length) out.push("your own rupees are not on screen");
    for (const css of ["#map svg", "#prompt", "#dominance"]) {
      const box = document.querySelector(css).getBoundingClientRect();
      if (box.width < 40 || box.height < 20) out.push(css + " has no room");
      if (box.bottom > innerHeight + 1 || box.right > innerWidth + 1) out.push(css + " runs off the screen");
    }
    for (const b of document.querySelectorAll("#prompt .btn"))
      if (shown(b) && b.getBoundingClientRect().right > innerWidth) out.push("a button runs off the screen: " + b.innerText);
  }
  for (const img of document.images)
    if (shown(img) && img.complete && !img.naturalWidth) out.push("missing picture " + img.getAttribute("src"));
  return [...new Set(out)];`;

/** One thing a person could click now, chosen with the number it is given. */
const NEXT = `
  const pick = (list) => list[Math.floor(arguments[0] * list.length)];
  const css = (el) => {
    el.setAttribute("data-now", "1");
    return "[data-now]";
  };
  for (const el of document.querySelectorAll("[data-now]")) el.removeAttribute("data-now");
  const clear = (el) => {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return false;
    // The middle of the part that is in the window, which is where a click goes.
    const middle = (from, to, end) => (Math.max(0, from) + Math.min(end, to)) / 2;
    const top = document.elementFromPoint(middle(r.left, r.right, innerWidth), middle(r.top, r.bottom, innerHeight));
    return !!top && (el === top || el.contains(top));
  };
  const all = (q) => [...document.querySelectorAll(q)].filter(clear);
  const sheet = document.querySelector("#sheet[open]");
  if (sheet) {
    if (/ wins$| share the win$/.test(sheet.querySelector("h2").innerText)) return "over";
    return css(sheet.querySelector('[data-do="close"]'));
  }
  if (document.querySelector("#app").hidden) return "wait";
  const skip = all('#prompt [data-do="hurry"]');
  if (skip.length) return arguments[2] ? css(skip[0]) : "wait";
  const buttons = all('#prompt [data-do^="choose:"]');
  const ends = (b) => /:(end|done|decline)$/.test(b.dataset.do);
  const good = buttons.filter((b) => !ends(b));
  const glow = all("#app .can");
  const cards = all("#market .stall:not(.off), #hand .card, #court .card:not(:has(.used))");
  if (glow.length && arguments[1] < 0.9) return css(pick(glow));
  if (good.length && arguments[1] < 0.9) return css(pick(good));
  const end = all('#prompt [data-do="sure"]').concat(buttons.filter(ends));
  if (arguments[1] < 0.6 && cards.length) return css(pick(cards));
  if (end.length) return css(end[0]);
  const cancel = all('#prompt [data-do="cancel"]');
  if (cancel.length) return css(cancel[0]);
  const tabs = all("#tabs button");
  return tabs.length ? css(pick(tabs)) : "wait";`;

const failures = [];
const recent = []; // the last clicks, to explain a game that gets stuck
async function inspect(where) {
  for (const problem of await run(INSPECT)) {
    if (failures.some((f) => f.includes(problem))) continue;
    failures.push(`${where}: ${problem}`);
    await shot(`problem-${failures.length}`);
  }
}
/** Plays until the game is over, or for \`limit\` clicks. */
async function playOn(where, limit = 3000, local = true) {
  let clicks = 0;
  let idle = 0;
  let saved = "";
  let still = 0; // clicks since the game last moved on
  for (; clicks < limit;) {
    const next = await run(NEXT, Math.random(), Math.random(), local);
    if (next === "over") return { clicks, over: true };
    if (next === "wait") {
      if (++idle > 600) throw new Error(`${where}: nothing to click`);
      await sleep(50);
      continue;
    }
    try {
      recent.push(
        await run(
          `const el = document.querySelector("[data-now]"); return (el?.dataset.do ?? el?.dataset.key) + " | " + document.querySelector("#prompt").innerText.slice(0, 90).replaceAll("\\n", " ");`,
        ),
      );
      if (recent.length > 8) recent.shift();
      await click(next);
      clicks++;
      idle = 0;
    } catch (error) {
      // The table moved on between looking and clicking.
      if (
        !/stale|no such element|intercepted|not interactable/.test(
          error.kind,
        ) ||
        ++idle > 200
      )
        throw error;
    }
    const now = await run(
      'return localStorage.getItem("pax-pamir-table") ?? ""',
    );
    still = now === saved ? still + 1 : 0;
    saved = now;
    if (local && still > 150)
      throw new Error(
        `${where}: stuck. Last clicks:\n    ${recent.join("\n    ")}`,
      );
    if (clicks % 5 === 0) await inspect(where);
    if (clicks === 60) await shot(where.replaceAll(" ", "-"));
  }
  return { clicks, over: false };
}

const SIZES = {
  laptop: [1440, 900],
  tablet: [1024, 800],
  phone: [390, 844],
  sideways: [844, 390], // the same phone, turned
};
async function size([width, height]) {
  await on("POST", "/window/rect", { width, height });
  await sleep(200); // the page hears of its new size a little later
  // The window's frame takes some of that. Ask again for what is missing.
  const [w, h] = await run("return [innerWidth, innerHeight]");
  if (w !== width || h !== height)
    await on("POST", "/window/rect", {
      width: 2 * width - w,
      height: 2 * height - h,
    });
  await sleep(200);
  return run("return innerWidth + ' x ' + innerHeight");
}

async function localGame(screen, wakhan = false) {
  const name = wakhan ? `${screen}, Wakhan` : screen;
  await open(home);
  const real = await size(SIZES[screen]);
  await run("localStorage.clear()");
  await open(home);
  await until(
    "the start screen",
    'return !!document.querySelector("[data-do=local]")',
  );
  await run(WATCH);
  await inspect(`${name} start`);
  await click("[data-do=local]");
  await click(wakhan ? "[data-do=solo]" : "#setup .btn.go");
  const { clicks, over } = await playOn(name);
  await inspect(`${name} end`);
  if (!over) failures.push(`${name}: the game did not end in ${clicks} clicks`);
  console.log(`  ${name} (${real}): a whole game, ${clicks} clicks`);
}

async function onlineTable() {
  await size(SIZES.laptop);
  await open("about:blank");
  await open(home);
  await until("the start screen", 'return !!document.querySelector("#myname")');
  await run('document.querySelector("#myname").value = "Tester"');
  await click("#host .btn.go");
  await until("the lobby", 'return !!document.querySelector("[data-do=bot]")');
  await run(WATCH);
  await click("[data-do=bot]");
  await until(
    "a computer seat",
    'return !!document.querySelector("[data-do=start]")',
  );
  await click("[data-do=start]");
  await until("the table", 'return !document.querySelector("#app").hidden');
  const { clicks } = await playOn("online", 40, false);
  const points =
    'return document.querySelector("#court").innerText.length + document.querySelectorAll("#court .card").length';
  const before = await run(points);
  await on("POST", "/refresh");
  await until(
    "the table after a reload",
    'return !document.querySelector("#app").hidden',
  );
  if ((await run(points)) !== before && before > 0)
    console.log("  (the table moved on during the reload)");
  await run(WATCH);
  await playOn("online again", 15, false);
  console.log(`  online table: ${clicks} clicks, a reload, and on it went`);
}

/**
 * A friend, played by this script, writes, loses their browser and is let back
 * in while a window is open. Then the server crashes and comes back.
 */
async function friends() {
  await open("about:blank");
  await open(home);
  await until("the start screen", 'return !!document.querySelector("#myname")');
  await run('document.querySelector("#myname").value = "Tester"');
  await click("#host .btn.go");
  const link = await until(
    "the invitation",
    'return document.querySelector("#link")?.value',
  );
  await run(WATCH);
  const [, id, invite] = link.match(/#join=(\w+)\.([\w-]+)/);
  const ask = async (path, body, key) => {
    const answer = await fetch(`${home}api/rooms/${id}/${path}`, {
      method: "POST",
      headers: key ? { authorization: `Bearer ${key}` } : {},
      body: JSON.stringify(body),
    });
    return answer.json();
  };
  const { key } = await ask("join", { invite, name: "Friend" });
  await until(
    "the friend",
    'return document.querySelector("#cover").innerText.includes("Friend")',
  );
  await click("[data-do=start]");
  await until("the table", 'return !document.querySelector("#app").hidden');
  await ask("chat", { text: "Hello there" }, key);
  await until(
    "the message",
    'return document.querySelector("#toasts").innerText.includes("Hello there")',
  );
  await click("#prompt [data-do=menu]");
  const again = { invite, seat: 1, name: "Friend", key: "f".repeat(32) };
  await ask("ask", again);
  await until("the question", 'return !!document.querySelector("#asks .go")');
  await sleep(400); // the window slides in
  await click("#asks .go");
  await until("their seat", 'return !document.querySelector("#asks .go")');
  const { answer } = await ask("ask", again);
  if (answer !== "in") failures.push(`the friend was not let in: ${answer}`);

  const stopped = new Promise((done) => server.once("exit", done));
  server.kill("SIGKILL");
  await stopped;
  await until(
    "news of the lost line",
    'return !document.querySelector("#offline").hidden',
  );
  server = serve();
  await until(
    "the line to come back",
    'return document.querySelector("#offline").hidden',
  );
  await ask("chat", { text: "Still here" }, again.key);
  await until(
    "a message after the crash",
    'return document.querySelector("#toasts").innerText.includes("Still here")',
  );
  for (const problem of await run("return window.problems"))
    failures.push(`friends: ${problem}`);
  console.log("  friends: a lost browser and a crashed server, all back");
}

/** Real alerts: a test, and then a turn that comes while the game is closed. */
async function alerts() {
  await open("about:blank");
  await open(home);
  // A browser that never had any.
  await on("POST", "/execute/async", {
    script: `const done = arguments[0];
      localStorage.clear();
      navigator.serviceWorker.getRegistration("/web/")
        .then((x) => x?.pushManager.getSubscription())
        .then((x) => x?.unsubscribe())
        .then(() => done(), (e) => done(String(e)));`,
    args: [],
  });
  await open("about:blank");
  await open(home);
  if (which === "chrome")
    await on("POST", "/permissions", {
      descriptor: { name: "notifications" },
      state: "granted",
    });
  await until("the start screen", 'return !!document.querySelector("#myname")');
  await run('document.querySelector("#myname").value = "Tester"');
  await click("#host .btn.go");
  const link = await until(
    "the invitation",
    'return document.querySelector("#link")?.value',
  );
  const [, id, invite] = link.match(/#join=(\w+)\.([\w-]+)/);
  const mine = await run(
    'return JSON.parse(localStorage.getItem("pax-pamir-seats"))[arguments[0]].key',
    id,
  );
  const ask = async (path, key, body) => {
    const answer = await fetch(`${home}api/rooms/${id}${path}`, {
      method: body ? "POST" : "GET",
      headers: key ? { authorization: `Bearer ${key}` } : {},
      body: body && JSON.stringify(body),
    });
    return answer.json();
  };
  const { key } = await ask("/join", null, { invite, name: "Friend" });
  await until(
    "the friend",
    'return document.querySelector("#cover").innerText.includes("Friend")',
  );
  await click("[data-do=alerts]");
  await sleep(400);
  await click('[data-do="alerts:on"]');
  const say = 'document.querySelector("#alerts-oops")?.textContent';
  await until(
    "alerts to be on",
    `if (${say}) throw new Error(${say}); return !!document.querySelector('[data-do="alerts:try"]')`,
    40_000,
  );
  /** Waits for a notification and puts it away. */
  const shown = async (what) => {
    for (let i = 0; i < 120; i++) {
      const found = await on("POST", "/execute/async", {
        script: `const done = arguments[0];
          navigator.serviceWorker.getRegistration("/web/")
            .then((x) => x.getNotifications())
            .then((list) => { done(list.map((x) => { x.close(); return x.title; })); }, (e) => done([String(e)]));`,
        args: [],
      });
      if (found.length) return found[0];
      await sleep(500);
    }
    throw new Error(`Waited too long for ${what}`);
  };
  // Firefox without a desktop around it refuses to show any notification.
  const keeps = await on("POST", "/execute/async", {
    script: `const done = arguments[0];
      (async () => {
        const x = await navigator.serviceWorker.getRegistration("/web/");
        await x.showNotification("probe");
        const list = await x.getNotifications();
        for (const n of list) n.close();
        return list.length > 0;
      })().then(done, () => done(false));`,
    args: [],
  });
  await click('[data-do="alerts:try"]');
  const said = await until(
    "the server to send a test",
    `return ${say} || document.querySelector("#toasts").innerText`,
    60_000,
  );
  if (!said.startsWith("Sent")) throw new Error(`The test: ${said}`);
  if (!keeps)
    return console.log(
      "  alerts: accepted for this browser, which cannot show any here",
    );
  const from = Date.now();
  const first = await shown("the test alert");
  const wait = Math.round((Date.now() - from) / 1000);
  if (first !== "Alerts work") failures.push(`the test alert said: ${first}`);
  await ask("/start", mine, {});
  await open(`${home}web/manifest.json`); // the game is closed now
  const keys = [mine, key];
  for (let last = null; ;) {
    const { clock } = await ask("", mine);
    if (last === 1 && clock.actor === 0) break;
    last = clock.actor;
    const { view, move } = await ask("", keys[last]);
    const choice = view.decision.choices[0].id;
    await ask("/move", keys[last], { move, choice });
  }
  const then = Date.now();
  const title = await shown("the turn alert");
  if (!/your turn|needs your answer/.test(title))
    failures.push(`the turn alert said: ${title}`);
  console.log(
    `  alerts: a test after ${wait} s, and "${title}" ${Math.round((Date.now() - then) / 1000)} s after the move`,
  );
}

let code = 0;
try {
  console.log(await start());
  for (let i = 0; i < games; i++)
    for (const name of Object.keys(SIZES)) await localGame(name);
  for (const name of ["laptop", "phone"]) await localGame(name, true);
  await onlineTable();
  await friends();
  for (let i = 0; i < Number(ALERTS ?? 0); i++)
    await alerts().catch((error) => failures.push(error.message));
} catch (error) {
  failures.push(error.message);
  await shot("crash").catch(() => {});
}
if (failures.length) {
  console.error(`FAILED\n  ${failures.join("\n  ")}`);
  code = 1;
} else console.log("No problems found.");
if (session) await on("DELETE", "").catch(() => {});
driver.kill();
server.kill();
await sleep(200);
rmSync(data, { recursive: true, force: true });
process.exit(code);
