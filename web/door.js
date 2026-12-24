// The way to a table for somebody with its invitation link: a free seat before
// the game, or the seat they had, before or during it. A browser that lost its
// seat, or another one, asks, and somebody at the table lets it in.
import { api, keepSeat, newKey } from "./net.js";
import { COLORS, esc } from "./panels.js";

const btn = (what, label, cls = "") =>
  `<button type="button" class="btn ${cls}" data-do="${what}">${label}</button>`;
const chip = (p) => `<i class="chip" style="--c:var(--${COLORS[p]})"></i>`;
const page = (html) => `<h1>Pax Pamir</h1>${html}`;

const seatHTML = (x, p) =>
  `<div class="seat">${chip(p)}<b>${esc(x.name)}</b><span class="note">${x.here ? "Here" : "Away"}</span>${btn(`claim:${p}`, "That is me", x.here ? "" : "go")}</div>`;
/** The seats of people who are not connected, before the game. */
function awayHTML({ seats }) {
  const away = seats
    .map((x, p) => (x.bot || x.here ? "" : seatHTML(x, p)))
    .join("");
  return away && `<h2>Did you have a seat already?</h2>${away}`;
}

const joinHTML = (door, name) =>
  page(`<form id="join"><p>You are invited to a table. What should the others call you?</p>
  <div class="seat"><input id="myname" aria-label="Your name" maxlength="14" required autocomplete="nickname" value="${esc(name)}"></div>
  <p id="oops" role="alert"></p><div class="acts"><button class="btn go">Take a seat</button>${btn("home", "Back")}</div></form>${awayHTML(door)}`);

const fullHTML = (door) =>
  page(
    `<p>This table is full. The host can make room by removing a seat.</p>${awayHTML(door)}<div class="acts">${btn("knock", "Look again", "go")}${btn("home", "Back")}</div>`,
  );
const startedHTML = ({ seats }) =>
  page(
    `<p>This game has already started. Were you playing? Choose your seat, and somebody at the table lets you back in.</p>${seats.map((x, p) => (x.bot ? "" : seatHTML(x, p))).join("")}<div class="acts">${btn("home", "Back")}</div>`,
  );
const seatsHTML = (door) =>
  ["lobby", "lesson"].includes(door.status)
    ? fullHTML(door)
    : startedHTML(door);

/** `show` puts HTML on the cover, `enter` sits down with a key. */
export function openDoor({ id, invite, name, show, enter }) {
  let here = true;
  let door = null;
  const key = newKey(); // the same for every try, so that it is one seat

  async function look() {
    show(page("<p>Finding the table.</p>"));
    try {
      door = await api(`rooms/${id}/door`, { body: { invite } });
      if (here) show(door.open ? joinHTML(door, name) : seatsHTML(door));
    } catch (error) {
      if (here)
        show(
          page(
            `<p>${esc(error.status ? error.message : "The table cannot be reached. Its address may have changed, so ask your host for a new link, or try again.")}</p><div class="acts">${btn("knock", "Try again", "go")}${btn("home", "Back")}</div>`,
          ),
        );
    }
  }
  async function claim(seat) {
    const mine = newKey();
    const { name: called } = door.seats[seat];
    const who = esc(called);
    const asking = (door.asking = {});
    const waiting = (text) =>
      show(
        page(`<p>${text}</p><div class="acts">${btn("knock", "Cancel")}</div>`),
      );
    waiting(
      `Asking the table to let you in as <b>${who}</b>. Keep this page open.`,
    );
    while (here && door.asking === asking) {
      let answer = null;
      try {
        ({ answer } = await api(`rooms/${id}/ask`, {
          body: { invite, seat, name: called, key: mine },
        }));
      } catch (error) {
        if (!here || door.asking !== asking) return;
        if (error.status) return waiting(esc(error.message));
      }
      if (!here || door.asking !== asking) return;
      if (answer === "in") return enter(mine);
      if (answer === "no") return waiting("The table said no.");
      await new Promise((done) => setTimeout(done, 2500));
    }
  }
  look();
  return {
    look,
    claim,
    async join(called) {
      const body = { name: called, invite, key };
      try {
        await api(`rooms/${id}/join`, { body });
      } catch (error) {
        // The game started, or the table filled up, while they typed.
        const now = await api(`rooms/${id}/door`, { body: { invite } }).catch(
          () => null,
        );
        if (now && !now.open && here) return show(seatsHTML((door = now)));
        throw error;
      }
      if (here) enter(key);
    },
    leave() {
      here = false;
    },
  };
}

/** The people at the door, for whoever may let them in. */
export const asksHTML = (room) =>
  room.asks
    .map(({ id, seat }) => {
      const { name, here } = room.seats[seat];
      return `<div><p><b>Somebody asks to sit as ${esc(name)}.</b> ${here ? `${esc(name)} is connected right now, so ask them first. ` : ""}${room.view ? "They would see that hand, and the" : "The"} seat closes in its old browser.</p>${btn(`admit:${id}:yes`, "Let them in", "go")}${btn(`admit:${id}:no`, "Refuse")}</div>`;
    })
    .join("");
