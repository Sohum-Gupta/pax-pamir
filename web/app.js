// The table. It shows one seat's view, turns clicks into the engine's choices,
// and plays the computer seats. Rules live in ../game; nothing here decides one.
import { randomChoice, seeded } from "../game/autoplay.js";
import { CARDS, title } from "../game/data.js";
import { actorOf, createGame } from "../game/engine.js";
import {
  canTravel,
  load,
  play,
  save,
  startSession,
  undo,
} from "../game/history.js";
import { viewFor } from "../game/view.js";
import { buildBoard, drawBoard } from "./board.js";
import {
  COLORS,
  EMBLEM,
  actionIcon,
  cardHTML,
  courtHTML,
  dialHTML,
  dominanceHTML,
  esc,
  face,
  handHTML,
  marketHTML,
  plural,
  rivalsHTML,
} from "./panels.js";
import { layout, press } from "./targets.js";

const $ = (s) => document.querySelector(s);
const STORE = "pax-pamir-table";
const BOT_DELAY = 800;
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const canHover = matchMedia("(hover: hover)");
const narrow = matchMedia("(max-width: 999px)");

let session = null;
let seats = []; // { name, bot }
let seat = 0; // whose view is on screen
let focus = null; // the thing picked up, as a target key
let seenLog = 0; // log lines this seat has already lived through
let hurry = false; // rush the computer seats until a person must decide
let timer = 0;
const rng = seeded(Date.now());

const people = () => seats.filter((x) => !x.bot).length;
const current = () => {
  const view = viewFor(session.game, seat);
  const mine = view.decision.actor === seat;
  return { view, mine, ...layout(view.decision, focus) };
};

// ---------------------------------------------------------------- Drawing

function render() {
  const { view, mine, targets, buttons } = current();
  const main = mine && view.decision.type === "main";
  // On an ordinary turn nearly everything can be picked, so nothing glows.
  const ui = { targets, buttons, focus, main, quiet: main };
  $("#rivals").innerHTML = rivalsHTML(view, ui);
  $("#dominance").innerHTML = dominanceHTML(view);
  $("#market").innerHTML = marketHTML(view, ui);
  drawBoard($("#map"), view, COLORS, targets);
  $("#dial").innerHTML = dialHTML(view);
  $("#court").innerHTML = courtHTML(view, ui);
  $("#hand").innerHTML = handHTML(view, ui);
  $("#hand").classList.toggle("many", view.players[seat].handCount > 3);
  $("#prompt").innerHTML = promptHTML(view, mine, main, buttons);
  $("#shelf").style.setProperty("--me", `var(--${COLORS[seat]})`);
  $("#app").dataset.color = COLORS[seat];
}

const button = (what, label, cls = "", off = false) =>
  `<button class="btn ${cls}" data-do="${what}" ${off ? "disabled" : ""}>${label}</button>`;

function promptHTML(view, mine, main, choices) {
  const log = `Log${main && view.log.length > seenLog ? ` <small>${view.log.length - seenLog} new</small>` : ""}`;
  const menu =
    (mine && !focus
      ? button("undo", "Undo", "", !canTravel(session, seat).undo)
      : "") +
    button("log", log) +
    button("menu", "Menu");
  if (view.phase === "over")
    return `<span class="say"><b>${esc(view.log.at(-1).text)}</b></span>${button("result", "See the scores", "go")}${menu}`;
  if (!mine) {
    const last = view.log.at(-1)?.text ?? "";
    return `<span class="say"><b>${esc(view.players[view.decision.actor].name)} is playing.</b> ${esc(last)}</span>${button("hurry", "Skip ahead")}${menu}`;
  }
  const text = focus
    ? focusText(view, main, choices)
    : main && view.turn.actions === 2 && !view.turn.used.length
      ? "<b>Your turn.</b> Pick a card in the market, your hand or your court."
      : esc(view.decision.title);
  const shown = choices.map((c) => choiceButton(c, view)).join("");
  const pips = main
    ? `<span class="pips" title="Cards of the favored suit act for free"><i class="word">Favored</i><img src="art/pieces/suit_${view.favored}.svg" alt="${view.favored}"></span><span class="pips" title="${plural(view.turn.actions, "action")} left"><i class="word">Actions</i>${[0, 1].map((i) => `<i class="dot ${i < view.turn.actions ? "on" : ""}"></i>`).join("")}</span>`
    : "";
  return `<span class="say">${text}</span>${focus ? "" : pips}${main && !focus ? menu + shown : shown + (focus ? viewButton() + button("cancel", "Cancel") : menu)}`;
}
const viewButton = () =>
  !canHover.matches && focus.startsWith("card:")
    ? button(focus, "View card")
    : "";

