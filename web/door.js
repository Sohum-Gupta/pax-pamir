// The way to a table for somebody with its invitation link: a free seat before
// the game, or their own seat again once it has started. A browser that lost its
// seat, or another one, asks, and somebody at the table lets it in.
import { api, keepSeat, newKey } from "./net.js";
import { COLORS, esc } from "./panels.js";

const btn = (what, label, cls = "") =>
  `<button type="button" class="btn ${cls}" data-do="${what}">${label}</button>`;
const chip = (p) => `<i class="chip" style="--c:var(--${COLORS[p]})"></i>`;
const page = (html) => `<h1>Pax Pamir</h1>${html}`;

const joinHTML = (name) =>
  page(`<form id="join"><p>You are invited to a table. What should the others call you?</p>
  <div class="seat"><input id="myname" aria-label="Your name" maxlength="14" required autocomplete="nickname" value="${esc(name)}"></div>
  <p id="oops" role="alert"></p><div class="acts"><button class="btn go">Take a seat</button>${btn("home", "Back")}</div></form>`);

const seatsHTML = ({ status, seats }) =>
  page(`<p>${status === "lobby" ? "This table is full." : "This game has already started."}${
    status === "lobby"
      ? " The host can make room by removing a seat."
      : " Were you playing? Choose your seat, and somebody at the table lets you back in."
  }</p>
  ${
    status === "lobby"
      ? ""
      : seats
          .map((x, p) =>
            x.bot
              ? ""
              : `<div class="seat">${chip(p)}<b>${esc(x.name)}</b><span class="note">${x.here ? "Here" : "Away"}</span>${btn(`claim:${p}`, "That is me", x.here ? "" : "go")}</div>`,
          )
          .join("")
  }<div class="acts">${status === "lobby" ? btn("knock", "Look again", "go") : ""}${btn("home", "Back")}</div>`);

/** `show` puts HTML on the cover, `enter` sits down with a key. */
export function openDoor({ id, invite, name, show, enter }) {
  let here = true;
  let door = null;
  const key = newKey(); // the same for every try, so that it is one seat

  async function look() {
    show(page("<p>Finding the table.</p>"));
    try {
      door = await api(`rooms/${id}/door`, { body: { invite } });
      if (here) show(door.open ? joinHTML(name) : seatsHTML(door));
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
    const who = esc(door.seats[seat].name);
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
          body: { invite, seat, key: mine },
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
      return `<div><p><b>Somebody asks to sit as ${esc(name)}.</b> ${here ? `${esc(name)} is connected right now, so ask them first. ` : ""}They would see that hand, and the seat closes in its old browser.</p>${btn(`admit:${id}:yes`, "Let them in", "go")}${btn(`admit:${id}:no`, "Refuse")}</div>`;
    })
    .join("");
