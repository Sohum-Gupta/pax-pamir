// What the lesson adds to the table: the teacher's words in the prompt bar, the
// list of chapters, and lighting up what a step talks about. The chapters and
// their rules live in ../game/lesson.js.
import { CHAPTERS } from "../game/lesson.js";
import { COLORS, esc, tool } from "./panels.js";

const btn = (what, label, cls = "") =>
  `<button type="button" class="btn ${cls}" data-do="${what}">${label}</button>`;
/** Our own text, with **bold** words. */
export const bold = (text) => esc(text).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");

const icon = (action, suit) =>
  `<img src="art/icons/act_${action}_${suit}.webp" alt="">`;
const ACTIONS = [
  ["tax", "economic", "Tax", "take rupees from the market or from players"],
  ["gift", "economic", "Gift", "2, 4 or 6 rupees for 1 influence"],
  ["build", "economic", "Build", "armies and roads where you rule"],
  ["move", "military", "Move", "armies along roads, spies along courts"],
  ["battle", "military", "Battle", "remove enemy pieces where you have some"],
  ["betray", "intelligence", "Betray", "throw out a card that holds your spy"],
];
const actionsHTML = () =>
  `<ul class="six">${ACTIONS.map(([key, suit, name, what]) => `<li>${icon(key, suit)}<b>${name}</b> ${what}</li>`).join("")}</ul>`;

const names = (list) =>
  list.length < 2
    ? list.join("")
    : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`;

/**
 * The prompt bar during a lesson. `shown` comes from lessonView, `choices` is
 * the HTML of the buttons for whatever is picked up, and `room` is the online
 * table when a group learns together, with its `unread` messages.
 */
export function lessonHTML(shown, lesson, choices, room, unread) {
  const { step, act, failed, at, steps } = shown;
  const chapter = CHAPTERS[lesson.chapter];
  const { hands, ready = [] } = room?.lesson ?? {};
  const mine = !room || hands === room.me;
  const waiting = room
    ? room.seats.filter((x, p) => !x.bot && x.here && !ready.includes(p))
    : [];
  const said = room && ready.includes(room.me);
  let text = bold(step.say);
  if (step.actions) text += actionsHTML();
  if (failed) text = `<b>Not this time.</b> ${esc(failed)}`;
  let extra = "";
  if (room && step && (act || failed) && !mine)
    extra = `<span class="turnof">${chipOf(hands)}${esc(room.seats[hands].name)} has the controls.${step.goal ? " Say what you would try." : ""}</span>`;
  else if (room && (act || failed))
    extra = `<span class="turnof">${chipOf(hands)}You have the controls for everybody.</span>`;
  else if (said)
    extra = `<span class="turnof">Waiting for ${esc(names(waiting.map((x) => x.name)))}.</span>`;
  const buttons = [
    choices,
    failed && mine ? btn("lesson:retry", "Start over", "go") : "",
    step.goal && !failed && mine
      ? btn("lesson:hint", "Hint") + btn("lesson:retry", "Start over")
      : "",
    !act && !failed && !said
      ? btn("lesson:next", room ? "Got it" : "Next", "go")
      : "",
    said && room.host ? btn("lesson:force", "Go on") : "",
  ].join("");
  const nav =
    ((lesson.chapter || at) && (!room || room.host) && !step.goal
      ? tool("back", 0, false, "lesson:back")
      : "") +
    (room ? tool("chat", unread) : "") +
    tool("menu");
  return `<div class="say"><p class="where-we-are"><b>${lesson.chapter + 1}. ${esc(chapter.title)}</b><span class="steps" role="img" aria-label="Step ${at + 1} of ${steps}">${Array.from({ length: steps }, (_, i) => `<i class="${i <= at ? "on" : ""}"></i>`).join("")}</span></p><p>${text}</p>${extra}</div><div class="choices">${buttons}<span class="nav">${nav}</span></div>`;
}
const chipOf = (p) => `<i class="chip" style="--c:var(--${COLORS[p]})"></i>`;

export function chaptersHTML(lesson, room) {
  const free = !room || room.host;
  return `<h2>The lesson</h2><p>${room ? "Everybody goes through it together, and takes turns at the controls." : "About 15 minutes. It keeps your place if you leave."}</p>
    <ol class="chapters">${CHAPTERS.map(
      ({ title }, i) =>
        `<li>${free ? btn(`lesson:chapter:${i}`, `${i + 1}. ${esc(title)}`, i === lesson?.chapter ? "now" : "") : `<span class="${i === lesson?.chapter ? "now" : ""}">${i + 1}. ${esc(title)}</span>`}</li>`,
    ).join("")}</ol>`;
}

export function finishedHTML(room) {
  if (!room)
    return `<h2>That was the lesson</h2><p>Now play a real game. A coach explains each new thing when it happens.</p><div class="acts">${btn("lesson:practice", "Play a coached game", "go")}</div>`;
  const away = room.seats
    .map((x, p) =>
      x.bot || x.here
        ? ""
        : `<div class="seat">${chipOf(p)}<b>${esc(x.name)}</b><span class="note">Away</span>${room.host && p ? btn(`remove:${p}`, "Play without them") : ""}</div>`,
    )
    .join("");
  return `<h2>That was the lesson</h2><p>Now play your first game. A coach explains each new thing when it happens, and every player can turn their own coach off in the menu. A first game may well take two hours. You can stop at any time and pick it up later.</p><div class="acts" id="first-game">${room.host ? btn("deal", "Deal our first game", "go") : "<p>The host deals the first game.</p>"}</div>${away && `<h3>Not here now</h3><p>They get a seat in the game all the same.</p>${away}`}`;
}

/** Lights up what a step talks about. Keys are tried as targets first. */
export function pointAt(list = []) {
  for (const el of document.querySelectorAll(".pointed"))
    el.classList.remove("pointed");
  const found = list.flatMap((key) =>
    [
      ...document.querySelectorAll(
        key[0] === "#" ? key : `#app [data-key="${key}"]`,
      ),
    ].slice(0, 1),
  );
  for (const el of found) el.classList.add("pointed");
  return found;
}