function choiceButton(c, view) {
  const [op] = c.id.split(":");
  const strong =
    ["buy", "play", "end", "pay", "accept", "done"].includes(op) || c.suit;
  let label = esc(c.label);
  if (op === "buy") label = c.cost ? `Buy for ${c.cost}` : "Take it";
  if (op === "play") label = `${title(c.side)} end`;
  if (op === "act") {
    label = `${actionIcon(c.action, c.card)}${esc(c.label.split(": ").at(-1))}`;
    if (c.action === "gift") label += ` <small>from ${c.cost}</small>`;
  }
  if (c.coalition)
    label = `<img src="art/pieces/${EMBLEM[c.coalition]}.svg" alt="">${label}`;
  if (c.suit)
    label = `<img src="art/pieces/suit_${c.suit}.svg" alt="">${label}`;
  if (op === "end" && view.turn.actions) label = "End turn early";
  return button(`choose:${c.id}`, label, strong ? "go" : "");
}

/** What the picked thing is, or why nothing can be done with it. */
function focusText(view, main, choices) {
  if (!focus.startsWith("card:"))
    return esc(`${view.decision.title} Choose where it goes.`);
  const id = Number(focus.slice(5));
  const c = CARDS[id];
  const name = `<b>${esc(c.event ? `${c.ifPurchased.title}.` : `${c.name}.`)}</b> `;
  if (!main) return `${name}${esc(view.decision.title)}`;
  const me = view.players[seat];
  const row = view.market.find((r) => r.some((x) => x.card === id));
  const { actions, paid, used } = view.turn;
  if (row) {
    const slot = row.find((x) => x.card === id);
    const buy = choices.find((x) => x.id.startsWith("buy:"));
    const effect = c.event ? `${esc(c.ifPurchased.text)} ` : "";
    if (buy)
      return `${name}${effect}${buy.cost ? `${plural(buy.cost, "rupee")}, spread over the cheaper cards.` : "It is free."}${slot.rupees ? ` You collect the ${slot.rupees} on it.` : ""}`;
    if (c.ifPurchased?.key === "public-withdrawal") return name + effect;
    return `${name}${effect}${!actions ? "You have no actions left." : paid.includes(id) ? "You put rupees on it this turn, so it has to wait." : "You cannot afford it."}`;
  }
  if (me.hand?.includes(id)) {
    const c1 = choices[0];
    if (!c1) return `${name}You have no actions left.`;
    return `${name}${c1.bribe ? `${esc(view.players[c1.bribe.to].name)} rules ${title(c.region)}, so this takes a bribe of ${c1.bribe.amount}.` : "Choose an end of your court."}`;
  }
  const mine = me.court.find((x) => x.card === id);
  if (!mine) return name;
  if (used.includes(id)) return `${name}Already used this turn.`;
  if (!c.actions.length) return `${name}This card has no actions.`;
  if (!choices.length)
    return `${name}${!mine.favored && !actions ? "You have no actions left." : "Nothing it does is possible right now."}`;
  return `${name}${mine.favored ? "It is favored, so using it is free." : "Using it takes an action."}${mine.hostage ? ` It is held hostage: ${esc(view.players[mine.hostage.to].name)} is owed ${mine.hostage.amount}.` : ""}`;
}

