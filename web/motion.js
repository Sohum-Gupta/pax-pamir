// Everything that moves between two positions: cards and coins crossing the
// table, market cards closing up, numbers that change, banners and petals. The
// board moves its own pieces. All of it is for show, so it never blocks a click.
import { CARDS, title } from "../game/data.js";
import { EMBLEM, face } from "./panels.js";

const $ = (s) => document.querySelector(s);
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const shown = (el) => (el?.offsetParent ? el : null);
const zoneOf = (el) =>
  el.closest(".rival")?.dataset.key ?? el.closest("#market, #hand, #court")?.id;
const GLIDE = "cubic-bezier(.3,.7,.2,1)";

/** Where every card lies and what every number says, before a change. */
export function snapshot(rushed = false) {
  if (calm.matches || rushed) return null;
  const cards = new Map();
  for (const el of document.querySelectorAll('#app [data-key^="card:"]'))
    if (el.offsetParent)
      cards.set(el.dataset.key, {
        box: el.getBoundingClientRect(),
        zone: zoneOf(el),
      });
  const numbers = new Map(
    [...document.querySelectorAll("#app [data-n]")].map((el) => [
      el.dataset.n,
      el.textContent,
    ]),
  );
  return { cards, numbers };
}

/** Plays what happened between two views, after the new one has been drawn. */
export function animate(before, old, now) {
  if (!before) return;
  const lines = now.log.slice(old.log.length);
  moveCards(before.cards, now, lines);
  if (now.log.length >= old.log.length) moveCoins(old, now, lines);
  for (const el of document.querySelectorAll("#app [data-n]")) {
    const was = before.numbers.get(el.dataset.n);
    if (was !== undefined && was !== el.textContent && shown(el))
      el.animate(
        [
          { transform: "scale(1)" },
          { transform: "scale(1.5)", color: "var(--pop)", offset: 0.35 },
          { transform: "scale(1)" },
        ],
        { duration: 650, easing: "ease-out" },
      );
  }
}

function moveCards(cards, now, lines) {
  const buyer = lines.findLast((l) => l.price !== undefined);
  for (const [key, was] of cards) {
    const id = Number(key.slice(5));
    let el = $(`#app [data-key="${key}"]`);
    if (!el && was.zone === "market" && buyer?.card === id && !CARDS[id].event)
      el = $(`#app [data-key="player:${buyer.p}"]`);
    if (!shown(el)) continue;
    if (zoneOf(el) !== was.zone) launch(id, was.box, el);
    else slide(el, was.box);
  }
  if (!cards.size) return;
  const played = lines.find((l) => l.side && l.p !== now.seat);
  if (played) reveal(played, cards);
  // A rival's card comes out of a hidden hand, face down at first.
  for (const el of document.querySelectorAll('.rival [data-key^="card:"]'))
    if (
      !cards.has(el.dataset.key) &&
      el.offsetParent &&
      el.dataset.key !== `card:${played?.card}`
    )
      launch(
        Number(el.dataset.key.slice(5)),
        el.closest(".rival").getBoundingClientRect(),
        el,
      );
  // New cards are dealt into the market.
  let n = 0;
  for (const el of document.querySelectorAll('#market [data-key^="card:"]'))
    if (!cards.has(el.dataset.key) && el.offsetParent)
      el.animate(
        [
          { transform: "translateX(70px) rotate(3deg)", opacity: 0 },
          { transform: "none", opacity: 1 },
        ],
        {
          duration: 420,
          delay: 180 + 90 * n++,
          easing: GLIDE,
          fill: "backwards",
        },
      );
}
/** A card that only shifted within its row. */
function slide(el, from) {
  const to = el.getBoundingClientRect();
  const [dx, dy] = [from.left - to.left, from.top - to.top];
  if (Math.abs(dx) + Math.abs(dy) < 4) return;
  el.animate(
    [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }],
    { duration: 460, easing: GLIDE },
  );
}
/** A card that changed hands: it rises off the table on its way. */
function launch(id, from, el) {
  const to = el.getBoundingClientRect();
  const high = Math.max(from.height, to.height, 170);
  const img = new Image();
  img.src = face(id);
  img.className = "flying";
  img.style.height = `${high}px`;
  document.body.append(img);
  const middle = (b) => [b.left + b.width / 2, b.top + b.height / 2];
  const [[ax, ay], [bx, by]] = [middle(from), middle(to)];
  const at = (x, y, scale, turn = 0) =>
    `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${scale}) rotate(${turn}deg)`;
  const lean = Math.max(-9, Math.min(9, (bx - ax) / 60));
  const stays = el.classList.contains("rival");
  el.style.opacity = stays ? "" : 0;
  const move = img.animate(
    [
      { transform: at(ax, ay, Math.min(1, (from.height * 1.4) / high)) },
      {
        transform: at((ax + bx) / 2, (ay + by) / 2 - 34, 1.08, lean),
        offset: 0.5,
      },
      {
        transform: at(bx, by, Math.min(1, to.height / high)),
        opacity: stays ? 0 : 1,
      },
    ],
    { duration: 620, easing: "cubic-bezier(.45,.05,.25,1)" },
  );
  move.onfinish = move.oncancel = () => {
    img.remove();
    el.style.opacity = "";
  };
}

