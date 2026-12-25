// The parts of the screen that only an online table has, as HTML strings built
// from the server's latest update, plus small notices and the turn sound.
import { play } from "./sound.js";
import { COLORS, esc } from "./panels.js";

const btn = (what, label, cls = "") =>
  `<button type="button" class="btn ${cls}" data-do="${what}">${label}</button>`;
const chip = (p) => `<i class="chip" style="--c:var(--${COLORS[p]})"></i>`;

// ---------------------------------------------------------------- Before the game

const OPTIONS = [
  ["openHands", "Play with open hands"],
  ["spyTrack", "Move spies the way Rally the Troops and Board Game Arena do"],
  ["claimTaxesEmptyCourts", "Claim of Ancient Lineage can tax empty courts"],
];
/** The house rules, to tick before a game. */
export const rulesHTML = (options) =>
  OPTIONS.map(
    ([key, label]) =>
      `<label class="tick"><input type="checkbox" data-option="${key}" ${isOn(options, key) ? "checked" : ""}>${label}</label>`,
  ).join("");
const isOn = (options, key) =>
  key === "spyTrack" ? options.spyTrack === "online" : options[key];

const kind = ({ level }) =>
  level === "wakhan" ? "Automated opponent" : `Computer, ${level}`;
const levelHTML = (level, p) =>
  `<select id="level-${p}" data-level="${p}" aria-label="How well this computer plays">${[
    "easy",
    "medium",
    "hard",
  ]
    .map(
      (key) =>
        `<option value="${key}" ${key === level ? "selected" : ""}>${key[0].toUpperCase() + key.slice(1)}</option>`,
    )
    .join("")}</select>`;

export function lobbyHTML(room, link) {
  const { host, seats, me } = room;
  const rows = seats
    .map((x, p) => {
      const note = x.bot
        ? kind(x)
        : p === 0
          ? "Host"
          : x.here
            ? "Here"
            : "Away";
      const out =
        p && (host || p === me)
          ? btn(`remove:${p}`, p === me ? "Leave" : "Remove")
          : "";
      return `<div class="seat">${chip(p)}<b>${esc(x.name)}${p === me ? " (you)" : ""}</b>${x.bot && host && x.level !== "wakhan" ? levelHTML(x.level, p) : `<span class="note">${note}</span>`}${out}</div>`;
    })
    .join("");
  const wakhan = seats.some((x) => x.level === "wakhan");
  const open = (wakhan ? 3 : 5) - seats.length;
  const rules = OPTIONS.filter(([key]) => isOn(room.options, key)).map(
    ([, label]) => label,
  );
  return `<h1>Your table</h1>
    ${link && room.opening ? `<p role="status">Getting an address your friends can reach. The invitation link appears here in a moment.</p>` : link ? `<p>Send this link to your friends. Anybody who has it can take a seat.${room.address?.startsWith("http:") ? " It works only on your own Wi-Fi for now." : ""}</p><div class="seat"><input id="link" readonly aria-label="Invitation link" value="${esc(link)}">${btn("copy:link", "Copy", "go")}${navigator.share ? btn("share", "Share") : ""}</div>` : ""}
    <h2>Players</h2>${rows}
    ${open ? `<div class="seat open"><span>${open} more ${open === 1 ? "seat" : "seats"} open</span>${host ? btn("bot", "Add a computer") + (wakhan || seats.length > 2 ? "" : btn("wakhan", "Add Wakhan")) : ""}</div>` : ""}
    ${wakhan || (host && seats.length < 3) ? `<p class="small">Wakhan is the automated opponent from the rulebook. She plays against one or two others, and takes the first turn.</p>` : ""}
    <h2>Rules</h2>
    ${
      host
        ? rulesHTML(room.options)
        : `<p>${rules.length ? `${rules.join(". ")}.` : "The standard rules."}</p>`
    }
    <p>Clock: ${clockSummary(room.clock.config)}.</p>
    ${host && seats.length > 1 ? "<p>Is this somebody's first game? <b>Learn together</b> takes the whole table through it in about 20 minutes, each on their own screen. Then you deal a real game with a coach.</p>" : ""}
    <div class="acts">${
      host
        ? seats.length > 1
          ? btn("start", "Start the game", "go") +
            btn("learn", "Learn together")
          : '<p class="wait">You need at least one more player.</p>'
        : '<p class="wait">The host will start the game.</p>'
    }${host ? btn("timers", "Set a clock") : ""}${btn("alerts", "Alerts")}${btn("home", "Back")}</div>`;
}