// ---------------------------------------------------------------- Playing

/** Applies a change to the session, redraws, and lets the next seat move. */
function change(next) {
  const before = snapshot();
  const oldLog = session.game.log.length;
  session = next;
  focus = null;
  store();
  const over = session.game.phase === "over";
  render();
  fly(before);
  const checks = session.game.log.slice(oldLog).filter((l) => l.check);
  if (checks.length) return showCheck(checks, oldLog);
  if (over) return showResult();
  advance();
}

function advance() {
  clearTimeout(timer);
  const actor = actorOf(session.game);
  if (actor === null) return;
  if (seats[actor].bot) {
    timer = setTimeout(
      () => change(play(session, actor, randomChoice(session.game, rng))),
      hurry ? 0 : BOT_DELAY,
    );
    return;
  }
  hurry = false;
  if (actor !== seat) {
    if (people() > 1) return passTo(actor);
    seat = actor;
    render();
  }
  showNeeded();
}

const choose = (id) => {
  if (id === "end") seenLog = session.game.log.length;
  change(play(session, seat, id));
};

/** On a phone, open the tab that holds what has to be clicked next. */
function showNeeded() {
  if (!narrow.matches) return;
  const { view, targets } = current();
  if (view.decision.type === "main") return;
  const has = (ids) => ids.some((id) => targets.has(`card:${id}`));
  if (has(view.players[seat].court.map((x) => x.card))) tab("court");
  else if (
    has(view.players.flatMap((p) => p.court.map((x) => x.card))) ||
    [...targets.keys()].some((k) => k.startsWith("player:"))
  )
    tab("rivals");
  else if (has(view.market.flat().map((x) => x.card))) tab("market");
}

function pick(key) {
  const { view, mine } = current();
  const act = mine && press(view.decision, key, focus);
  if (!act) return;
  if (act.choose) return choose(act.choose);
  focus = act.focus;
  if (focus && view.decision.type === "main" && narrow.matches)
    if (view.players[seat].hand?.includes(Number(key.slice(5)))) tab("court");
  render();
}

// ---------------------------------------------------------------- Cards in motion

const zoneOf = (el) =>
  el.closest(".rival")?.dataset.key ?? el.closest("#market, #hand, #court")?.id;
function snapshot() {
  const cards = new Map();
  if (calm.matches || hurry) return cards;
  for (const el of document.querySelectorAll('#app [data-key^="card:"]'))
    if (el.offsetParent)
      cards.set(el.dataset.key, {
        box: el.getBoundingClientRect(),
        zone: zoneOf(el),
      });
  return cards;
}
/** Sends cards that changed hands across the table. */
function fly(before) {
  const buyer = session.game.log.findLast((l) => l.price !== undefined);
  for (const [key, was] of before) {
    const id = Number(key.slice(5));
    let el = $(`#app [data-key="${key}"]`);
    if (!el && was.zone === "market" && buyer?.card === id && !CARDS[id].event)
      el = $(`#app [data-key="player:${buyer.p}"]`);
    if (!el?.offsetParent || zoneOf(el) === was.zone) continue;
    launch(id, was.box, el);
  }
  // A rival's card comes out of a hidden hand.
  for (const el of document.querySelectorAll('.rival [data-key^="card:"]')) {
    if (before.size && !before.has(el.dataset.key) && el.offsetParent)
      launch(
        Number(el.dataset.key.slice(5)),
        el.closest(".rival").getBoundingClientRect(),
        el,
      );
  }
}
function launch(id, from, el) {
  const to = el.getBoundingClientRect();
  const high = Math.max(from.height, to.height, 150);
  const img = new Image();
  img.src = face(id);
  img.className = "flying";
  img.style.height = `${high}px`;
  document.body.append(img);
  const at = (b) =>
    `translate(${b.left + b.width / 2}px, ${b.top + b.height / 2}px) translate(-50%, -50%)`;
  el.style.opacity = el.classList.contains("rival") ? "" : 0;
  const move = img.animate(
    [
      {
        transform: `${at(from)} scale(${Math.min(1, (from.height * 1.4) / high)})`,
      },
      { transform: `${at(to)} scale(${Math.min(1, to.height / high)})` },
    ],
    { duration: 480, easing: "cubic-bezier(.3,.7,.2,1)" },
  );
  move.onfinish = move.oncancel = () => {
    img.remove();
    el.style.opacity = "";
  };
}

