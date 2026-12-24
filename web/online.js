// The parts of the screen that only an online table has, as HTML strings built
// from the server's latest update, plus small notices and the turn sound.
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

export function lobbyHTML(room, link) {
  const { host, seats, me } = room;
  const rows = seats
    .map((x, p) => {
      const note = x.bot
        ? "Computer"
        : p === 0
          ? "Host"
          : x.here
            ? "Here"
            : "Away";
      const out =
        p && (host || p === me)
          ? btn(`remove:${p}`, p === me ? "Leave" : "Remove")
          : "";
      return `<div class="seat">${chip(p)}<b>${esc(x.name)}${p === me ? " (you)" : ""}</b><span class="note">${note}</span>${out}</div>`;
    })
    .join("");
  const open = 5 - seats.length;
  const rules = OPTIONS.filter(([key]) => isOn(room.options, key)).map(
    ([, label]) => label,
  );
  return `<h1>Your table</h1>
    ${link ? `<p>Send this link to your friends. Anybody who has it can take a seat.</p><div class="seat"><input id="link" readonly aria-label="Invitation link" value="${esc(link)}">${btn("copy:link", "Copy", "go")}</div>` : ""}
    <h2>Players</h2>${rows}
    ${open ? `<div class="seat open"><span>${open} more ${open === 1 ? "seat" : "seats"} open</span>${host ? btn("bot", "Add a computer") : ""}</div>` : ""}
    <h2>Rules</h2>
    ${
      host
        ? rulesHTML(room.options)
        : `<p>${rules.length ? `${rules.join(". ")}.` : "The standard rules."}</p>`
    }
    <p>Clock: ${clockSummary(room.clock.config)}.</p>
    <div class="acts">${
      host
        ? seats.length > 1
          ? btn("start", "Start the game", "go")
          : '<p class="wait">You need at least one more player.</p>'
        : '<p class="wait">The host will start the game.</p>'
    }${host ? btn("timers", "Set a clock") : ""}${btn("home", "Back")}</div>`;
}

export const joinHTML = (name) => `<h1>Pax Pamir</h1>
  <form id="join"><p>You are invited to a table. What should the others call you?</p>
  <div class="seat"><input id="myname" aria-label="Your name" maxlength="14" required autocomplete="nickname" value="${esc(name)}"></div>
  <p id="oops" role="alert"></p><div class="acts"><button class="btn go">Take a seat</button>${btn("home", "Back")}</div></form>`;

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
    .join(", ") || "none";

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

const CHOICES = {
  turn: ["Each turn", [0, 60, 120, 300, 600, 1800, DAY, 3 * DAY, 7 * DAY]],
  bank: [
    "Each player, for the whole game",
    [0, 600, 1200, 1800, 2700, 3600, 5400, 7 * DAY],
  ],
  increment: ["Added to that every turn", [0, 10, 30, 60, 120, 3600, DAY]],
};
const EXPIRY = {
  computer: "The computer plays for them",
  pause: "The game waits for the host",
  overtime: "Nothing, the clock runs on",
};
export function timersHTML(room) {
  const { config, paused, bank, actor } = room.clock;
  const select = (name, label, list) =>
    `<label class="field"><span>${label}</span><select name="${name}">${list
      .map(
        ([value, text]) =>
          `<option value="${value}" ${value === config[name] ? "selected" : ""}>${text}</option>`,
      )
      .join("")}</select></label>`;
  const playing = room.status === "playing";
  const on = config.turn || config.bank;
  const banks = bank
    ? `<table>${room.seats.map((x, p) => `<tr><th>${chip(p)}${esc(x.name)}</th><td>${countdown(bank[p])}</td></tr>`).join("")}</table>`
    : "";
  const now = playing
    ? `<p>${paused ? "The table is paused." : on ? `Now: ${clockSummary(config)}.` : "Nobody is on a clock."}</p>${banks}`
    : "";
  if (!room.host)
    return `<h2>Clock</h2>${now}<p>Only the host can change the clock.</p>`;
  const controls = playing
    ? `<div class="acts">${paused ? btn("timer:resume", "Resume", "go") : btn("timer:pause", "Pause the table")}${on && actor !== null ? btn("timer:add:120", `Give ${esc(room.seats[actor].name)} 2 minutes`) + btn("timer:add:86400", "Give a day") : ""}</div>`
    : "";
  const lists = Object.entries(CHOICES).map(([name, [label, values]]) => {
    // Keep a setting that is not on the list, rather than changing it unasked.
    const all = [...new Set([...values, config[name]])].sort((a, b) => a - b);
    return select(
      name,
      label,
      all.map((n) => [
        n,
        n ? words(n) : name === "increment" ? "Nothing" : "No limit",
      ]),
    );
  });
  return `<h2>Clock</h2>${now}${controls}<form id="timer">${lists.join("")}${select("expiry", "When time runs out", Object.entries(EXPIRY))}
    <p id="clock-oops" role="alert"></p><button class="btn go">${playing ? "Restart with these times" : "Use these times"}</button></form>`;
}

// ---------------------------------------------------------------- Players, menu, chat

export function playersHTML(room) {
  return `<h2>Players</h2><p>If somebody has to go, the computer can play for them until they are back.${room.host ? " A new link lets a player back into their seat from any browser, and replaces their old one." : ""}</p><table>${room.seats
    .map((x, p) => {
      const state = x.bot
        ? "Computer"
        : x.auto
          ? "The computer is playing"
          : x.here
            ? "Here"
            : "Away";
      const may =
        !x.bot && room.status === "playing" && (room.host || p === room.me);
      const lost = room.host && !x.bot && p !== room.me;
      return `<tr><th>${chip(p)}${esc(x.name)}${p === room.me ? " (you)" : ""}</th><td>${state}</td><td>${lost ? btn(`relink:${p}`, "New link") : ""} ${may ? btn(`auto:${p}:${x.auto ? "off" : "on"}`, x.auto ? "Give the seat back" : "Let the computer play") : ""}</td></tr>`;
    })
    .join("")}</table>`;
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
  while (host.children.length > 3) host.firstChild.remove();
  setTimeout(() => el.remove(), 6000);
}

const QUIET = "pax-pamir-quiet";
export const quiet = () => {
  try {
    return localStorage.getItem(QUIET) === "yes";
  } catch {
    return false;
  }
};
export function setQuiet(on) {
  try {
    localStorage.setItem(QUIET, on ? "yes" : "no");
  } catch {
    // It stays as it was.
  }
}
let audio = null;
// Browsers only allow sound once the page has been touched.
document.addEventListener("pointerdown", () => {
  audio ??= window.AudioContext && new AudioContext();
  audio?.resume();
});
function chime() {
  if (!audio || quiet()) return;
  for (const [i, pitch] of [523.25, 783.99].entries()) {
    const at = audio.currentTime + i * 0.16;
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    tone.type = "triangle";
    tone.frequency.value = pitch;
    volume.gain.setValueAtTime(0, at);
    volume.gain.linearRampToValueAtTime(0.16, at + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.001, at + 0.7);
    tone.connect(volume).connect(audio.destination);
    tone.start(at);
    tone.stop(at + 0.75);
  }
}
const TITLE = document.title;
let flashing = 0;
export function callBack() {
  chime();
  if (!document.hidden && document.hasFocus()) return;
  clearInterval(flashing);
  let on = false;
  const flash = () => (document.title = (on = !on) ? "Your turn!" : TITLE);
  flash();
  flashing = setInterval(flash, 1000);
}
export function calm() {
  clearInterval(flashing);
  document.title = TITLE;
}
window.addEventListener("focus", calm);
