// The table. It shows one seat's view and turns clicks into the engine's
// choices. Rules live in ../game; nothing here decides one. A game is either
// `session`, played on this device, or `room`, an online table whose server
// runs the game and sends this seat's view after every change.
import { CARDS, REGIONS, SUITS, title } from "../game/data.js";
import { DEFAULT_OPTIONS, actorOf, createGame } from "../game/engine.js";
import {
  canTravel,
  load,
  play,
  redo,
  save,
  startSession,
  undo,
} from "../game/history.js";
import {
  CHAPTERS,
  advance as study,
  back as stepBack,
  lessonStep,
  lessonView,
  newLesson,
  retry,
} from "../game/lesson.js";
import { pickMove } from "../game/policy.js";
import { forward, framesOf, record, rewind, startTape } from "./tape.js";
import { viewFor } from "../game/view.js";
import { buildBoard, drawBoard, strike } from "./board.js";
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
  regionHTML,
  rivalsHTML,
  tool,
  wakhanHTML,
} from "./panels.js";
import { coachSays, coaching, gotIt, setCoaching } from "./coach.js";
import {
  bold,
  chaptersHTML,
  finishedHTML,
  lessonHTML,
  pointAt,
} from "./lesson.js";
import { asksHTML, openDoor } from "./door.js";
import {
  alertState,
  alertsHTML,
  clearAlerts,
  enroll,
  onHomeScreen,
  tryOut,
  turnOff,
  turnOn,
} from "./alerts.js";
import { api, hosted, keepSeat, listen, mySeats, newKey } from "./net.js";
import {
  callBack,
  calm as stopCalling,
  chatHTML,
  lobbyHTML,
  newLinkHTML,
  playersHTML,
  replayHTML,
  rulesHTML,
  seatLinkHTML,
  chipParts,
  clockButtonsHTML,
  clockNewsHTML,
  clockNow,
  clockNowHTML,
  timerConfig,
  timerFormHTML,
  timersHTML,
  toast,
} from "./online.js";
import { animate, banner, eventsIn, petals, snapshot } from "./motion.js";
import {
  hush,
  muteHTML,
  play as hear,
  setSound,
  sound,
  soundHTML,
  soundsFor,
} from "./sound.js";
import { layout, press } from "./targets.js";
import { GUIDE, explain } from "./words.js";

const $ = (s) => document.querySelector(s);
const STORE = "pax-pamir-table";
// How long a computer's move stays before the next one, on this device.
const PACES = { calm: 1900, normal: 1000, quick: 450 };
const PACE = "pax-pamir-pace";
const pace = () => {
  try {
    return localStorage.getItem(PACE) in PACES
      ? localStorage.getItem(PACE)
      : "normal";
  } catch {
    return "normal";
  }
};
const REVEAL_DELAY = 1900; // a rival's played card is held up for everybody
const EVENT_DELAY = 2600; // and so is an event
const canHover = matchMedia("(hover: hover)");
const narrow = matchMedia("(max-width: 999px)");

let session = null; // the game on this device
let tape = null; // its choices since the deal; games from older versions lack it
let room = null; // the online table, as the server last described it
let line = null; // { id, key, stop, up } of the online table
let replay = null; // { frames, at, playing } while looking back
let view = null; // what is on screen
let since = 0; // how long the log was before the last move
let online = false; // whether this page's server hosts tables
let busy = false; // a move is on its way
let readChat = 0; // the last message seen
let seats = []; // { name, bot }
let seat = 0; // whose view is on screen
let focus = null; // the thing picked up, as a target key
let seenLog = 0; // log lines this seat has already lived through
let held = 0; // how long a rival's card is being held up
let hurry = false; // rush the computer seats until a person must decide
let timer = 0;
let sure = false; // "End turn early" was pressed once already
let lesson = null; // { chapter, picks } while learning, alone or as a table
let shown = null; // that lesson's step, as lessonView describes it

const people = () => seats.filter((x) => !x.bot).length;
const stopped = () =>
  !lesson && room && (room.clock.paused || room.seats[seat].auto || timeIsUp());
const current = () => {
  const mine =
    !replay &&
    view.decision.actor === seat &&
    !stopped() &&
    !(lesson && room && room.lesson.hands !== room.me);
  const decision = mine ? view.decision : { ...view.decision, choices: [] };
  return { view, mine, ...layout(decision, focus) };
};
/** Takes up the newest position, or the replayed one. */
function look() {
  const had = view?.log.length ?? 0;
  if (lesson) {
    shown = lessonView(lesson);
    view = shown.view;
  } else if (replay) {
    const { view: then, log } = replay.frames[replay.at];
    const all = room ? room.view.log : viewFor(session.game, seat).log;
    view = { ...then, seat, log: all.slice(0, log) };
  } else view = room ? room.view : viewFor(session.game, seat);
  if (view.log.length !== had) since = had;
}
/** What the last move did, in the log's words. */
function lately() {
  const worth = (l) => !l.drawn && !/ ends the turn\.$|'s turn\.$/.test(l.text);
  // Whoever comes back after some turns hears of this turn, not of the oldest.
  const missed = view.log.slice(since).filter((l) => l.start).length > 1;
  const from = missed ? view.log.findLastIndex((l) => l.start) : since;
  const told = view.log.slice(from).filter(worth).slice(0, 3);
  return (told.length ? told : [view.log.findLast(worth)])
    .map((l) => l?.text ?? "")
    .join(" ");
}
const travel = () =>
  lesson
    ? { undo: false, redo: false }
    : room
      ? room.travel
      : canTravel(session, seat);

// ---------------------------------------------------------------- Drawing

/** Drawing replaces most of the table, so whoever plays by keyboard is put back. */
function render() {
  const { key, do: act } = document.activeElement?.dataset ?? {};
  const inside = $("#app :focus-visible") !== null;
  paint();
  if (!inside || $("#app").contains(document.activeElement)) return;
  const again = key ? `[data-key="${key}"]` : act && `[data-do="${act}"]`;
  const el =
    (again && $(`#app ${again}:not(:disabled)`)) ??
    // Not a red button: a second press of the same key would set it off.
    $("#prompt .btn:not(.go, :disabled)");
  el?.focus({ preventScroll: true });
}
function paint() {
  look();
  const { mine, targets, buttons } = current();
  // In a lesson only the right thing can be picked, so it glows.
  const main =
    mine && view.decision.type === "main" && (!lesson || !!shown.step?.goal);
  // On an ordinary turn nearly everything can be picked, so nothing glows.
  const ui = {
    targets,
    buttons,
    focus,
    main,
    quiet: main,
    seats: lesson ? null : room?.seats,
  };
  $("#rivals").innerHTML = rivalsHTML(view, ui);
  $("#dominance").innerHTML = dominanceHTML(view);
  $("#market").innerHTML = marketHTML(view, ui);
  drawBoard($("#map"), view, COLORS, targets, main ? freshPieces() : undefined);
  $("#dial").innerHTML = dialHTML(view);
  $("#court").innerHTML = courtHTML(view, ui);
  $("#hand").innerHTML = handHTML(view, ui);
  // How many cards have to share the room of the shelf, see style.css.
  const { court, hand } = view.players[seat];
  const fan = Math.max(0, (hand?.length ?? 0) - 1);
  const shelf = $("#shelf").style;
  shelf.setProperty("--fan", Math.max(1, fan));
  shelf.setProperty("--laps", Math.max(1, court.length - 1 + fan));
  if (lesson) {
    const choices = mine
      ? buttons.map((c) => choiceButton(c, view)).join("") +
        (focus ? viewButton() + button("cancel", "Cancel") : "")
      : "";
    $("#prompt").innerHTML = lessonHTML(
      shown,
      lesson,
      choices,
      room,
      room ? unread() : 0,
    );
  } else
    $("#prompt").innerHTML = replay
      ? replayHTML(replay, view)
      : promptHTML(mine, main, buttons) + coachHTML();
  $("#app").classList.toggle("learning", !!lesson);
  // While something on the table has to be picked, the rest steps back.
  $("#app").classList.toggle("aim", mine && !main && targets.size > 0);
  // On phones a closed tab may hold some of what can be picked.
  for (const b of document.querySelectorAll("#tabs button"))
    b.classList.toggle("live", !main && !!$(`#${b.dataset.do.slice(4)} .can`));
  for (const el of pointAt(lesson && !focus ? shown.step?.point : []))
    if (el.closest("#market")) el.scrollIntoView({ block: "nearest" });
  $("#app").classList.toggle("replaying", !!replay);
  tick();
  $("#shelf").style.setProperty("--me", `var(--${COLORS[seat]})`);
  $("#app").dataset.color = COLORS[seat];
}

/** Pieces that rivals put down or moved since this seat last had a turn. */
const freshPieces = () =>
  new Set(
    view.log
      .slice(seenLog)
      .filter((l) => l.piece && l.p !== seat)
      .map((l) => l.piece),
  );

const unread = () => room.chat.filter((m) => m.id > readChat).length;
function coachHTML() {
  if (replay || (room && stopped())) return "";
  const tip = coachSays(view, focus, seenLog);
  return tip
    ? `<div class="coach"><b>Coach</b><p>${bold(tip.text)}</p>${tip.fixed ? "" : button(`gotit:${tip.id}`, "Got it")}</div>`
    : "";
}
const button = (what, label, cls = "", off = false) =>
  `<button class="btn ${cls}" data-do="${what}" ${off ? "disabled" : ""}>${label}</button>`;