// ---------------------------------------------------------------- Clocks

const DAY = 86400;
const words = (seconds) => {
  const [size, unit] = [
    [DAY, "day"],
    [3600, "hour"],
    [60, "minute"],
    [1, "second"],
  ].find(([n]) => seconds >= n && seconds % n === 0);
  const n = seconds / size;
  return `${n} ${unit}${n === 1 ? "" : "s"}`;
};
const clockSummary = ({ turn, bank, increment }) =>
  [
    turn && `${words(turn)} per turn`,
    bank && `${words(bank)} each for the game`,
    increment && `${words(increment)} more every turn`,
  ]
    .filter(Boolean)
    .join(", ") || "no time limit";

export function countdown(ms) {
  const over = ms < 0;
  const s = over ? Math.floor(-ms / 1000) : Math.ceil(ms / 1000);
  const pad = (n) => String(n).padStart(2, "0");
  const [d, h, m] = [
    Math.floor(s / DAY),
    Math.floor(s / 3600) % 24,
    Math.floor(s / 60) % 60,
  ];
  const text = d
    ? `${d}d ${h}h`
    : h
      ? `${h}:${pad(m)}:${pad(s % 60)}`
      : `${m}:${pad(s % 60)}`;
  return over ? `+${text}` : text;
}

/** The room's clock at this moment, counted on from the last update. */
export function clockNow({ clock: c, status, received }) {
  let dt = 0;
  if (status === "playing" && !c.paused && c.actor !== null) {
    dt = Date.now() - received;
    if (c.remaining !== null && c.config.expiry !== "overtime")
      dt = Math.min(dt, Math.max(0, c.remaining));
  }
  const drain = c.bank && !c.opening ? Math.max(0, dt - c.grace) : 0;
  const count = (list, by) =>
    list.map((ms, p) => (p === c.actor ? ms + by : ms));
  return {
    ...c,
    remaining: c.remaining === null ? null : c.remaining - dt,
    grace: Math.max(0, c.grace - dt),
    spent: count(c.spent, dt),
    total: count(c.total, dt),
    used: count(c.used, drain),
    bank: c.bank && count(c.bank, -drain),
  };
}
export const isTimed = ({ config }) => config.turn > 0 || config.bank > 0;
/** During free time to answer the bank stands still, so show the bank. */
const shown = (c) =>
  c.binding === "bank" && c.grace > 0 ? c.bank[c.actor] : c.remaining;
const isUp = (c) =>
  c.remaining !== null && c.remaining <= 0 && c.config.expiry !== "overtime";

function clockWords(c) {
  if (c.paused) return "Paused";
  if (c.remaining === null) return isTimed(c) ? "Waiting" : "Untimed";
  if (isUp(c)) return "Time is up";
  return countdown(shown(c));
}
/** The clock in the prompt, as { text, note, low }. It opens the clock window. */
export function chipParts(room, gain) {
  const c = clockNow(room);
  const running = !c.paused && c.remaining !== null && !isUp(c);
  let note = "";
  if (running) {
    if (gain?.[c.actor]) note = `+${countdown(gain[c.actor])}`;
    else if (c.remaining < 0) note = "over time";
    else if (c.binding === "bank" && c.grace > 0)
      note = `${countdown(c.grace)} free first`;
    else if (c.config.bank) note = c.binding === "bank" ? "bank" : "turn";
  }
  return { text: clockWords(c), note, low: running && c.remaining < 30_000 };
}