/** A rival's card is held up over the map before it joins their court. */
function reveal({ card, p }, before) {
  const key = `card:${card}`;
  if (before.has(key)) return;
  // The ribbon waits until the card is gone.
  ribbon = Math.max(ribbon, Date.now() + 1700);
  const el = shown($(`.rival [data-key="${key}"]`));
  const home =
    el ??
    shown($(`.rival[data-player="${p}"]`)) ??
    shown($('[data-do="tab:rivals"]'));
  const map = $("#map").getBoundingClientRect();
  if (!home || !map.width) return;
  const from = (home.closest(".rival") ?? home).getBoundingClientRect();
  const to = home.getBoundingClientRect();
  const high = Math.min(map.height * 0.94, 360);
  const img = new Image();
  img.src = face(card);
  img.className = "flying held";
  img.style.height = `${high}px`;
  document.body.append(img);
  const at = (b, scale, turn = 0) =>
    `translate(${b.left + b.width / 2}px, ${b.top + b.height / 2}px) translate(-50%, -50%) scale(${scale}) rotate(${turn}deg)`;
  if (el) el.style.opacity = 0;
  const move = img.animate(
    [
      { transform: at(from, 0.2, -6), opacity: 0, easing: GLIDE },
      {
        transform: at(map, 1),
        opacity: 1,
        offset: 0.22,
        easing: "linear",
      },
      {
        transform: at(map, 1.03),
        opacity: 1,
        offset: 0.78,
        easing: "cubic-bezier(.5,0,.3,1)",
      },
      { transform: at(to, Math.min(1, to.height / high)), opacity: el ? 1 : 0 },
    ],
    { duration: 1750 },
  );
  move.onfinish = move.oncancel = () => {
    img.remove();
    if (el) el.style.opacity = "";
  };
}

// ---------------------------------------------------------------- Coins

const purse = (p, now) =>
  p === now.seat
    ? [...document.querySelectorAll('#dial [data-purse="me"]')].find(shown)
    : (shown($(`.rival[data-player="${p}"] [data-purse]`)) ??
      shown($('[data-do="tab:rivals"]')));
const stall = (row, col) =>
  shown($("#market").children[col * 3 + 1 + row]) ??
  shown($('[data-do="tab:market"]'));