/** What to click, for a choice that is made on the table itself. */
function howTo(targets) {
  const kinds = [...new Set([...targets.keys()].map((k) => k.split(":")[0]))];
  if (!kinds.length) return "";
  const what = { region: "region", border: "border", piece: "piece" };
  what.card = "card";
  what.player = "rival";
  const name = kinds.length === 1 && what[kinds[0]];
  return `${canHover.matches ? "Click" : "Tap"} ${name ? `a glowing ${name}` : "anything that glows"}.`;
}
/** What just became of an offer, and why there may be nothing to pay with. */
function aboutBribe(choices) {
  const { text } = view.log.at(-1);
  const refused = text.endsWith(" refuses.") ? `${esc(text)} ` : "";
  const poor = choices.some((c) => c.id === "pay" || c.id === "skip")
    ? ""
    : "You cannot pay that.";
  return refused + poor;
}
/**
 * What changing sides costs, before it is done. The coach says it at length.
 * `known` when the question itself says which side it is.
 */
function aboutSwitch(to, known = false) {
  const { loyalty, openGifts, prizes, court } = view.players[seat];
  if (!to || to === loyalty || coaching()) return "";
  const old = court.filter(({ card }) => {
    const { patriot } = CARDS[card];
    return patriot && patriot !== to;
  });
  const lost = [
    [3 - openGifts.length, "gift"],
    [prizes.length, "prize"],
    [old.length, "patriot"],
  ].flatMap(([n, what]) => (n ? [plural(n, what)] : []));
  const all = lost.join(", ").replace(/, ([^,]*)$/, " and $1");
  if (known) return all && `You would lose ${all}.`;
  return `You would change sides to the ${title(to)} coalition${all ? ` and lose ${all}` : ""}.`;
}
/** The engine's question, with a word on how to answer it. */
function ask(decision, targets) {
  if (decision.type === "main")
    return decision.choices.length === 1
      ? "<b>That was your turn.</b> End it when you are ready."
      : esc(decision.title);
  const title = esc(decision.title)
    .replace(/ offers 0 of the (.+) owed/, " asks you to waive the $1 owed")
    .replace(/([^.?!])$/, "$1.");
  const how =
    decision.type === "loyalty"
      ? "You score when it dominates. You can switch later."
      : decision.type === "bribe"
        ? aboutBribe(decision.choices)
        : decision.choices.some((c) => c.changesLoyalty)
          ? aboutSwitch(CARDS[decision.card].prize, true)
          : howTo(targets);
  return `<b>${title}</b> ${how}`;
}

/** What the others wait for, where "is playing" would leave them guessing. */
const DOING = {
  loyalty: "is choosing a first loyalty",
  bribe: "is deciding about a bribe",
  bribeOffer: "is answering an offer",
};
function promptHTML(mine, main, choices) {
  const news = main ? Math.max(0, view.log.length - seenLog) : 0;
  const { undo: back, redo: forth } = travel();
  const menu =
    (mine && !focus
      ? tool("undo", 0, !back) + (forth ? tool("redo") : "")
      : "") +
    tool("log", news) +
    (room ? tool("chat", unread()) : "") +
    tool("menu") +
    muteHTML();
  const clock = room
    ? '<button type="button" id="clock" data-do="timers" title="Clock"></button>'
    : "";
  if (view.phase === "over")
    return `<span class="say"><b>${esc(view.log.at(-1).text)}</b></span>${button("result", "See the scores", "go")}${menu}`;
  if (room?.clock.paused)
    return `<span class="say"><b>The table is paused.</b> ${room.host ? "Resume it when everybody is ready." : "The host can resume it."}</span>${room.host ? button("timer:resume", "Resume", "go") : ""}${clock}${menu}`;
  if (room?.seats[seat].auto)
    return `<span class="say"><b>The computer is playing for you.</b> ${esc(view.log.at(-1)?.text ?? "")}</span>${button(`auto:${seat}:off`, "Take your seat back", "go")}${clock}${menu}`;
  if (room && timeIsUp())
    return `<span class="say"><b>${view.decision.actor === seat ? "Your time is up." : `${esc(view.players[view.decision.actor].name)} is out of time.`}</b> ${room.clock.config.expiry === "computer" ? "The computer is taking over for this turn." : "The host can add time."}</span>${clock}${menu}`;
  if (!mine) {
    return `<span class="say"><b>${esc(view.players[view.decision.actor].name)} ${DOING[view.decision.type] ?? "is playing"}.</b> ${esc(lately())}</span>${clock}${room ? "" : tool("hurry")}${menu}`;
  }
  const text = focus
    ? focusText(view, main, choices)
    : main && view.turn.actions === 2 && !view.turn.used.length
      ? narrow.matches
        ? "<b>Your turn.</b> Pick any card."
        : "<b>Your turn.</b> Pick a card in the market, your hand or your court."
      : ask(view.decision, current().targets);
  const shown = choices.map((c) => choiceButton(c, view)).join("");
  const pips = main
    ? `<span class="pips" title="Cards of the favored suit act for free"><i class="word">Favored</i><img src="art/pieces/suit_${view.favored}.svg" alt="${view.favored}"></span><span class="pips" title="${plural(view.turn.actions, "action")} left"><i class="word">Actions</i>${[0, 1].map((i) => `<i class="dot ${i < view.turn.actions ? "on" : ""}"></i>`).join("")}</span>`
    : "";
  return `<span class="say">${text}</span>${clock}${focus ? "" : pips}${main && !focus ? menu + shown : shown + (focus ? viewButton() + button("cancel", "Cancel") : menu)}`;
}
const viewButton = () =>
  !canHover.matches && focus.startsWith("card:")
    ? button(focus, "View card")
    : "";

function choiceButton(c, view) {
  const [op] = c.id.split(":");
  const strong = ["buy", "play", "end", "pay", "accept"].includes(op) || c.suit;
  let label = esc(c.label);
  if (op === "buy") label = c.cost ? `Buy for ${c.cost}` : "Take it";
  if (op === "play") label = `${title(c.side)} end`;
  if (op === "act") {
    label = `${actionIcon(c.action, c.card)}${esc(c.label.split(": ").at(-1))}`;
    if (c.action === "gift") label += ` <small>from ${c.cost}</small>`;
  }
  if (c.place?.startsWith("gift:"))
    label = `Take your ${c.place.slice(5)}-rupee gift`;
  if (c.coalition)
    label = `<img src="art/pieces/${EMBLEM[c.coalition]}.svg" alt="">${label}`;
  if (c.suit)
    label = `<img src="art/pieces/suit_${c.suit}.svg" alt="">${label}`;
  if (op === "end" && view.turn.actions) {
    // It cannot be undone, so it takes a second press.
    const left = plural(view.turn.actions, "action");
    const early = narrow.matches ? "End turn" : "End turn early";
    label = sure ? `Give up ${left}` : early;
    return button(sure ? `choose:${c.id}` : "sure", label, sure ? "go" : "");
  }
  return button(`choose:${c.id}`, label, strong ? "go" : "");
}

/** Nobody can afford a card that is not offered, unless something else is wrong. */
function tooDear({ favored, players }, column) {
  const price = column * (favored === "military" ? 2 : 1);
  return `It costs ${plural(price, "rupee")} and you have ${players[seat].rupees}.`;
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
    return `${name}${effect}${!actions ? "You have no actions left." : paid.includes(id) ? "You put rupees on it this turn, so it has to wait." : tooDear(view, row.indexOf(slot))}`;
  }
  if (me.hand?.includes(id)) {
    const c1 = choices[0];
    if (!c1) return `${name}You have no actions left.`;
    return `${name}${c1.bribe ? `${esc(view.players[c1.bribe.to].name)} rules ${title(c.region)}, so this takes a bribe of ${c1.bribe.amount}.` : "Choose an end of your court."} ${aboutSwitch(c.patriot)}`;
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
  const before = snapshot(hurry);
  const old = view;
  session = next;
  focus = null;
  sure = false;
  store();
  render();
  happen(before, old, hurry);
  news(old.log.length);
}
/** Lets a change be seen and heard. */
function happen(before, old, rushed = false) {
  animate(before, old, view);
  const lines = view.log.slice(old.log.length);
  held = before && lines.some((l) => l.side && l.p !== seat) ? REVEAL_DELAY : 0;
  if (before && eventsIn(lines).length) held = EVENT_DELAY;
  if (rushed) return;
  lines
    .filter((l) => l.piece && l.from && !l.to && / removes /.test(l.text))
    .forEach((l) => strike($("#map"), l.from));
  soundsFor(old, view).forEach((name, i) => hear(name, i * 0.14));
  const now = view.turn.p;
  if (now !== old.turn.p && now === seat && view.phase !== "over" && !lesson) {
    banner("Your turn");
    if (!room) hear("turn", 0.35);
  }
  // Who dominates decides how the next check scores. A check tells it itself.
  if (view.dominant !== old.dominant && !lines.some((l) => l.check)) {
    const c = view.dominant;
    banner(c ? `${title(c)} dominance` : "No coalition dominates", c);
    hear("pledge", held ? 1.7 : 0.3);
    if (held) held += 1400;
  }
}
/** Shows a Dominance Check or the result, if one just happened. */
function news(oldLog) {
  const checks = view.log.slice(oldLog).filter((l) => l.check);
  if (checks.length) return showCheck(checks);
  if (view.phase === "over") return showResult();
  advance();
}