/** The part of the clock window that is redrawn while time runs. */
export function clockNowHTML(room, gain) {
  const c = clockNow(room);
  const name = c.actor === null ? "" : esc(room.seats[c.actor].name);
  const limit = c.opening
    ? "for the opening choice"
    : c.binding === "bank"
      ? "from their time bank"
      : "for this turn";
  const line = !name
    ? "Nobody has to decide anything."
    : c.remaining === null
      ? `${name} is deciding.`
      : isUp(c)
        ? `${name} is out of time. ${c.config.expiry === "computer" ? "The computer is playing for them." : "The host can add time."}`
        : c.remaining < 0
          ? `${name} is over the time ${limit}.`
          : `${name} is deciding, with this much left ${limit}.`;
  const free =
    c.grace > 0 && c.bank && !c.paused
      ? ` The first ${countdown(c.grace)} of this answer is free.`
      : "";
  const rows = room.seats.map((x, p) => {
    const left = c.bank?.[p];
    const most = Math.max(c.config.bank * 1000, left ?? 0);
    const bank = c.bank
      ? `<span class="${left <= 0 ? "low" : ""}">${left < 0 ? `Bank overdrawn by ${countdown(-left)}` : `Bank ${countdown(left)} left`}${gain?.[p] ? ` <em>+${countdown(gain[p])}</em>` : ""}</span>
        <i class="meter"><i style="width:${Math.max(0, (100 * left) / most)}%"></i></i>`
      : "";
    const used = c.bank ? `${countdown(c.used[p])} used from the bank, ` : "";
    return `<li class="${p === c.actor ? "on" : ""}"><b>${chip(p)}${esc(x.name)}</b>${bank}<span>${countdown(c.spent[p])} this turn</span><small>${used}${countdown(c.total[p])} in the whole game</small></li>`;
  });
  return `<p class="time ${!c.paused && c.remaining < 30_000 && c.remaining !== null ? "low" : ""}">${clockWords(c)}</p>
    <p>${line}${free}${isTimed(c) ? ` <small>Limits: ${clockSummary(c.config)}.</small>` : ""}</p>
    <ul class="spent">${rows.join("")}</ul>`;
}
/** The host's buttons, which only change when the clock itself does. */
export function clockButtonsHTML(room) {
  const { clock } = room;
  if (!room.host)
    return "<p>The host can change the clock, pause it and add time.</p>";
  const on = isTimed(clock);
  const more = isSlow(clock.config) ? 3600 : 60;
  return `<div class="acts">${btn("timer:restart", on ? "Restart the clock" : "Start the clock", on ? "" : "go")}${on ? btn("timer:stop", "Remove the clock") : ""}${clock.paused ? btn("timer:resume", "Resume the table", "go") : btn("timer:pause", "Pause the table")}${on && clock.actor !== null ? btn(`timer:add:${more}:${clock.actor}`, `Give ${esc(room.seats[clock.actor].name)} ${words(more)}`) : ""}</div>
    <p class="small">${on ? "Restarting fills every time bank and gives this turn its full time. Removing plays on without limits." : `This starts with ${clockSummary(clock.last)}. You can choose other times below.`} The game itself stays exactly as it is.</p>`;
}
export const clockNewsHTML = (room) =>
  room.notices
    .filter((n) => n.clock)
    .reverse()
    .map(
      (n) =>
        `<li><time>${new Date(n.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</time> ${esc(n.text)}</li>`,
    )
    .join("") || "<li>Nothing yet.</li>";