/** Sends rupees from whoever lost them to whoever, or whatever, gained them. */
function moveCoins(old, now, lines) {
  const from = [];
  const to = [];
  const note = (change, el) => {
    if (el) (change < 0 ? from : to).push(...Array(Math.abs(change)).fill(el));
  };
  now.players.forEach((pl, p) =>
    note(pl.rupees - old.players[p].rupees, purse(p, now)),
  );
  // When the market closes up, rupees ride along on their cards.
  if (!lines.some((l) => l.drawn || l.start))
    now.market.forEach((row, r) =>
      row.forEach((slot, c) =>
        note(slot.rupees - old.market[r][c].rupees, stall(r, c)),
      ),
    );
  if (!from.length && !to.length) return;
  const bank = $("#market .price:last-of-type") ?? $("#dominance");
  const n = Math.min(12, Math.max(from.length, to.length));
  for (let i = 0; i < n; i++)
    toss(from[i] ?? (shown(bank) || $("#dominance")), to[i], i * 65);
}
function toss(a, b, delay) {
  if (!a || !b || a === b) return;
  const [f, t] = [a.getBoundingClientRect(), b.getBoundingClientRect()];
  const coin = new Image();
  coin.src = "art/pieces/rupee.svg";
  coin.className = "flying coin";
  document.body.append(coin);
  const wide = (r) => Math.min(r.width, 90) * (Math.random() - 0.5) * 0.5;
  const x0 = f.left + Math.min(f.width / 2, 60) + wide(f);
  const y0 = f.top + f.height / 2;
  const x1 = t.left + Math.min(t.width / 2, 60) + wide(t);
  const y1 = t.top + t.height / 2;
  const high = Math.min(y0, y1) - 40 - Math.random() * 40;
  const at = (x, y, s) =>
    `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${s})`;
  const move = coin.animate(
    [
      { transform: at(x0, y0, 0.6), opacity: 0 },
      {
        transform: at(x0 + (x1 - x0) * 0.15, y0 - 16, 1),
        opacity: 1,
        offset: 0.15,
      },
      { transform: at((x0 + x1) / 2, high, 1.25), offset: 0.5 },
      { transform: at(x1, y1, 0.8), opacity: 1, offset: 0.92 },
      { transform: at(x1, y1, 0.5), opacity: 0 },
    ],
    { duration: 700, delay, easing: "ease-in-out", fill: "backwards" },
  );
  move.onfinish = move.oncancel = () => coin.remove();
}

// ---------------------------------------------------------------- Big moments

let ribbon = 0; // when the ribbon on screen will be gone
/** A ribbon across the map that says something and leaves by itself. */
export function banner(text, coalition = null) {
  const wait = ribbon - Date.now();
  if (wait > 0) {
    ribbon += RIBBON;
    setTimeout(() => unroll(text, coalition), wait);
  } else {
    ribbon = Date.now() + RIBBON;
    unroll(text, coalition);
  }
}
const RIBBON = 1500;
function unroll(text, coalition) {
  const el = $("#banner");
  const map = $("#map").getBoundingClientRect();
  if (calm.matches || !map.width) return;
  el.style.left = `${map.left}px`;
  el.style.width = `${map.width}px`;
  el.style.fontSize = `${Math.min(34, map.width * 0.066)}px`;
  el.style.top = `${map.top + map.height / 2}px`;
  el.replaceChildren();
  el.dataset.coalition = coalition ?? "";
  if (coalition) {
    const img = new Image();
    img.src = `art/pieces/${EMBLEM[coalition]}.svg`;
    img.alt = title(coalition);
    el.append(img);
  }
  el.append(text);
  el.classList.remove("on");
  void el.offsetWidth; // so that the animation starts over
  el.classList.add("on");
}

const PETALS = [
  "#c9a227",
  "#f6e3a1",
  "#b3252f",
  "#1d6a9c",
  "#5fc89e",
  "#ec98d0",
];
/** Paper petals over the whole window, for the end of a game. */
export function petals() {
  if (calm.matches) return;
  const host = $("#petals");
  host.replaceChildren();
  // Above the open window that announces the winner.
  if (host.hidePopover && host.matches(":popover-open")) host.hidePopover();
  host.showPopover?.();
  for (let i = 0; i < 90; i++) {
    const el = document.createElement("i");
    const size = 7 + Math.random() * 10;
    el.style.cssText = `left:${Math.random() * 100}%;width:${size}px;height:${size * 1.5}px;background:${PETALS[i % PETALS.length]}`;
    host.append(el);
    const sway = (Math.random() - 0.5) * 260;
    const spin = 400 + Math.random() * 900;
    el.animate(
      [
        { transform: "translateY(-6vh)", opacity: 1 },
        {
          transform: `translate(${sway}px, 55vh) rotate(${spin / 2}deg) rotateY(${spin}deg)`,
          opacity: 1,
          offset: 0.55,
        },
        {
          transform: `translate(${sway * 0.4}px, 108vh) rotate(${spin}deg) rotateY(${spin * 2}deg)`,
          opacity: 0.7,
        },
      ],
      {
        duration: 3200 + Math.random() * 2600,
        delay: Math.random() * 1300,
        easing: "cubic-bezier(.3,.2,.6,.9)",
        fill: "both",
      },
    );
  }
  setTimeout(() => {
    host.replaceChildren();
    if (host.hidePopover && host.matches(":popover-open")) host.hidePopover();
  }, 7600);
}