// ---------------------------------------------------------------- Sheets

let afterSheet = null;
function sheet(html, { then = null, close = "Close", extra = "" } = {}) {
  const box = $("#sheet");
  hideZoom();
  clearTimeout(timer);
  box.innerHTML = `${html}<div class="acts">${button("close", close, "go")}${extra}</div>`;
  afterSheet = then ?? advance;
  if (!box.open) box.showModal();
}
$("#sheet").addEventListener("close", () => {
  const next = afterSheet;
  afterSheet = null;
  if (session) next?.();
});

const standings = (rows) => `<table>${rows.join("")}</table>`;
const seatName = (p) =>
  `<i class="chip" style="--c:var(--${COLORS[p]})"></i>${esc(session.game.players[p].name)}`;
function showCheck(lines) {
  const html = lines
    .map(({ check }) => {
      const { coalition, points, scores, blocks, final } = check;
      const why = coalition
        ? `${title(coalition)} had ${blocks[coalition]} blocks on the map. Loyal players score by influence, and the blocks are cleared.`
        : "Everyone scores by cylinders in play.";
      return `<h2>${final ? "Final Dominance Check" : "Dominance Check"}</h2>
        ${coalition ? `<img class="crest" style="--k:var(--${coalition})" src="art/pieces/${EMBLEM[coalition]}.svg" alt="">` : ""}
        <p><b>${coalition ? `The ${title(coalition)} coalition is dominant.` : "No coalition is dominant."}</b> ${why}</p>
        ${standings(points.map((n, p) => `<tr><th>${seatName(p)}</th><td>${scores[p] === null ? "not loyal" : plural(scores[p], coalition ? "influence" : "cylinder").replace("influences", "influence")}</td><td><b>+${n}</b></td></tr>`))}`;
    })
    .join("");
  sheet(html, {
    close: "Continue",
    then: () => (session.game.phase === "over" ? showResult() : advance()),
  });
}
function showResult() {
  const { players, result } = session.game;
  const names = result.winners.map((p) => players[p].name).join(" and ");
  const order = players
    .map((_, p) => p)
    .sort((a, b) => players[b].vp - players[a].vp);
  sheet(
    `<h2>${esc(names)} ${result.winners.length > 1 ? "share the win" : "wins"}</h2><p>${result.reason === "lead" ? "A lead of 4 points ends the game at once." : "The last Dominance Check ended the game."}</p>${standings(order.map((p) => `<tr><th>${seatName(p)}</th><td><b>${players[p].vp}</b> points</td></tr>`))}`,
    { then: () => {}, extra: button("new", "New game") },
  );
}
function passTo(actor) {
  const { players } = session.game;
  $("#app").hidden = true;
  cover(
    `<h1>Pass to ${esc(players[actor].name)}</h1><p>${esc(players[actor].name)} has a decision to make. Hands stay hidden until you continue.</p>${button(`take:${actor}`, `I am ${esc(players[actor].name)}`, "go")}`,
  );
}
function courtSheet(p) {
  const view = viewFor(session.game, seat);
  const pl = view.players[p];
  const ui = { targets: new Map(), focus: null };
  sheet(
    `<h2>${esc(pl.name)}'s court</h2><p>${pl.loyalty ? `Loyal to the ${title(pl.loyalty)} coalition. ` : ""}${plural(pl.influence, "influence").replace("influences", "influence")}, ${plural(pl.rupees, "rupee")} (${pl.taxShelter} sheltered from tax), ${plural(pl.cylinders, "cylinder")} in play, ${plural(pl.prizes.length, "prize")}.</p><div class="row">${pl.court.map(({ card }) => cardHTML(view, card, ui)).join("") || "No court cards yet."}</div>`,
  );
}
const cardSheet = (id) =>
  sheet(`<img class="big" src="${face(id)}" alt="${esc(CARDS[id].name)}">`);