/** On this device: computer seats move, and people pass the device around. */
function advance() {
  clearTimeout(timer);
  if (room || lesson) return;
  const actor = actorOf(session.game);
  if (actor === null) return;
  if (seats[actor].bot) {
    timer = setTimeout(
      () =>
        make(actor, pickMove(session.game, Math.random, seats[actor].level)),
      hurry ? 0 : held || PACES[pace()],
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

/** Makes a move in a game on this device. */
function make(p, id) {
  const next = play(session, p, id);
  tape &&= record(tape, p, id);
  change(next);
}
/** Takes a move back or makes it again. */
function wind(travel, turn) {
  const next = travel(session, seat);
  tape &&= turn(tape);
  change(next);
}

const choose = (id) => {
  if (lesson) return learn("pick", { choice: id });
  if (id === "end") seenLog = view.log.length;
  if (room) return send("move", { choice: id });
  make(seat, id);
};

/** On a phone, open the tab that holds what has to be clicked next. */
function showNeeded() {
  if (!narrow.matches) return;
  const { targets } = current();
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
  if (busy) return;
  const { mine } = current();
  const act = mine && press(view.decision, key, focus);
  if (!act) return;
  if (lesson && act.focus && !shown.step.goal && !current().targets.has(key))
    return nudge();
  if (act.choose) return choose(act.choose);
  focus = act.focus;
  hear(focus ? "pick" : "lift");
  sure = false;
  if (focus && view.decision.type === "main" && narrow.matches)
    if (view.players[seat].hand?.includes(Number(key.slice(5)))) tab("court");
  render();
}

// ---------------------------------------------------------------- The lesson

const LESSON = "pax-pamir-lesson";
/** Where this browser left the lesson it takes alone. */
function lessonKept() {
  try {
    const kept = JSON.parse(localStorage.getItem(LESSON));
    if (kept) lessonView(kept); // it may be from an older lesson
    return kept;
  } catch {
    return null;
  }
}
function keepLesson() {
  try {
    if (lesson && !room) localStorage.setItem(LESSON, JSON.stringify(lesson));
  } catch {
    // It starts over next time.
  }
}
function openLesson(at = newLesson()) {
  leave();
  seat = 0;
  lesson = at.done ? newLesson(0) : at;
  keepLesson();
  $("#cover").hidden = true;
  $("#app").hidden = false;
  focus = null;
  render();
  showStep();
}
/** Shows a lesson as it is after a change, with cards flying as in a game. */
function showLesson(next) {
  const before = snapshot();
  const old = { ...view, chapter: lesson.chapter };
  lesson = next;
  keepLesson();
  focus = null;
  sure = false;
  if (lesson.done) return sheet(finishedHTML(room), { then: () => {} });
  render();
  const same =
    old.chapter === lesson.chapter && view.log.length >= old.log.length;
  if (same) happen(before, old);
  showStep();
  const checks = same
    ? view.log.slice(old.log.length).filter((l) => l.check)
    : [];
  if (checks.length) showCheck(checks);
}
/** Does something in the lesson: here, or for the whole table. */
function learn(op, input = {}) {
  if (room) return send("lesson", { op, step: lessonStep(lesson), ...input });
  const ways = {
    next: () => study(lesson),
    pick: () => study(lesson, input.choice),
    back: () => stepBack(lesson),
    retry: () => retry(lesson),
    chapter: () => newLesson(input.chapter),
  };
  showLesson(ways[op]());
}
/** On a phone, opens the tab that holds what the step is about. */
function showStep() {
  if (!narrow.matches) return;
  const el = document.querySelector("#app .can") ?? $(".pointed");
  const place = el?.closest("#market, #court, #rivals")?.id;
  if (place) tab(place);
}
function nudge() {
  const el = $("#prompt");
  hear("no");
  el.classList.remove("nudge");
  void el.offsetWidth; // so that the animation starts over
  el.classList.add("nudge");
}
const LEARN = {
  next: () => learn("next"),
  force: () => learn("force"),
  back: () => learn("back"),
  retry: () => learn("retry"),
  hint: () => sheet(`<h2>Hint</h2><p>${bold(shown.step.hint)}</p>`),
  list: () => sheet(chaptersHTML(lesson, room)),
  chapter(n) {
    if ($("#sheet").open) $("#sheet").close();
    if (lesson) learn("chapter", { chapter: Number(n) });
    else openLesson(newLesson(Number(n)));
  },
  start: () => openLesson(lessonKept() ?? newLesson()),
  /** A first real game: two easy rivals, and the coach. */
  practice() {
    $("#sheet").close();
    leave();
    setCoaching(true);
    deal([
      { name: remembered() || "Player 1", bot: false },
      { name: "Maya", bot: true, level: "easy" },
      { name: "Tom", bot: true, level: "easy" },
    ]);
  },
};

// ---------------------------------------------------------------- Sheets

let afterSheet = null;
/** An open window shuts off all that is outside it, so the question goes in. */
const asksBox = $("#asks");
function placeAsks() {
  const home = $("#sheet").open ? $("#sheet") : document.body;
  if (asksBox.parentNode !== home) home.prepend(asksBox);
}
function sheet(html, { then = null, close = "Close", extra = "" } = {}) {
  const box = $("#sheet");
  hideZoom();
  clearTimeout(timer);
  box.innerHTML = `${html}<div class="acts">${button("close", close, "go")}${extra}</div>`;
  afterSheet = then ?? advance;
  if (!box.open) {
    box.showModal();
    if (html.startsWith("<h2>")) hear("sheet");
  }
  placeAsks();
}
$("#sheet").addEventListener("close", () => {
  if ($("#sheet").open) return; // another one is open already
  const next = afterSheet;
  afterSheet = null;
  placeAsks();
  $("#sheet").innerHTML = "";
  if (view) next?.();
});

const standings = (rows) => `<table>${rows.join("")}</table>`;
const seatName = (p) =>
  `<i class="chip" style="--c:var(--${COLORS[p]})"></i>${esc(view.players[p].name)}`;
function showCheck(lines) {
  const html = lines
    .map(({ check }, i) => {
      const { coalition, points, scores, blocks, final } = check;
      const why = coalition
        ? `${title(coalition)} had ${blocks[coalition]} blocks on the map. Loyal players score by influence, and the blocks are cleared.`
        : "Everyone scores by cylinders in play.";
      return `<h2>${final ? "Final Dominance Check" : "Dominance Check"}</h2>
        ${coalition ? `<img class="crest" style="--k:var(--${coalition})" src="art/pieces/${EMBLEM[coalition]}.svg" alt="">` : ""}
        <p><b>${coalition ? `The ${title(coalition)} coalition is dominant.` : "No coalition is dominant."}</b> ${why}</p>
        ${standings(points.map((n, p) => `<tr style="--i:${p}"><th>${seatName(p)}</th><td>${scores[p] === null ? "not loyal" : plural(scores[p], coalition ? "influence" : "cylinder").replace("influences", "influence")}</td><td><b>${n ? `+${n}` : "–"}</b></td>${i === lines.length - 1 ? `<td class="note">${plural(view.players[p].vp, "point")}</td>` : ""}</tr>`))}`;
    })
    .join("");
  hear("council", 0.1);
  hush(4);
  lines
    .at(-1)
    .check.points.forEach((n, p) => n && hear("point", 0.7 + 0.14 * p));
  sheet(`<div class="council">${html}</div>`, {
    close: "Continue",
    then: () => (view.phase === "over" ? showResult() : advance()),
  });
}
function showResult() {
  const { players, result } = room ? room.view : view;
  const names = result.winners.map((p) => players[p].name).join(" and ");
  const order = players
    .map((_, p) => p)
    .sort((a, b) => players[b].vp - players[a].vp);
  // Every check of the game, headed by whoever dominated it.
  const checks = view.log.filter((l) => l.check).map((l) => l.check);
  const heads = checks
    .map(({ coalition: c }) =>
      c
        ? `<th><img style="--k:var(--${c})" src="art/pieces/${EMBLEM[c]}.svg" alt="${title(c)}" title="${title(c)} dominance"></th>`
        : '<th title="No coalition was dominant">none</th>',
    )
    .join("");
  const rows = order.map(
    (p, i) =>
      `<tr style="--i:${i}"${result.winners.includes(p) ? ' class="won"' : ""}><th>${seatName(p)}</th>${checks.map(({ points }) => `<td>${points[p] ? `+${points[p]}` : "–"}</td>`).join("")}<td><b>${players[p].vp}</b></td></tr>`,
  );
  hear("win");
  hush(5);
  sheet(
    `<div class="victors" aria-hidden="true">${result.winners.map((p) => `<span class="disc">${players[p].loyalty ? `<img class="ring" src="art/pieces/dial_${players[p].loyalty}.webp" alt="">` : ""}<img src="art/pieces/dial_${COLORS[p]}.webp" alt=""></span>`).join("")}</div><h2 class="won">${esc(names)} ${result.winners.length > 1 ? "share the win" : "wins"}</h2><p>${result.reason === "lead" ? "A lead of 4 points ends the game at once." : "The last Dominance Check ended the game."}</p><table class="scores"><tr><td class="note">Dominant</td>${heads}<td class="note">Total</td></tr>${rows.join("")}</table>`,
    {
      then: () => {},
      extra:
        (room || tape ? button("replay", "Watch the replay") : "") +
        button("new", room ? "Leave the table" : "New game"),
    },
  );
  petals();
}
function passTo(actor) {
  look();
  const { players } = view;
  $("#app").hidden = true;
  cover(
    `<h1 class="pass"><img src="art/pieces/cylinder_${COLORS[actor]}.svg" alt="">Pass to ${esc(players[actor].name)}</h1><p>${esc(players[actor].name)} has a decision to make. Hands stay hidden until you continue.</p>${button(`take:${actor}`, `I am ${esc(players[actor].name)}`, "go")}`,
  );
}
function courtSheet(p) {
  const pl = view.players[p];
  const ui = { targets: new Map(), focus: null };
  sheet(
    `<h2>${esc(pl.name)}'s court</h2><p>${view.wakhan?.seat === p ? "Loyal to all three coalitions. " : pl.loyalty ? `Loyal to the ${title(pl.loyalty)} coalition. ` : ""}${plural(pl.influence, "influence").replace("influences", "influence")}, ${plural(pl.rupees, "rupee")} (${pl.taxShelter} sheltered from tax), ${plural(pl.cylinders, "cylinder")} in play, ${plural(pl.prizes.length, "prize")}.</p><div class="row">${pl.court.map(({ card }) => cardHTML(view, card, ui)).join("") || "No court cards yet."}</div>`,
    view.wakhan?.seat === p ? { extra: button("wakhan", "Her card") } : {},
  );
}
const wakhanSheet = () => sheet(wakhanHTML(view));
const cardSheet = (id) =>
  sheet(
    `<div class="reading"><img class="big" src="${face(id)}" alt="${esc(CARDS[id].name)}"><div>${explain(id)}</div></div>`,
  );
const logSheet = () =>
  sheet(
    `<h2>Log</h2><ol class="log">${view.log
      .map(
        (l, i) =>
          `<li class="${l.start ? "start" : ""}${i >= seenLog ? " fresh" : ""}"${l.p === undefined ? "" : ` style="--c:var(--${COLORS[l.p]})"`}>${esc(l.text)}</li>`,
      )
      .reverse()
      .join("")}</ol>`,
  );
const CREDITS = `<details class="about"><summary>About and credits</summary><p class="small">Pax Pamir: Second Edition is designed by Cole Wehrle and published by Wehrlegig Games. Its art, card text and board are used and adapted under <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/">CC BY-NC-SA 4.0</a>, with files prepared by the <a href="https://www.rally-the-troops.com/pax-pamir/">Rally the Troops</a> module and the <a href="https://github.com/Matthieuhakim/custom-pax-pamir">Pax Pamir card maker</a>. The table's art stays under that license. Non-commercial fan project, not affiliated with or endorsed by the publisher. The music and sounds are original, played on the <a href="https://packages.ubuntu.com/noble/fluid-soundfont-gm">FluidR3</a> sound font.</p></details>`;
const menuSheet = () =>
  sheet(
    `<h2>Menu</h2><div class="acts menu">${button("guide", "How to play")}${lesson ? button("lesson:list", "Chapters") : button("market", "See the market as full cards") + button("coach", coaching() ? "Turn the coach off" : "Turn the coach on")}${button("sound", "Sound")}${
      lesson
        ? (room ? button("players", "Players") : "") +
          button("new", room ? "Leave the table" : "Leave the lesson")
        : room
          ? button("replay", "Replay the game") +
            button("timers", "Clock") +
            button("alerts", "Alerts") +
            button("players", "Players") +
            button("device", "Play on another device") +
            button("record", "Save a game record") +
            button("new", "Leave the table")
          : (tape ? button("replay", "Replay the game") : "") +
            (seats.some((x) => x.bot)
              ? button("pace", `Computer players: ${pace()} pace`)
              : "") +
            button("new", "New game")
    }</div>${room && !lesson ? '<p class="small">Leaving keeps your seat. Your tables are listed on the start screen.</p>' : ""}<p class="small keys">Keys: left and right go round what you can choose, Enter chooses, Escape goes back, L log, ${lesson ? "" : `R replay, U undo, ${room ? "C chat, T clock, " : ""}`}M sound.</p>${CREDITS}`,
  );
function marketSheet() {
  sheet(
    `<h2>Market</h2><div class="stalls">${marketHTML(view, { targets: new Map(), buttons: [], focus: null }, true)}</div>`,
  );
}

// ---------------------------------------------------------------- Start screen

const chosenRules = () => {
  const on = (key) => $(`[data-option="${key}"]`).checked;
  return {
    openHands: on("openHands"),
    spyTrack: on("spyTrack") ? "online" : "rulebook",
    claimTaxesEmptyCourts: on("claimTaxesEmptyCourts"),
  };
};
const TITLE = `<div class="crests" aria-hidden="true">${["afghan", "british", "russian"].map((c) => `<i style="--k:var(--${c})"><img src="art/pieces/${EMBLEM[c]}.svg" alt=""></i>`).join("")}</div><h1>Pax Pamir</h1><p class="motto">Afghanistan, 1823. Whose friend are you today?</p>`;
const KINDS = {
  person: "Person",
  easy: "Computer, easy",
  medium: "Computer, medium",
  hard: "Computer, hard",
  wakhan: "Wakhan",
  none: "Empty",
};
const SEATS = [
  ["Player 1", "person"],
  ["Maya", "hard"],
  ["Tom", "hard"],
  ["Leila", "none"],
  ["Omar", "none"],
];
function cover(html, screen = "") {
  const box = $("#cover");
  const plaque = box.querySelector(".plaque");
  // An update of the screen that is open must not make it appear anew.
  if (screen && !box.hidden && plaque?.dataset.screen === screen) {
    const { id, dataset } = document.activeElement;
    draw(plaque, html);
    const again = [
      ...plaque.querySelectorAll("[id], [data-do], [data-option]"),
    ];
    again
      .find((el) =>
        id
          ? el.id === id
          : (dataset.do && el.dataset.do === dataset.do) ||
            (dataset.option && el.dataset.option === dataset.option),
      )
      ?.focus({ preventScroll: true });
    return;
  }
  box.innerHTML = `${muteHTML()}<div class="plaque" data-screen="${screen}"></div>`;
  draw(box.querySelector(".plaque"), html);
  box.hidden = false;
}
function startScreen() {
  clearTimeout(timer);
  leave();
  $("#app").hidden = true;
  if (!online) return deviceScreen();
  const name = remembered();
  const tables = Object.entries(mySeats()).sort(([, a], [, b]) => b.at - a.at);
  // Whoever has a game going comes back for that game.
  const going = [
    stored()
      ? `<div class="acts">${button("resume", "Continue your game", "go")}</div>`
      : "",
    ...tables
      .slice(0, 6)
      .map(
        ([id, x]) =>
          `<div class="seat"><b>${esc(x.title ?? "Waiting to start")}</b><span class="note">${new Date(x.at).toLocaleDateString()}</span>${button(`table:${id}`, "Open")}${button(`forget:${id}`, "Forget")}</div>`,
      ),
  ].join("");
  cover(`${TITLE}
    ${going ? `<h2>${tables.length ? "Your tables" : "Welcome back"}</h2>${going}` : ""}
    ${learnHTML()}
    ${onHomeScreen() ? `<h2>Open a link</h2><form id="link-in"><p>Links you get open in your browser. To play here, copy the link and paste it.</p><div class="seat"><input id="pasted" aria-label="Link to a table" placeholder="Link to a table" required autocomplete="off"><button class="btn go">Open</button></div><p role="alert"></p></form>` : ""}
    <h2>Play online</h2>
    <form id="host"><p>Open a table, send your friends the link, and play from your own devices. The computer can fill empty seats.</p>
    <div class="seat"><input id="myname" aria-label="Your name" placeholder="Your name" maxlength="14" required autocomplete="nickname" value="${esc(name)}"><button class="btn go">Open a table</button></div>
    <p id="oops" role="alert"></p></form>
    <h2>Play on this device</h2>
    <div class="acts">${button("local", "Set up a game here")}${button("guide", "How to play")}</div>
    ${CREDITS}`);
}
/** Fetches the pieces ahead, so that the first map does not fill in piece by piece. */
addEventListener("load", () => {
  for (const kind of ["afghan", "british", "russian"])
    for (const piece of ["army", "road"])
      new Image().src = `art/pieces/${piece}_${kind}.svg`;
  for (const color of COLORS)
    new Image().src = `art/pieces/cylinder_${color}.svg`;
});
/** The way into the lesson, on the start screens. */
function learnHTML() {
  const kept = lessonKept();
  const under = kept && !kept.done && (kept.chapter || kept.picks.length);
  return `<h2>New to the game?</h2><p>Learn it on the real table, one move at a time. ${online ? "To learn with friends, open a table below and choose <b>Learn together</b> when they are in." : ""}</p>
    <div class="acts">${button("lesson:start", under ? `Go on with chapter ${kept.chapter + 1} of ${CHAPTERS.length}` : "Learn to play", "go")}${under || kept?.done ? button("lesson:list", "Chapters") + button("lesson:practice", "Play a coached game") : ""}</div>`;
}
const SETUP = "pax-pamir-setup";
/** Who sat here last time, or one person against two computers. */
function lastSetup() {
  try {
    const kept = JSON.parse(localStorage.getItem(SETUP));
    if (
      kept?.length === SEATS.length &&
      kept.every(([name, kind]) => typeof name === "string" && KINDS[kind])
    )
      return kept;
  } catch {
    // Then the usual players it is.
  }
  const [[name, kind], ...others] = SEATS;
  return [[remembered() || name, kind], ...others];
}
function deviceScreen() {
  const saved = stored();
  cover(`${TITLE}
    ${online ? "" : learnHTML()}
    ${saved ? `<div class="acts">${button("resume", "Continue your game", "go")}</div>` : ""}
    <form id="setup"><p>Two to five players share this device.</p>
    <p class="small">Alone, or two of you? Give a seat to <b>Wakhan</b>, the automated opponent from the rulebook. She plays against one or two others.</p>
    ${lastSetup()
      .map(
        ([name, kind], i) =>
          `<div class="seat"><i class="chip" style="--c:var(--${COLORS[i]})"></i><input id="name${i}" aria-label="Name of player ${i + 1}" maxlength="14" value="${esc(kind === "wakhan" ? "Wakhan" : name)}" ${kind === "wakhan" ? "readonly" : ""}><select id="kind${i}" data-kind="${i}" aria-label="Who plays seat ${i + 1}">${Object.entries(
            KINDS,
          )
            .map(
              ([k, v]) =>
                `<option value="${k}" ${k === kind ? "selected" : ""}>${v}</option>`,
            )
            .join("")}</select></div>`,
      )
      .join("")}
    <details><summary>House rules</summary>${rulesHTML(DEFAULT_OPTIONS)}</details>
    <p id="oops" role="alert"></p><div class="acts"><button class="btn ${saved ? "" : "go"}">Start a new game</button>${button("solo", "You against Wakhan")}${button("guide", "How to play")}${online ? button("home", "Back") : ""}</div></form>${CREDITS}`);
}
function begin() {
  const setup = SEATS.map(([fallback], i) => [
    $(`#name${i}`).value.trim() || fallback,
    $(`#kind${i}`).value,
  ]);
  const list = setup
    .map(([name, kind]) => ({ name, kind }))
    .filter((x) => x.kind !== "none");
  const wakhans = list.filter((x) => x.kind === "wakhan").length;
  const problem =
    list.length < 2 || !list.some((x) => x.kind === "person")
      ? "Pick at least two players, one of them a person."
      : wakhans > 1
        ? "There is only one Wakhan. Give the other seat to somebody else."
        : wakhans && list.length > 3
          ? "Wakhan plays against one or two others. Set the other seats to Empty."
          : "";
  if (problem) {
    $("#oops").textContent = problem;
    return;
  }
  try {
    localStorage.setItem(SETUP, JSON.stringify(setup));
  } catch {
    // They will have to set it up again.
  }
  const options = chosenRules();
  leave();
  deal(
    list.map(({ name, kind }) => ({
      name,
      bot: kind !== "person",
      level: kind,
    })),
    options,
  );
}
/** One person against Wakhan, without setting up every seat. */
function solo() {
  const options = chosenRules();
  const name = $("#name0").value.trim() || SEATS[0][0];
  leave();
  deal(
    [
      { name, bot: false, level: "person" },
      { name: "Wakhan", bot: true, level: "wakhan" },
    ],
    options,
  );
}
/** Starts a game on this device. */
function deal(list, options = {}) {
  seats = list;
  const wakhan = seats.findIndex((x) => x.level === "wakhan");
  session = startSession(
    createGame(
      seats.map((x) => x.name),
      wakhan < 0 ? options : { ...options, wakhan },
    ),
  );
  tape = startTape(session.game);
  seat = seats.findIndex((x) => !x.bot);
  seenLog = 0;
  open();
}
function open() {
  $("#cover").hidden = true;
  $("#cover").innerHTML = "";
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
      JSON.stringify({ save: save(session), tape, seats, seat, seenLog }),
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

// ---------------------------------------------------------------- Online tables

const NAME = "pax-pamir-name";
const remembered = () => {
  try {
    return localStorage.getItem(NAME) ?? "";
  } catch {
    return "";
  }
};
function remember(name) {
  try {
    localStorage.setItem(NAME, name);
  } catch {
    // They will have to type it again.
  }
}
/** Links use the address friends can reach, which the host may not be using. */
const linkTo = (hash) =>
  `${room?.address ?? location.origin}${location.pathname}#${hash}`;
const NO_LINK_YET =
  "Still getting an address your friends can reach. Try again in a moment.";
const showHash = (hash) =>
  history.replaceState(null, "", hash ? `#${hash}` : location.pathname);

function leave() {
  // A window about the old table must not lie over what comes next.
  afterSheet = null;
  $("#sheet").close();
  door?.leave();
  door = null;
  line?.stop();
  line = null;
  room = null;
  replay = null;
  session = null;
  lesson = null;
  shown = null;
  view = null;
  busy = false;
  stopCalling();
  $("#chat").hidden = true;
  showLine();
  draw(asksBox, "");
}
/** Says how the line is, once it is worth saying. */
function showLine() {
  const el = $("#offline");
  const down = line?.down ? Date.now() - line.down : 0;
  const late = line?.sending && Date.now() - line.sending > 1500;
  const own = ["localhost", "127.0.0.1"].includes(location.hostname);
  const text = !line?.down
    ? late
      ? "Sending your move."
      : ""
    : down < 30_000
      ? "The connection dropped. Reconnecting."
      : own
        ? "Pax Pamir has stopped on this computer. Open it again, and the game goes on."
        : `Still no answer. Check your internet. If that works, the game may have a new address: ask ${room?.host ? "for" : "the host for"} the link again.`;
  el.hidden = !text;
  el.classList.toggle("calm", !line?.down);
  const more = down >= 30_000 ? button("again", "Try now") : "";
  draw(el, `<span>${text}</span>${more}`);
}
/** Sits down at a table this browser has the key for. */
function sit(id, key, invite = null) {
  leave();
  // A browser that stores nothing keeps the seat in the page's address.
  const kept = mySeats()[id]?.key === key;
  showHash(kept ? `table=${id}` : `seat=${id}.${key}`);
  $("#app").hidden = true;
  cover(
    `<h1>Pax Pamir</h1><p>Finding your table.</p><div class="acts">${button("home", "Back")}</div>`,
  );
  line = { id, key, down: null, sending: 0 };
  enroll(line);
  clearAlerts(id);
  line.stop = listen(id, key, {
    onRoom: arrive,
    onLine(down) {
      line.down = down;
      showLine();
    },
    onGone(why, status) {
      if (status === 403) keepSeat(id, null);
      if (status === 403 && invite) return visit(id, invite);
      showHash("");
      startScreen();
      toast(why, { bad: true });
    },
  });
}
/** Sends a request about this table and takes up the answer. */
async function send(action, input = {}) {
  const from = line;
  const isMove = ["move", "undo", "redo"].includes(action);
  if (isMove) {
    if (busy) return;
    busy = true;
    from.sending = Date.now();
  }
  try {
    const answer = await api(`rooms/${from.id}/${action}`, {
      key: from.key,
      body: { move: room.move, ...input },
    });
    if (from === line && !answer.left) arrive(answer);
    return answer;
  } catch (error) {
    if (from === line) toast(error.message, { bad: true });
  } finally {
    if (isMove && from === line) {
      busy = false;
      from.sending = 0;
      showLine();
    }
  }
}

const ICONS = [
  ...["tax", "gift", "build", "move", "battle", "betray"].flatMap((act) =>
    SUITS.map((suit) => `icons/act_${act}_${suit}.webp`),
  ),
  ...REGIONS.map((name) => `icons/region_${name}.webp`),
  ...["army", "road", "spy", "tribe", "leverage"].map(
    (name) => `icons/${name}.webp`,
  ),
  ...SUITS.map((suit) => `pieces/suit_${suit}.svg`),
  "pieces/favored_suit_marker.svg",
];
/** Fetches pictures while people gather, so that nothing holds up the start. */
function unpack() {
  const big = ["board", "market", "back"].map((name) => `${name}.webp`);
  for (const name of [...ICONS, ...big]) {
    const img = new Image();
    img.fetchPriority = "low";
    img.src = `art/${name}`;
  }
}
let dealt = false;
/**
 * Fetches every card while the game goes on, so that none shows up blank when
 * it is drawn or read. One at a time with a rest in between, because they may
 * come over the host's own line at home. Phones may be paying for theirs.
 */
async function unpackCards() {
  if (dealt || !canHover.matches || navigator.connection?.saveData) return;
  dealt = true;
  for (const id of Object.keys(CARDS)) {
    await new Promise((done) => setTimeout(done, 250));
    await new Promise((done) => {
      const img = new Image();
      img.fetchPriority = "low";
      img.onload = img.onerror = done;
      img.src = face(id);
    });
  }
}
let knownAddress = null; // where friends reached the host's computer
/** Takes up an update from the server. */
function arrive(next) {
  if (!line || next.id !== line.id) return;
  // Answers can overtake each other. A stamp counts up until a restart.
  const [boot, count] = next.stamp.split(".");
  const [known, last] = room?.stamp.split(".") ?? [];
  if (boot === known && Number(count) < Number(last)) return;
  if (boot === known && next.stamp === room.stamp && next.move === room.move)
    return;
  const old = room;
  room = { ...next, received: Date.now() };
  seat = room.status === "lesson" ? 0 : room.me;
  const title = room.seats.map((x) => x.name).join(", ");
  if (!old || title !== old.seats.map((x) => x.name).join(", "))
    keepSeat(room.id, { key: line.key, title });
  const fresh = old
    ? room.notices.filter((n) => n.at > (old.notices.at(-1)?.at ?? 0))
    : [];
  // The open clock window shows news of the clock itself.
  for (const n of fresh) if (!n.clock || !$("#clock-now")) toast(n.text);
  const asks = asksHTML(room);
  if (asks && !drawn.get(asksBox)) callBack("Somebody is at the door");
  draw(asksBox, asks);
  placeAsks();
  if (old && room.host && !old.host)
    toast("The host is away, so you can run the table until they are back.");
  if (room.host && room.address && knownAddress !== room.address) {
    if (knownAddress?.startsWith("https"))
      toast(
        "Your friends' address has changed. Send them the table's link again.",
      );
    knownAddress = room.address;
  }
  if (old?.build && old.build !== room.build) {
    if (room.status === "lobby") return location.reload();
    toast("A newer version of the game is out. Reload the page to get it.");
  }
  if (room.status === "lobby") {
    if (!old) unpack();
    return cover(lobbyHTML(room, invitation()), "lobby");
  }
  clearAlerts(room.id);
  hearChat(old);
  if (room.status === "lesson") return arriveLesson(old);
  if (lesson) {
    // The lesson is over and the first game begins.
    lesson = null;
    shown = null;
    afterSheet = null;
    $("#sheet").close();
  }
  if (room.taught && !old?.view && !taughtHere(room.id)) setCoaching(true);
  const moved = !old?.view || old.move !== room.move;
  if (moved) {
    lively = Date.now();
    // Whatever was on its way has arrived, even if its answer got lost.
    busy = false;
    line.sending = 0;
    showLine();
  }
  const ready = (r) =>
    r?.view?.decision.actor === r?.me && !r.seats[r.me].auto && !r.clock.paused;
  if (ready(room) && !(old?.view && ready(old))) callBack();
  if (!ready(room)) stopCalling();
  if (fresh.some((n) => n.clock && n.seat === seat)) callBack("Your clock");
  noteGains(old);
  if (replay) return;
  if (!old?.view) {
    view = room.view;
    // Everything before this visit counts as seen.
    seenLog = view.log.length;
    focus = null;
    $("#cover").hidden = true;
    $("#cover").innerHTML = "";
    $("#app").hidden = false;
    render();
    unpackCards();
    if (view.phase === "over") return showResult();
    return showNeeded();
  }
  if (!moved) {
    // Chat and the like must not disturb what the player is pointing at.
    const table = ({ status, seats, travel, clock }) =>
      JSON.stringify([status, seats, travel, clock.paused, clock.config]);
    if (table(old) !== table(room)) render();
    return tick();
  }
  const before = snapshot();
  focus = null;
  sure = false;
  render();
  happen(before, old.view);
  news(old.view.log.length);
  if (current().mine) showNeeded();
}

/** The link that brings people to this table, if this browser knows it. */
function invitation() {
  const { invite } = mySeats()[room.id] ?? {};
  return invite && linkTo(`join=${room.id}.${invite}`);
}
/** Turns the coach on once for each table that learned together. */
function taughtHere(id) {
  if (mySeats()[id]?.coached) return true;
  keepSeat(id, { coached: true });
  return false;
}
function arriveLesson(old) {
  const next = room.lesson;
  if (old?.status !== "lesson") {
    lesson = next;
    $("#cover").hidden = true;
    $("#cover").innerHTML = "";
    $("#app").hidden = false;
    focus = null;
    render();
    if (lesson.done) sheet(finishedHTML(room), { then: () => {} });
    return showStep();
  }
  if (
    lessonStep(next) !== lessonStep(lesson) ||
    !!next.done !== !!lesson.done
  ) {
    if ($("#sheet").open) $("#sheet").close();
    return showLesson(next);
  }
  lesson = next;
  if (!lesson.done) render();
  else if ($("#first-game") && finishedHTML(room) !== finishedHTML(old))
    sheet(finishedHTML(room), { then: () => {} });
}

const timeIsUp = () =>
  room.clock.config.expiry !== "overtime" &&
  (clockNow(room).remaining ?? 1) <= 0;
let gain = null; // time just added to each bank, shown for a moment
let gainTimer = 0;
function noteGains(old) {
  const [before, now] = [old?.clock.gained, room.clock.gained];
  if (!before || !now || !room.clock.bank) return;
  const more = now.map((ms, p) => Math.max(0, ms - before[p]));
  if (!more.some(Boolean)) return;
  gain = more;
  clearTimeout(gainTimer);
  gainTimer = setTimeout(() => (gain = null), 2500);
}
/** Redraws only what differs, so that a click never lands on a dead button. */
const drawn = new WeakMap();
function draw(el, html) {
  if (!el || drawn.get(el) === html) return;
  drawn.set(el, html);
  el.innerHTML = html;
}
let wasUp = false;
let ticked = 0; // the last second that was heard
function tick() {
  if (!room?.view) return;
  if (room.status === "playing" && $("#clock-now")) {
    draw($("#clock-now"), clockNowHTML(room, gain));
    draw($("#clock-acts"), clockButtonsHTML(room));
    draw($("#clock-news"), clockNewsHTML(room));
  }
  if (replay) return;
  if (timeIsUp() !== wasUp) {
    wasUp = !wasUp;
    return render();
  }
  const el = $("#clock");
  if (!el) return;
  const { text, note, low } = chipParts(room, gain);
  draw(el, `<b>${text}</b>${note ? `<small>${note}</small>` : ""}`);
  el.classList.toggle("low", low);
  el.classList.toggle("untimed", text === "Untimed");
  const left = Math.ceil((clockNow(room).remaining ?? Infinity) / 1000);
  if (low && left !== ticked && left <= 10 && view.decision.actor === seat)
    hear("clock");
  ticked = left;
}
setInterval(tick, 500);
setInterval(showLine, 1000);

// A phone that locks itself drops out of the game, so its screen stays on while
// a game is on, for ten minutes after the last thing that happened.
let screenLock = null;
let lively = 0;
let wanting = false;
async function keepScreenOn() {
  const want =
    ["playing", "lesson"].includes(room?.status) &&
    !document.hidden &&
    Date.now() - lively < 600_000;
  if (!want) {
    screenLock?.release();
    screenLock = null;
  } else if (!wanting && (!screenLock || screenLock.released)) {
    wanting = true;
    screenLock =
      (await navigator.wakeLock?.request("screen").catch(() => null)) ?? null;
    wanting = false;
  }
}
document.addEventListener("pointerdown", () => (lively = Date.now()));
document.addEventListener("visibilitychange", keepScreenOn);
document.addEventListener(
  "visibilitychange",
  () => line && clearAlerts(line.id),
);
// Somebody chose an alert while the game was open.
navigator.serviceWorker?.addEventListener("message", ({ data }) => {
  const kept = mySeats()[data.table];
  if (kept && line?.id !== data.table) sit(data.table, kept.key);
});
setInterval(keepScreenOn, 5000);

function hearChat(old) {
  const last = room.chat.at(-1)?.id ?? 0;
  const before = old && old.status !== "lobby";
  if (!before) readChat = last;
  const open = !$("#chat").hidden;
  const fresh = room.chat.filter((m) => m.id > readChat && m.seat !== room.me);
  if (open || !fresh.length) readChat = last;
  if (before && last !== (old.chat.at(-1)?.id ?? 0)) {
    if (open) drawChat();
    else {
      const { seat: from, text } = room.chat.at(-1);
      if (from !== room.me) toast(`${room.seats[from]?.name}: ${text}`);
      if (!replay && old.status === room.status) render();
    }
  }
}
function drawChat() {
  const list = $("#chat ol");
  list.innerHTML = chatHTML(room);
  list.scrollTop = list.scrollHeight;
}

async function openReplay() {
  try {
    const { frames } = room
      ? await api(`rooms/${line.id}/replay`, { key: line.key })
      : { frames: framesOf(tape) };
    if (!frames.length || !(room || session)) return;
    clearTimeout(timer);
    replay = { frames, at: 0, playing: false };
    afterSheet = null;
    $("#sheet").close();
    focus = null;
    render();
  } catch (error) {
    toast(error.message, { bad: true });
  }
}
function seek(at) {
  const before = Math.abs(at - replay.at) === 1 ? snapshot() : null;
  const old = view;
  replay.at = Math.max(0, Math.min(replay.frames.length - 1, at));
  if (replay.at === replay.frames.length - 1) replay.playing = false;
  // Dragging must not replace the slider that is being dragged.
  const slider = $("#scrub");
  const held = document.activeElement === slider;
  render();
  if (held) {
    slider.value = replay.at;
    slider.max = replay.frames.length - 1;
    $("#scrub").replaceWith(slider);
    slider.focus();
  }
  if (before) happen(before, old);
}
const REPLAY = {
  back: () => seek(replay.at - 1),
  next: () => seek(replay.at + 1),
  play() {
    replay.playing = !replay.playing;
    render();
    const run = () => {
      if (!replay?.playing) return;
      seek(replay.at + 1);
      timer = setTimeout(run, 1400);
    };
    clearTimeout(timer);
    if (replay.playing) timer = setTimeout(run, 300);
  },
  leave() {
    clearTimeout(timer);
    replay = null;
    render();
    if (!room) advance();
  },
};

const FORMS = {
  setup: begin,
  async host(form) {
    const name = form.querySelector("#myname").value.trim();
    remember(name);
    const made = await api("rooms", { body: { name, key: hostKey } });
    hostKey = newKey();
    keepSeat(made.room.id, { key: made.key, invite: made.invite });
    sit(made.room.id, made.key);
  },
  "link-in"(form) {
    const link = form.querySelector("#pasted").value;
    const [hash] = link.match(/#(join|seat)=\w+\.[\w-]+/) ?? [];
    if (!hash) throw new Error("That is not a link to a table.");
    showHash(hash.slice(1));
    route();
  },
  async join(form) {
    const name = form.querySelector("#myname").value.trim();
    remember(name);
    await door.join(name);
  },
  async timer(form) {
    form.querySelector('[role="alert"]').textContent = "";
    if (!(await send("timer", { op: "set", config: timerConfig(form) })))
      return;
    if (room.status === "lobby") return $("#sheet").close();
    form.closest("details").open = false;
    $("#limits").innerHTML = timerFormHTML(room.clock.config);
  },
  async say(form) {
    const field = form.querySelector("input");
    const text = field.value.trim();
    if (text && (await send("chat", { text }))) field.value = "";
  },
};
let hostKey = newKey(); // the same if the first try got no answer
let door = null; // the way in, for somebody with an invitation

/** Gives the Mac app what this browser holds. The app opened this page. */
async function handOver() {
  $("#app").hidden = true;
  const kept = Object.entries(localStorage).filter(([key]) =>
    key.startsWith("pax-pamir-"),
  );
  const done = await fetch("/hand-over", {
    method: "POST",
    body: JSON.stringify(Object.fromEntries(kept)),
  }).then(
    (x) => x.ok,
    () => false,
  );
  cover(
    done
      ? "<h1>All moved</h1><p>Your tables from this browser are in the Pax Pamir app now. You can close this tab.</p>"
      : "<h1>That did not work</h1><p>Choose Bring Tables from Browser in the Pax Pamir app again.</p>",
  );
}
/** Opens whatever the address points at. */
function route() {
  if (location.hash === "#hand-over") return handOver();
  // Messages can add a full stop or a bracket to the end of a link.
  const [, what, id, secret] =
    location.hash.match(/^#(\w+)=(\w+)(?:\.([\w-]+))?/) ?? [];
  if (!online || !what) return startScreen();
  const kept = mySeats()[id];
  if (what === "seat" && secret) {
    keepSeat(id, { key: secret });
    return sit(id, secret);
  }
  const invite = what === "join" ? secret : null;
  // The icon on an iPhone's Home Screen starts here, always with the first seat
  // it had. Its storage is its own, not the browser's.
  if (what === "home" && secret && !openedBefore()) {
    keepSeat(id, { key: secret });
    return sit(id, secret);
  }
  if (kept) return sit(id, kept.key, invite);
  if (invite) return visit(id, invite);
  showHash("");
  startScreen();
}
const OPENED = "pax-pamir-opened";
/** Whether this icon was opened before, so that a seat given up stays so. */
function openedBefore() {
  try {
    const before = localStorage.getItem(OPENED) !== null;
    localStorage.setItem(OPENED, "yes");
    return before;
  } catch {
    return false;
  }
}
/** Stands at the door of a table with its invitation. */
function visit(id, invite) {
  leave();
  $("#app").hidden = true;
  door = openDoor({
    id,
    invite,
    name: remembered(),
    show: cover,
    enter(key) {
      keepSeat(id, { key, invite });
      sit(id, key);
    },
  });
}

// ---------------------------------------------------------------- Input

function tab(name) {
  $("#app").dataset.tab = name;
  for (const b of document.querySelectorAll("#tabs button"))
    b.setAttribute("aria-pressed", b.dataset.do === `tab:${name}`);
}

const redrawAlerts = async (work) => {
  try {
    await work(line);
    if ($("#alerts-oops")) DO.alerts();
  } catch (error) {
    const oops = $("#alerts-oops");
    if (oops) oops.textContent = error.message;
    else toast(error.message, { bad: true });
  }
};
const ALERTS = {
  on: () => redrawAlerts(turnOn),
  off: () => redrawAlerts(turnOff),
  try: () =>
    redrawAlerts(async (from) => {
      const result = await tryOut(from);
      if (result !== "sent")
        throw new Error(
          "The alert did not get through. New alerts can take a minute to start, so try again shortly. If it still fails, turn them off and on.",
        );
      toast(
        "Sent. If nothing appears, look whether this device lets the browser show notifications.",
      );
    }),
};
const DO = {
  choose,
  tab,
  undo: () => (room ? send("undo") : wind(undo, rewind)),
  redo: () => (room ? send("redo") : wind(redo, forward)),
  cancel() {
    focus = null;
    hear("lift");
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
    showHash("");
    startScreen();
  },
  home() {
    showHash("");
    startScreen();
  },
  local: deviceScreen,
  guide: () => sheet(GUIDE, view ? {} : { then: () => {} }),
  sure() {
    sure = true;
    render();
  },
  table: (id) => sit(id, mySeats()[id].key),
  forget(id) {
    keepSeat(id, null);
    startScreen();
  },
  bot: () => send("bot"),
  // In the lobby it adds her, and at the table it shows her card.
  wakhan: () => (view ? wakhanSheet() : send("wakhan")),
  solo,
  start: () => send("start"),
  deal: () => send("start"),
  learn: () => send("learn"),
  lesson(rest) {
    const [op, n] = rest.split(":");
    LEARN[op](n);
  },
  gotit(id) {
    gotIt(id);
    render();
  },
  coach() {
    setCoaching(!coaching());
    render();
    menuSheet();
  },
  async remove(p) {
    const own = Number(p) === room.me;
    const from = line;
    if (own) from.stop();
    const done = await send("remove", { seat: Number(p) });
    // Still at the table, so it has to go on following it.
    if (own && !done && from === line) return sit(from.id, from.key);
    if (done && own) {
      keepSeat(line.id, null);
      DO.home();
    } else if ($("#sheet").open && lesson && !lesson.done) DO.players();
  },
  timers() {
    sheet(timersHTML(room), { then: () => {} });
    tick();
  },
  async timer(rest) {
    const [op, seconds, p] = rest.split(":");
    const time = seconds && { seconds: Number(seconds), seat: Number(p) };
    if ((await send("timer", { op, ...time })) && $("#limits"))
      $("#limits").innerHTML = timerFormHTML(room.clock.config);
  },
  alerts(what) {
    if (what) return ALERTS[what]();
    // On an iPhone, the icon they add now opens this address: their seat.
    const adding = alertState() === "home";
    if (adding && !/^#home=/.test(location.hash)) {
      const back = location.hash.slice(1);
      const from = line;
      showHash(`home=${from.id}.${from.key}`);
      const restore = () => line === from && showHash(back);
      $("#sheet").addEventListener("close", restore, { once: true });
    }
    sheet(alertsHTML(), { then: () => {} });
  },
  players: () => sheet(playersHTML(room, invitation())),
  again: () => line?.stop.again(),
  knock: () => door?.look(),
  claim: (p) => door?.claim(Number(p)),
  admit(rest) {
    const [ask, yes] = rest.split(":");
    return send("admit", { ask, yes: yes === "yes" });
  },
  reload: () => location.reload(),
  async auto(rest) {
    const [p, on] = rest.split(":");
    await send("auto", { seat: Number(p), on: on === "on" });
    if ($("#sheet").open) $("#sheet").close();
  },
  device() {
    if (room.opening) return toast(NO_LINK_YET);
    sheet(seatLinkHTML(linkTo(`seat=${line.id}.${line.key}`)));
  },
  async relink(p) {
    if (room.opening) return toast(NO_LINK_YET);
    const { granted } = (await send("relink", { seat: Number(p) })) ?? {};
    if (!granted) return;
    const link = linkTo(`seat=${room.id}.${granted.key}`);
    sheet(newLinkHTML(room.seats[p].name, link));
  },
  async copy(id) {
    const field = $(`#${id}`);
    field.select();
    try {
      await navigator.clipboard.writeText(field.value);
    } catch {
      // Pages opened over plain Wi-Fi may only copy the old way.
      document.execCommand("copy");
    }
    toast("Copied.");
  },
  pace() {
    const all = Object.keys(PACES);
    try {
      localStorage.setItem(PACE, all[(all.indexOf(pace()) + 1) % all.length]);
    } catch {
      // Private windows may refuse storage; the pace stays normal.
    }
    menuSheet();
    $('#sheet [data-do="pace"]').focus();
  },
  sound: () => sheet(soundHTML(), view ? {} : { then: () => {} }),
  mute() {
    setSound({ mute: !sound().mute });
    hear("tap");
    drawMute();
  },
  async share() {
    try {
      await navigator.share({
        title: "Pax Pamir",
        text: "Join my table for a game of Pax Pamir.",
        url: invitation(),
      });
    } catch {
      // They changed their mind, or can still copy the link.
    }
  },
  record() {
    const { id, seats, options, view: now } = room;
    const data = { table: id, seats, options, position: now };
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(data, null, 1)], { type: "application/json" }),
    );
    a.download = `pax-pamir-${id}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  },
  chat() {
    const box = $("#chat");
    box.hidden = !box.hidden;
    if (!box.hidden) {
      readChat = room.chat.at(-1)?.id ?? 0;
      drawChat();
      box.querySelector("input").focus();
    }
    if (!replay) render();
  },
  replay: (what) => (what ? REPLAY[what]() : openReplay()),
  resume() {
    leave();
    ({ session, tape = null, seats, seat, seenLog } = stored());
    if (people() > 1 && !seats[actorOf(session.game)].bot)
      return passTo(actorOf(session.game));
    open();
  },
};
document.addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    await FORMS[event.target.id]?.(event.target);
  } catch (error) {
    const oops = event.target.querySelector('[role="alert"]');
    if (oops) oops.textContent = error.message;
    else toast(error.message, { bad: true });
  }
});
document.addEventListener("input", (event) => {
  if (event.target.id === "scrub" && replay) seek(Number(event.target.value));
  const kind = event.target.dataset.volume;
  if (kind) {
    // Moving either slider also ends a mute, so the other one shows its level.
    const wasMute = sound().mute;
    setSound({ mute: false, [kind]: Number(event.target.value) });
    if (wasMute)
      for (const el of document.querySelectorAll("[data-volume]"))
        el.value = sound()[el.dataset.volume];
    if (kind === "effects") hear("block");
    drawMute();
  }
});
document.addEventListener("change", (event) => {
  const { kind } = event.target.dataset;
  if (kind) {
    // Wakhan brings her own name.
    const name = $(`#name${kind}`);
    const hers = event.target.value === "wakhan";
    if (hers) name.value = "Wakhan";
    else if (name.readOnly) name.value = SEATS[kind][0];
    name.readOnly = hers;
  }
  if (event.target.name === "pace")
    $("#limits").innerHTML = timerFormHTML(
      room.clock.config,
      event.target.value,
    );
  if (event.target.dataset.option && room)
    send("options", { options: chosenRules() });
  const { level } = event.target.dataset;
  if (level && room) send("level", { seat: +level, level: event.target.value });
});
document.addEventListener("click", (event) => {
  clearTimeout(hoverTimer);
  under = null;
  hideZoom();
  if (event.target.id === "sheet") return $("#sheet").close();
  const el = event.target.closest("[data-do], [data-key]");
  if (!el || el.disabled) return;
  const what = el.dataset.do;
  // While rivals can be chosen, the buttons on their panels choose them too.
  const rival = what && el.closest(".rival")?.dataset.key;
  if (rival && current().mine && current().targets.has(rival))
    return pick(rival);
  if (what) {
    if (!/^(choose|mute|cancel)/.test(what)) hear("tap");
    const cut = what.indexOf(":");
    return cut < 0 ? DO[what]() : DO[what.slice(0, cut)](what.slice(cut + 1));
  }
  if (el.closest("#sheet") || busy) return;
  // A card in a rival's panel stands for the rival when only the rival counts.
  const { targets } = current();
  const holder = el.parentElement.closest("[data-key]");
  const key = [el, holder].find((x) => targets.has(x?.dataset.key)) ?? el;
  const region = regionOf(event.target); // none if the tap was a choice
  pick(key.dataset.key);
  if (region && !canHover.matches) showRegion(region);
});
const TOOL = /^(undo|redo|log|chat|menu|mute|hurry|timer)/;
/** The arrow keys go round what can be chosen now, past everything else. */
function step(by) {
  const { mine, targets } = current();
  if (!mine) return;
  const parts = [...document.querySelectorAll("#app [data-key], #prompt .btn")];
  const spots = parts
    .filter(({ dataset, disabled }) =>
      dataset.key
        ? targets.has(dataset.key)
        : !disabled && !TOOL.test(dataset.do),
    )
    // A rival is chosen by name.
    .map((el) => (el.matches("section") ? el.querySelector("button") : el))
    .filter((el) => el.getClientRects().length);
  if (!spots.length) return;
  const at = spots.indexOf(document.activeElement);
  const next = at < 0 && by < 0 ? -1 : at + by;
  spots.at(next % spots.length).focus();
}
document.addEventListener("keydown", (event) => {
  const spot = event.target.closest?.('#map [role="button"]');
  if (spot && (event.key === "Enter" || event.key === " ")) {
    event.preventDefault();
    return pick(spot.dataset.key);
  }
  if (
    event.key.toLowerCase() === "m" &&
    !event.target.closest?.("input:not([type=range]), select, textarea") &&
    !(event.ctrlKey || event.metaKey || event.altKey)
  )
    return DO.mute();
  if (event.key === "Escape" && !$("#sheet").open) {
    if (focus) return DO.cancel();
    if (!$("#chat").hidden) return DO.chat();
  }
  if (
    !view ||
    $("#app").hidden ||
    $("#sheet").open ||
    event.target.closest("input, select, textarea") ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey
  )
    return;
  const key = event.key.toLowerCase();
  if (replay) {
    if (key === "arrowleft") REPLAY.back();
    if (key === "arrowright") REPLAY.next();
    if (key === "r") REPLAY.leave();
    return;
  }
  if (key === "arrowright" || key === "arrowleft") {
    event.preventDefault();
    return step(key === "arrowright" ? 1 : -1);
  }
  if (key === "l") logSheet();
  if (key === "u" && current().mine && travel().undo) DO.undo();
  if (key === "r" && !lesson && (room || tape)) openReplay();
  if (!room) return;
  if (key === "c") {
    event.preventDefault();
    DO.chat();
  }
  if (key === "t" && room.status === "playing") DO.timers();
});

// ---- The full card, beside whatever the pointer rests on
let hoverTimer = 0;
const hideZoom = () => $("#zoom").classList.remove("on");
function showZoom(el) {
  const zoom = $("#zoom");
  const box = el.getBoundingClientRect();
  zoom.dataset.card = el.dataset.zoom;
  zoom.innerHTML = `<img src="${face(el.dataset.zoom)}" alt=""><div>${explain(el.dataset.zoom)}</div>`;
  const [w, h] = [zoom.offsetWidth, zoom.offsetHeight];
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
/** The region of the map under an element, unless a choice is being made there. */
function regionOf(el) {
  const key = el?.closest?.("#map [data-key]")?.dataset.key;
  if (!key || !view || replay || current().targets.has(key)) return null;
  const at = key.startsWith("piece:") ? key.split("@")[1] : key.slice(7);
  return at in view.rulers ? at : null;
}
function showRegion(region) {
  const zoom = $("#zoom");
  delete zoom.dataset.card;
  zoom.innerHTML = `<div class="land">${regionHTML(view, region)}</div>`;
  const box = $(`#map [data-key="region:${region}"]`).getBoundingClientRect();
  const map = $("#map").getBoundingClientRect();
  const [w, h] = [zoom.offsetWidth, zoom.offsetHeight];
  // Beside the region, so that its pieces stay in sight.
  const left = box.left - map.left > w ? box.left - w + 12 : box.right - 12;
  zoom.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, left))}px`;
  zoom.style.top = `${Math.max(8, Math.min(innerHeight - h - 8, box.top + 8))}px`;
  zoom.classList.add("on");
}
// Cards also slide under a pointer that lies still. Those wait for it to move, so
// that nothing opens over the table unasked.
let point = "";
let under = null;
const at = (event) => `${event.clientX},${event.clientY}`;
const rest = (el) => {
  under = null;
  clearTimeout(hoverTimer);
  hoverTimer = setTimeout(() => el.isConnected && showZoom(el), 280);
};
document.addEventListener("mouseover", (event) => {
  if (!canHover.matches) return;
  const el = event.target.closest("#app [data-zoom]");
  // The table was redrawn under a card that is being read.
  if (el && el.dataset.zoom === $("#zoom.on")?.dataset.card) return;
  under = null;
  clearTimeout(hoverTimer);
  hideZoom();
  const region = el ? null : regionOf(event.target);
  if (region)
    hoverTimer = setTimeout(() => {
      if (event.target.isConnected && !$("#app.aim")) showRegion(region);
    }, 500);
  if (!el) return;
  if (at(event) === point) under = el;
  else rest(el);
});
document.addEventListener("mousemove", (event) => {
  if (at(event) === point) return;
  point = at(event);
  if (under) rest(under);
});
document.addEventListener("contextmenu", (event) => {
  const el = event.target.closest("#app [data-zoom]");
  if (!el || canHover.matches) return;
  event.preventDefault();
  showZoom(el);
});
document.addEventListener("touchend", hideZoom);

/** Shows on every speaker button whether the sound is on. */
function drawMute() {
  for (const el of document.querySelectorAll(".mute"))
    el.outerHTML = muteHTML();
}

buildBoard($("#map"));
tab("market");
window.addEventListener("hashchange", route);
const expected = /^#(join|table|seat|home)=/.test(location.hash);
online = await hosted(expected);
if (!online && expected)
  cover(
    `<h1>Pax Pamir</h1><p>The game's server cannot be reached. Check your internet, or ask your host whether the game is running.</p><div class="acts">${button("reload", "Try again", "go")}</div>`,
  );
else route();