// The form asks for whole turns and games in minutes or in hours.
const PACE = {
  none: { label: "No time limit" },
  minutes: { label: "Live, in minutes", unit: 60, turn: 300 },
  hours: { label: "Over days, in hours", unit: 3600, turn: DAY },
};
const EXPIRY = {
  computer: "The computer plays for them",
  pause: "The game waits for the host",
  overtime: "Nothing, the clock runs on",
};
const isSlow = ({ turn, bank }) => turn > 3600 || bank > 36_000;
export function timerFormHTML(config, pace = null) {
  pace ??= isTimed({ config })
    ? isSlow(config)
      ? "hours"
      : "minutes"
    : "none";
  const { unit, turn } = PACE[pace];
  // Changing the pace starts from its usual turn limit.
  const same = isTimed({ config }) && isSlow(config) === (pace === "hours");
  const at = same ? config : { turn, bank: 0, increment: 0 };
  const number = (name, label, value, max, step) =>
    `<label class="field"><span>${label}</span><input name="${name}" type="number" inputmode="decimal" min="0" max="${max}" step="${step}" placeholder="No limit" value="${value || ""}"></label>`;
  const select = (name, label, list, chosen) =>
    `<label class="field"><span>${label}</span><select name="${name}">${list
      .map(
        ([value, text]) =>
          `<option value="${value}" ${value === chosen ? "selected" : ""}>${text}</option>`,
      )
      .join("")}</select></label>`;
  const paces = Object.entries(PACE).map(([key, { label }]) => [key, label]);
  const rounded = (seconds) => Math.round((seconds / unit) * 100) / 100;
  const name = pace === "hours" ? "Hours" : "Minutes";
  const [turns, banks] = pace === "hours" ? [168, 336] : [60, 600];
  return (
    select("pace", "Pace", paces, pace) +
    (unit
      ? `<div class="pair">${number("turn", `${name} for each turn`, rounded(at.turn), turns, "any")}${number("bank", `${name} in each player's time bank`, rounded(at.bank), banks, "any")}</div>
        ${number("increment", "Seconds added to the bank every turn", at.increment, DAY, 1).replace("No limit", "None")}
        ${select("expiry", "When time runs out", Object.entries(EXPIRY), config.expiry)}`
      : "")
  );
}
export function timerConfig(form) {
  const data = Object.fromEntries(new FormData(form));
  const { unit } = PACE[data.pace];
  if (!unit) return { turn: 0, bank: 0 };
  const config = {
    turn: Math.round(data.turn * unit),
    bank: Math.round(data.bank * unit),
    increment: data.bank > 0 ? Number(data.increment) : 0,
    expiry: data.expiry,
  };
  if (!isTimed({ config }))
    throw new Error("Enter a turn limit, a time bank, or both.");
  return config;
}
const EXPLAIN = `<details><summary>How the clock works</summary>
  <p>A turn limit covers one whole turn, however many actions and answers it takes. A time bank lasts a player the whole game, and can grow a little every turn. With both, whichever runs out first counts.</p>
  <p>When you have to answer on somebody else's turn, only your clock runs, and the first 10 seconds do not touch your bank. Neither does the choice of your first loyalty. Undo does not give time back.</p>
  <p>The clock stands still while the table is paused and while the game's own server is off. It keeps running when a player only loses their connection.</p></details>`;

export function timersHTML(room) {
  const playing = room.status === "playing";
  const form = (label) =>
    `<form id="timer"><div id="limits">${timerFormHTML(room.clock.config)}</div><p id="clock-oops" role="alert"></p><button class="btn ${playing ? "" : "go"}">${label}</button></form>`;
  if (!playing) return `<h2>Clock</h2>${form("Use these times")}${EXPLAIN}`;
  return `<div class="clock"><h2>Clock</h2><div id="clock-now"></div><div id="clock-acts"></div>
    ${room.host ? `<details><summary>Change the times</summary>${form("Use these times")}<p class="small">This turn gets its full new time. Time already used from a bank stays used, unless you restart the clock.</p></details>` : ""}
    <details><summary>What happened to the clock</summary><ul id="clock-news" class="small"></ul></details>${EXPLAIN}</div>`;
}

// ---------------------------------------------------------------- Players, menu, chat

export function playersHTML(room, link) {
  const playing = !!room.view;
  return `<h2>Players</h2><p>${playing ? "If somebody has to go, the computer can play for them until they are back." : "The lesson goes on without anybody who is away."}${playing && room.host ? " A new link lets a player back into their seat from any browser, and replaces their old one." : ""}</p><table>${room.seats
    .map((x, p) => {
      const state = x.bot
        ? x.level === "wakhan"
          ? kind(x)
          : "Computer"
        : x.auto
          ? "The computer is playing"
          : x.here
            ? "Here"
            : "Away";
      const may =
        !x.bot && room.status === "playing" && (room.host || p === room.me);
      const lost = room.host && !x.bot && p !== room.me;
      return `<tr><th>${chip(p)}${esc(x.name)}${p === room.me ? " (you)" : ""}</th><td>${state}</td><td>${lost ? (playing ? btn(`relink:${p}`, "New link") : btn(`remove:${p}`, "Remove")) : ""} ${may ? btn(`auto:${p}:${x.auto ? "off" : "on"}`, x.auto ? "Give the seat back" : "Let the computer play") : ""}</td></tr>`;
    })
    .join(
      "",
    )}</table>${link ? `<h3>Lost somebody?</h3><p>Send them the table's link again. They choose their seat, and you let them in.</p><div class="seat"><input id="link" readonly aria-label="The table's link" value="${esc(link)}">${btn("copy:link", "Copy", "go")}${navigator.share ? btn("share", "Share") : ""}</div>` : ""}`;
}
export const seatLinkHTML = (
  link,
) => `<h2>Play on another device</h2><p>Open this link on your other device to sit in this same seat. Keep it to yourself: whoever has it can see your hand and play for you.</p>
  <div class="seat"><input id="mine" readonly aria-label="Link to your seat" value="${esc(link)}">${btn("copy:mine", "Copy", "go")}</div>`;

export const newLinkHTML = (
  name,
  link,
) => `<h2>${esc(name)}'s new link</h2><p>Send this to ${esc(name)} only. It opens their seat, and their old link no longer works.</p>
  <div class="seat"><input id="theirs" readonly aria-label="New link" value="${esc(link)}">${btn("copy:theirs", "Copy", "go")}</div>`;

export const chatHTML = (room) =>
  room.chat
    .map(
      (m) =>
        `<li style="--c:var(--${COLORS[m.seat]})"><b>${esc(room.seats[m.seat]?.name ?? "Somebody")}</b> <time>${new Date(m.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</time><br>${esc(m.text)}</li>`,
    )
    .join("") || "<li>No messages yet.</li>";

// ---------------------------------------------------------------- Replay

export function replayHTML({ frames, at, playing }, view) {
  const first = frames[at - 1]?.log ?? 0;
  const lines = view.log.slice(first).map((l) => esc(l.text));
  const step = (what, label, off) =>
    `<button class="btn" data-do="replay:${what}" ${off ? "disabled" : ""}>${label}</button>`;
  const end = at === frames.length - 1;
  return `<span class="say"><b>Replay ${at + 1} of ${frames.length}.</b> ${lines.join(" ") || "The table is set."}</span>
    <input id="scrub" type="range" min="0" max="${frames.length - 1}" value="${at}" aria-label="Position in the game">
    ${step("back", "Back", !at)}${step("play", playing ? "Stop" : "Play", end && !playing)}${step("next", "Next", end)}<button class="btn go" data-do="replay:leave">Leave the replay</button>`;
}

// ---------------------------------------------------------------- Getting attention

export function toast(text, { bad = false } = {}) {
  const el = document.createElement("p");
  el.className = bad ? "bad" : "";
  el.textContent = text;
  const host = document.querySelector("#toasts");
  host.append(el);
  // Shown again each time, to come out above any open window.
  if (host.hidePopover && host.matches(":popover-open")) host.hidePopover();
  host.showPopover?.();
  while (host.children.length > 3) host.firstChild.remove();
  setTimeout(() => el.remove(), 6000);
}

const TITLE = document.title;
let flashing = 0;
export function callBack(words = "Your turn!") {
  play("turn");
  if (!document.hidden && document.hasFocus()) return;
  clearInterval(flashing);
  let on = false;
  const flash = () => (document.title = (on = !on) ? words : TITLE);
  flash();
  flashing = setInterval(flash, 1000);
}
export function calm() {
  clearInterval(flashing);
  document.title = TITLE;
}
window.addEventListener("focus", calm);