const logSheet = () =>
  sheet(
    `<h2>Log</h2><ol class="log">${session.game.log
      .map(
        (l, i) =>
          `<li class="${l.start ? "start" : ""}${i >= seenLog ? " fresh" : ""}"${l.p === undefined ? "" : ` style="--c:var(--${COLORS[l.p]})"`}>${esc(l.text)}</li>`,
      )
      .reverse()
      .join("")}</ol>`,
  );
const CREDITS = `<p class="small">Pax Pamir: Second Edition is designed by Cole Wehrle and published by Wehrlegig Games. Its art, card text and board are used and adapted under <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/">CC BY-NC-SA 4.0</a>, with files prepared by the <a href="https://www.rally-the-troops.com/pax-pamir/">Rally the Troops</a> module and the <a href="https://github.com/Matthieuhakim/custom-pax-pamir">Pax Pamir card maker</a>. The table's art stays under that license. Non-commercial fan project, not affiliated with or endorsed by the publisher.</p>`;
const menuSheet = () =>
  sheet(
    `<h2>Menu</h2><div class="acts">${button("market", "See the market as full cards")}${button("new", "New game")}</div>${CREDITS}`,
  );
function marketSheet() {
  const view = viewFor(session.game, seat);
  sheet(
    `<h2>Market</h2><div class="stalls">${marketHTML(view, { targets: new Map(), buttons: [], focus: null }, true)}</div>`,
  );
}

// ---------------------------------------------------------------- Start screen

const KINDS = { person: "Person", bot: "Computer", none: "Empty" };
const SEATS = [
  ["Player 1", "person"],
  ["Maya", "bot"],
  ["Tom", "bot"],
  ["Leila", "none"],
  ["Omar", "none"],
];
function cover(html) {
  $("#cover").innerHTML = `<div class="plaque">${html}</div>`;
  $("#cover").hidden = false;
}
function startScreen() {
  clearTimeout(timer);
  $("#app").hidden = true;
  const saved = stored();
  cover(`<h1>Pax Pamir</h1>
    ${saved ? `<div class="acts">${button("resume", "Continue your game", "go")}</div>` : ""}
    <form id="setup"><p>Two to five players share this device. Computer players make random legal moves, so they are for trying the table out.</p>
    ${SEATS.map(
      ([name, kind], i) =>
        `<div class="seat"><i class="chip" style="--c:var(--${COLORS[i]})"></i><input id="name${i}" aria-label="Name of player ${i + 1}" maxlength="14" value="${name}"><select id="kind${i}" aria-label="Who plays seat ${i + 1}">${Object.entries(
          KINDS,
        )
          .map(
            ([k, v]) =>
              `<option value="${k}" ${k === kind ? "selected" : ""}>${v}</option>`,
          )
          .join("")}</select></div>`,
    ).join("")}
    <p id="oops" role="alert"></p><button class="btn ${saved ? "" : "go"}">Start a new game</button></form>${CREDITS}`);
}
function begin(event) {
  event.preventDefault();
  const list = SEATS.map(([fallback], i) => ({
    name: $(`#name${i}`).value.trim() || fallback,
    kind: $(`#kind${i}`).value,
  })).filter((x) => x.kind !== "none");
  if (list.length < 2 || list.every((x) => x.kind === "bot")) {
    $("#oops").textContent = "Pick at least two players, one of them a person.";
    return;
  }
  seats = list.map(({ name, kind }) => ({ name, bot: kind === "bot" }));
  session = startSession(createGame(seats.map((x) => x.name)));
  seat = seats.findIndex((x) => !x.bot);
  seenLog = 0;
  open();
}
function open() {
  $("#cover").hidden = true;
  $("#app").hidden = false;
  focus = null;
  store();
  render();
  advance();
}

function store() {
  try {
    localStorage.setItem(
      STORE,
      JSON.stringify({ save: save(session), seats, seat, seenLog }),
    );
  } catch {
    // Private windows may refuse storage; the game still works.
  }
}
function stored() {
  try {
    const kept = JSON.parse(localStorage.getItem(STORE));
    const old = kept && { ...kept, session: load(kept.save) };
    return old?.session.game.phase === "over" ? null : old;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- Input

function tab(name) {
  $("#app").dataset.tab = name;
  for (const b of document.querySelectorAll("#tabs button"))
    b.setAttribute("aria-pressed", b.dataset.do === `tab:${name}`);
}

const DO = {
  choose,
  tab,
  undo: () => change(undo(session, seat)),
  cancel() {
    focus = null;
    render();
  },
  hurry() {
    hurry = true;
    advance();
  },
  take(actor) {
    seat = Number(actor);
    open();
  },
  close: () => $("#sheet").close(),
  court: (p) => courtSheet(Number(p)),
  card: (id) => cardSheet(Number(id)),
  log: logSheet,
  menu: menuSheet,
  market: marketSheet,
  result: showResult,
  new() {
    afterSheet = null;
    $("#sheet").close();
    startScreen();
  },
  resume() {
    ({ session, seats, seat, seenLog } = stored());
    if (people() > 1 && !seats[actorOf(session.game)].bot)
      return passTo(actorOf(session.game));
    open();
  },
};
document.addEventListener("submit", begin);
document.addEventListener("click", (event) => {
  clearTimeout(hoverTimer);
  hideZoom();
  if (event.target.id === "sheet") return $("#sheet").close();
  const el = event.target.closest("[data-do], [data-key]");
  if (!el || el.disabled) return;
  const what = el.dataset.do;
  if (what?.startsWith("court:")) {
    const key = `player:${what.slice(6)}`;
    if (current().mine && current().targets.has(key)) return pick(key);
  }
  if (what) {
    const cut = what.indexOf(":");
    return cut < 0 ? DO[what]() : DO[what.slice(0, cut)](what.slice(cut + 1));
  }
  if (el.closest("#sheet")) return;
  pick(el.dataset.key);
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && focus && !$("#sheet").open) DO.cancel();
});

// ---- The full card, beside whatever the pointer rests on
let hoverTimer = 0;
const hideZoom = () => $("#zoom").classList.remove("on");
function showZoom(el) {
  const zoom = $("#zoom");
  const box = el.getBoundingClientRect();
  const [w, h] = [zoom.offsetWidth, zoom.offsetHeight];
  zoom.style.backgroundImage = `url(${face(el.dataset.zoom)})`;
  const prompt = $("#prompt").getBoundingClientRect();
  const floor = (canHover.matches ? prompt.top : innerHeight) - h - 8;
  const clamp = (x, max) => Math.max(8, Math.min(max, x));
  const market = el.closest("#market")?.getBoundingClientRect();
  const x = el.closest("#shelf")
    ? box.left + box.width / 2 - w / 2
    : market && !narrow.matches
      ? market.left - w - 8
      : box.right + 12;
  zoom.style.left = `${clamp(x, innerWidth - w - 8)}px`;
  zoom.style.top = `${clamp(el.closest("#shelf") ? floor : box.top - 40, floor)}px`;
  zoom.classList.add("on");
}
document.addEventListener("mouseover", (event) => {
  if (!canHover.matches) return;
  clearTimeout(hoverTimer);
  const el = event.target.closest("#app [data-zoom]");
  if (!el) return hideZoom();
  hoverTimer = setTimeout(() => el.isConnected && showZoom(el), 280);
});
document.addEventListener("contextmenu", (event) => {
  const el = event.target.closest("#app [data-zoom]");
  if (!el || canHover.matches) return;
  event.preventDefault();
  showZoom(el);
});
document.addEventListener("touchend", hideZoom);

buildBoard($("#map"));
tab("market");
startScreen();
