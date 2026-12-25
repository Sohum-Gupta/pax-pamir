// Everything around the map, as HTML strings built from one seat's view.
import { WAKHAN_ACTIONS, WAKHAN_CARDS } from "../data/wakhan.js";
import { CARDS, COALITIONS, COLUMNS, title } from "../game/data.js";
import { CROPS } from "./crops.js";

export const COLORS = ["red", "blue", "tan", "black", "gray"];
export const EMBLEM = { afghan: "eagle", british: "lion", russian: "bear" };
export const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
export const esc = (text) =>
  String(text).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
export const face = (id) => `art/cards/${id}.webp`;
const rupee = '<img src="art/pieces/rupee.svg" alt="rupees">';
const icon = (name, alt) => `<img src="art/icons/${name}.webp" alt="${alt}">`;
const impact = (i) =>
  icon(i.replace("favored-", "fav_"), i.replace("-", " suit: "));
export const actionIcon = (action, card) =>
  icon(`act_${action}_${CARDS[card].suit}`, action);
/** The painting on a card, cropped out of the card itself. */
const painting = (id) =>
  CARDS[id].event
    ? `<span class="scene wide"><img src="${face(id)}" alt=""></span>`
    : `<span class="scene" style="--y:${CROPS[id - 1]}%"><img src="${face(id)}" alt=""></span>`;

function spies(view, id) {
  const here = Object.entries(view.pieces)
    .filter(([, place]) => place === `card:${id}`)
    .map(([piece]) => piece)
    .sort();
  return here.length
    ? `<span class="spies">${here.map((id) => `<img data-spy="${id}" src="art/pieces/cylinder_${COLORS[id[1]]}.svg" alt="${esc(view.players[id[1]].name)}'s spy">`).join("")}</span>`
    : "";
}
const flag = (key, ui) =>
  `${ui.targets.has(key) && !ui.quiet ? " can" : ""}${ui.focus === key ? " sel" : ""}`;

/** What a rival did on their latest turn, from the log, in a few words. */
function lastTurn(view, p) {
  const log = view.log.map((l) => (l.p === p ? l : { ...l, text: "" }));
  const from = log.findLastIndex((l) => l.start && l.p === p);
  if (from < 0) return "";
  const { name } = view.players[p];
  const did = log
    .slice(from + 1)
    .filter((l) => l.turn === p && l.text.startsWith(`${name} `))
    .map((l) => l.text.slice(name.length + 1).replace(/\.$/, ""))
    .filter((text) =>
      /^(buys|plays|uses|is |battles|takes .* prize)/.test(text),
    )
    .map((text) =>
      text
        .replace(/ for (\d+ rupees?|free)/, "")
        .replace(/ and collects \d+/, ""),
    )
    // "buys X, plays X" says the same thing twice.
    .reduce((all, text) => {
      const card = text.startsWith("plays ") && text.slice(6);
      const at = card ? all.indexOf(`buys ${card}`) : -1;
      return at < 0 ? [...all, text] : all.with(at, `buys and plays ${card}`);
    }, []);
  if (!did.length) return view.turn.p === p ? "" : "Last turn: took no action";
  return `${view.turn.p === p ? "Now" : "Last turn"}: ${did.join(", ")}`;
}

/** A standing button of the prompt. Phones show its picture instead of the word. */
const TOOLS = {
  undo: ["Undo", "M9 6 4 11l5 5M4 11h10a5.5 5.5 0 0 1 0 11h-3"],
  redo: ["Redo", "m15 6 5 5-5 5M20 11H10a5.5 5.5 0 0 0 0 11h3"],
  log: ["Log", "M5 6h14M5 12h14M5 18h9"],
  chat: ["Chat", "M4 5h16v11H11l-5 4v-4H4z"],
  back: ["Back", "m14 5-7 7 7 7"],
  hurry: ["Skip ahead", "m5 6 6 6-6 6M13 6l6 6-6 6"],
  menu: ["Menu", "M4 7h16M4 12h16M4 17h16"],
};
export const tool = (what, n = 0, off = false, act = what) => {
  const [word, path] = TOOLS[what];
  return `<button class="btn tool" data-do="${act}" title="${word}" ${off ? "disabled" : ""}><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="${path}" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg><span>${word}</span>${n ? ` <small>${n}<i> new</i></small>` : ""}</button>`;
};

const tag = (x) =>
  !x || x.bot || (x.here && !x.auto)
    ? ""
    : `<i class="tag">${x.auto ? "computer" : "away"}</i>`;

/** Wakhan's instructions in a word or two, for the small space on her panel. */
const ORDERS = {
  radicalize: "Buy a card",
  "battle-most-spies": "Battle spies",
  "military-if-favored": "Buy military",
  "economic-if-political-favored": "Buy economic",
  "best-political": "Buy political",
  "best-intelligence": "Buy intelligence",
  "any-intelligence": "Buy intelligence",
  "most-rupees-if-poor": "Buy for money",
  "gain-control": "Buy for control",
  "most-blocks": "Buy blocks",
  "most-cylinders-if-no-dominance": "Buy spies, tribes",
  "patriot-if-dominance": "Buy a patriot",
  "mover-if-none": "Buy a mover",
  "political-if-court-full": "Buy political",
  "intelligence-if-fewer-spies": "Buy intelligence",
};
const isWakhan = (view, p) => view.wakhan?.seat === p;
const ordersHTML = ({ card, line }) =>
  card
    ? `<button class="orders" data-do="wakhan" title="See Wakhan's card">${WAKHAN_CARDS[card - 1].actions.map((a, i) => `<span class="${i === line ? "on" : ""}">${ORDERS[a] ?? WAKHAN_ACTIONS[a]}</span>`).join("")}</button>`
    : "";
/** Whose blocks she uses now, with the reason in the tooltip. */
const leaning = ({ loyalty }) =>
  loyalty
    ? `<img src="art/pieces/${EMBLEM[loyalty]}.svg" alt="Leans to ${title(loyalty)}" title="Uses ${title(loyalty)} armies and roads on this card, and is loyal to all three coalitions">`
    : "";

/** The card that steers Wakhan, and how to read it. */
export function wakhanHTML(view) {
  const { card, line, arrows, loyalty, influence } = view.wakhan;
  if (!card) return "<h2>Wakhan</h2><p>She draws her first card soon.</p>";
  const { actions, loyalties, regions } = WAKHAN_CARDS[card - 1];
  const taken = view.players.map((pl) => pl.loyalty);
  return `<h2>Wakhan's card</h2><p>She draws a new card every turn and has no choices of her own. From the top down, she takes the first two actions that are possible, and starts over at the end of the list.</p>
    <ol class="plan">${actions.map((a, i) => `<li class="${i === line ? "on" : ""}">${WAKHAN_ACTIONS[a]}${i === line ? " <b>(next)</b>" : ""}</li>`).join("")}</ol>
    <dl class="reads">
    <dt>Armies and roads</dt><dd>${loyalties.map((c) => `<span class="${c === loyalty ? "on" : taken.includes(c) ? "gone" : ""}"><img src="art/pieces/${EMBLEM[c]}.svg" alt="">${title(c)}</span>`).join("")}<small>The first coalition that no other player serves.</small></dd>
    <dt>Regions</dt><dd>${regions.map((r, i) => `<span>${i + 1}. ${title(r)}</span>`).join("")}<small>When she can choose between places, the first one counts.</small></dd>
    <dt>Arrows</dt><dd><span>${arrows.row ? "Lower" : "Upper"} row, ${arrows.column} ${arrows.column === 1 ? "card" : "cards"} from the edge</span><small>What she buys unless told otherwise, or else the next card to its left.</small></dd>
    <dt>Influence</dt><dd>${COALITIONS.map((c) => `<span><img src="art/pieces/${EMBLEM[c]}.svg" alt="">${title(c)} ${influence[c]}</span>`).join("")}<small>She scores with whichever coalition is dominant.</small></dd>
    </dl>
    ${WAKHAN_RULES}`;
}
const WAKHAN_RULES = `<details><summary>How Wakhan plays</summary><ul>
  <li><b>Radicalize</b> means to buy a card and play it at once, as one action. If she cannot pay the bribe, the card is discarded. She keeps no hand.</li>
  <li>She buys a Dominance Check whenever it would give her the most points.</li>
  <li>After her two actions she uses every favored card in her court that can act, from the left.</li>
  <li>She rules with her tribes and the largest army of any one coalition in the region.</li>
  <li>Her armies move without roads, towards the tribes of other players.</li>
  <li>She pays and takes bribes in full. There is no bargaining with her.</li></ul></details>`;

export function rivalsHTML(view, ui) {
  const n = view.players.length;
  const seats = Array.from(
    { length: n - 1 },
    (_, i) => (view.seat + 1 + i) % n,
  );
  return seats
    .map((p) => {
      const pl = view.players[p];
      const key = `player:${p}`;
      return `<section class="rival${flag(key, ui)}${view.turn.p === p ? " turn" : ""}" data-key="${key}" data-player="${p}" style="--c:var(--${COLORS[p]})">
        <button class="who" data-do="court:${p}" aria-label="See ${esc(pl.name)}'s court">
          <img class="own" src="art/pieces/cylinder_${COLORS[p]}.svg" alt="">${isWakhan(view, p) ? leaning(view.wakhan) : pl.loyalty ? `<img src="art/pieces/${EMBLEM[pl.loyalty]}.svg" alt="${title(pl.loyalty)}">` : ""}<b>${esc(pl.name)}</b>${tag(ui.seats?.[p])}</button>
        <span class="nums"><span title="Victory points"><b data-n="${p}:vp">${pl.vp}</b> VP</span><span title="Influence"><b data-n="${p}:influence">${pl.influence}</b> infl.</span><span title="Rupees" data-purse>${rupee}<b data-n="${p}:rupees">${pl.rupees}</b></span><span title="Cards in hand"><img class="back" src="art/back.webp" alt="cards in hand">${pl.handCount}</span></span>
        <span class="minis">${
          pl.court
            .map(({ card }) => {
              const c = CARDS[card];
              return `<button class="mini${flag(`card:${card}`, ui)}" data-key="card:${card}" data-zoom="${card}" style="--s:var(--${c.suit})" aria-label="${esc(c.name)}"><span class="bar"><img src="art/pieces/suit_${c.suit}.svg" alt="${c.suit}">${c.rank}</span>${painting(card)}${spies(view, card)}</button>`;
            })
            .join("") || '<i class="none">No court cards yet</i>'
        }</span>${isWakhan(view, p) ? ordersHTML(view.wakhan) : ""}<p class="did" title="${esc(lastTurn(view, p))}">${esc(lastTurn(view, p))}</p>
      </section>`;
    })
    .join("");
}

const EVENT_NAME = (e) =>
  [CARDS[e.card].ifDiscarded, CARDS[e.card].ifPurchased].find(
    (x) => x.key === e.key,
  ).title;
export function dominanceHTML(view) {
  const n = Object.fromEntries(
    COALITIONS.map((c) => [
      c,
      Object.entries(view.pieces).filter(
        ([id, place]) => id.startsWith(c) && place !== "supply",
      ).length,
    ]),
  );
  const order = [...COALITIONS].sort((a, b) => n[b] - n[a]);
  const lead = n[order[0]] - n[order[1]];
  const need = view.lasting.some((e) => e.key === "conflict-fatigue") ? 2 : 4;
  const near = view.market
    .flatMap((row) =>
      row.map((slot, col) => (CARDS[slot.card]?.check ? col : 9)),
    )
    .reduce((a, b) => Math.min(a, b), 9);
  const head = view.dominant
    ? `${title(view.dominant)} dominance`
    : lead
      ? `${title(order[0])} lead: ${lead} of ${need}`
      : "No coalition leads";
  const over = view.phase === "over";
  const paid = (view.checkNow ?? [])
    .map((n, p) => (n ? `${esc(view.players[p].name)} +${n}` : ""))
    .filter(Boolean)
    .join(", ");
  return `<div class="coals">${COALITIONS.map(
    (c) =>
      `<div class="coal" style="--k:var(--${c})" data-coalition="${c}" title="${title(c)}: ${n[c]} of 12 blocks in play"><img src="art/pieces/${EMBLEM[c]}.svg" alt="${title(c)}"><span class="track">${Array.from({ length: 12 }, (_, i) => `<i class="${i < n[c] ? "on" : ""}"></i>`).join("")}</span><b data-n="${c}">${n[c]}</b></div>`,
  ).join("")}</div>
  <p>${
    over
      ? "<b>Final position</b>The game is over."
      : `<b title="A coalition is dominant with ${need} more blocks in play than each other one">${head}</b><span class="now" title="What a Dominance Check would pay out in this position">If checked now: ${paid || "nobody scores"}.</span> ${
          near < 9
            ? `<strong>${near ? `Check in ${plural(near, "step")}.` : "A check is next!"}</strong>`
            : `${plural(view.checksLeft, "check")} left, ${plural(view.deckCount, "card")} to draw.`
        }${view.lasting.length ? ` In play: ${view.lasting.map((e) => `<button class="link" data-zoom="${e.card}" data-do="card:${e.card}">${esc(EVENT_NAME(e))}${e.p === null ? "" : ` (${esc(view.players[e.p].name)})`}</button>`).join(", ")}.` : ""}`
  }</p>`;
}

/** Rupees a purchase would put on each cheaper card, by column. */
const step = (view) => (view.favored === "military" ? 2 : 1);
export function marketHTML(view, ui, full = false) {
  const picked = ui.focus?.startsWith("card:") ? Number(ui.focus.slice(5)) : 0;
  const buying = ui.buttons.find((c) => c.id === `buy:${picked}`);
  let html = "";
  for (let col = 0; col < COLUMNS; col++) {
    html += `<span class="price" title="Price: ${col * step(view)}">${col * step(view)}</span>`;
    for (const row of view.market) {
      const slot = row[col];
      const at = row.findIndex((x) => x.card === picked);
      const ghost = buying?.cost && col < at ? buying.cost / at : 0;
      const coins =
        slot.rupees || ghost
          ? `<span class="coins${ghost ? " ghost" : ""}">${ghost ? `+${ghost}` : slot.rupees}${rupee}</span>`
          : "";
      if (!slot.card) {
        html += `<span class="empty">${coins}</span>`;
        continue;
      }
      const c = CARDS[slot.card];
      const key = `card:${slot.card}`;
      const attrs = `data-key="${key}" data-zoom="${slot.card}" aria-label="${esc(c.name)}"`;
      const state = `${flag(key, ui)}${ui.main && view.turn.actions && !ui.targets.has(key) ? " off" : ""}`;
      if (full) {
        html += `<button class="card${state}" ${attrs}><img class="face" src="${face(slot.card)}" alt="${esc(c.name)}">${coins}</button>`;
      } else if (c.event) {
        html += `<button class="stall event${c.check ? " check" : ""}${state}" ${attrs}>${painting(slot.card)}${coins}<span class="info"><b class="name${c.ifPurchased.title.length > 20 ? " long" : ""}" style="--long:${c.ifPurchased.title.length}">${esc(c.ifPurchased.title)}</b><span class="where">${c.check ? "Scores the game" : "Event"}</span></span></button>`;
      } else {
        html += `<button class="stall${state}" style="--s:var(--${c.suit})" ${attrs}>${painting(slot.card)}<img class="badge" src="art/pieces/suit_${c.suit}.svg" alt="${c.suit}">${coins}<span class="info"><b class="name${c.name.length + 1.5 * c.rank > 20 ? " long" : ""}" style="--long:${c.name.length}" title="${esc(c.name)}">${esc(c.name)}</b><span class="stars" title="Rank ${c.rank}"><span>${"★".repeat(c.rank)}</span><b>${c.rank}★</b></span><span class="where">${icon(`region_${c.region}`, "")}<i>${title(c.region)}</i></span><span class="icons">${c.impactIcons.map(impact).join("")}${c.actions.length ? '<i class="sep"></i>' : ""}${c.actions.map((a) => actionIcon(a, slot.card)).join("")}</span></span>${c.patriot ? `<img class="flag" style="--k:var(--${c.patriot})" src="art/pieces/${EMBLEM[c.patriot]}.svg" alt="${title(c.patriot)} patriot">` : ""}</button>`;
      }
    }
  }
  return html;
}

/** How many cards of how many allowed. Too many will have to be discarded. */
const full = (n, most) =>
  n > most
    ? `<span class="over" title="Over the limit: discard at the end of the turn">${n}/${most}</span>`
    : `${n}/${most}`;
const GIFT_SPOT = { 2: [5.5, 38], 4: [16.5, 60], 6: [31, 73] };
export function dialHTML(view) {
  const pl = view.players[view.seat];
  const color = COLORS[view.seat];
  const gifts = [2, 4, 6].filter((g) => !pl.openGifts.includes(g));
  const facts = [
    [pl.vp, "points"],
    [pl.influence, "influence"],
    [full(pl.court.length, pl.courtLimit), "court"],
    [full(pl.handCount, pl.handLimit), "hand"],
    [pl.taxShelter, "tax shelter"],
    [pl.prizes.length, "prizes"],
  ];
  // Phones have no room for the dial, so its main facts also come as a strip.
  const strip = [
    [`${rupee}<i data-n="me:rupees2">${pl.rupees}</i>`, "rupees"],
    ...facts.map(([v, k]) => [v, k === "tax shelter" ? "sheltered" : k]),
  ];
  return `<ul class="strip">${pl.loyalty ? `<li><img style="--k:var(--${pl.loyalty})" src="art/pieces/${EMBLEM[pl.loyalty]}.svg" alt="Loyal to"><span>${title(pl.loyalty)}</span></li>` : ""}${strip.map(([v, k]) => `<li${k === "rupees" ? ' data-purse="me"' : ""}><b>${v}</b><span>${k}</span></li>`).join("")}</ul><div class="disc${pl.loyalty ? "" : " unsworn"}">${pl.loyalty ? `<img class="ring" src="art/pieces/dial_${pl.loyalty}.webp" alt="Loyal to the ${title(pl.loyalty)} coalition">` : ""}<img src="art/pieces/dial_${color}.webp" alt="">
    <span class="cash" title="Your rupees" data-purse="me">${rupee}<b data-n="me:rupees">${pl.rupees}</b></span>${gifts.map((g) => `<img class="gift" src="art/pieces/cylinder_${color}.svg" alt="${g}-rupee gift" style="left:${GIFT_SPOT[g][0]}%;top:${GIFT_SPOT[g][1]}%">`).join("")}</div>
    <dl>${facts.map(([v, k]) => `<div><dd data-n="me:${k}">${v}</dd><dt>${k}</dt></div>`).join("")}</dl>`;
}

export function cardHTML(view, id, ui, extra = "") {
  return `<button class="card${flag(`card:${id}`, ui)}" data-key="card:${id}" data-zoom="${id}"><img class="face" src="${face(id)}" alt="${esc(CARDS[id].name)}">${spies(view, id)}${extra}</button>`;
}
export function courtHTML(view, ui) {
  const pl = view.players[view.seat];
  const end = (side) => {
    const on = ui.targets.has(`side:${side}`);
    return `<button class="end${on ? " can" : ""}" data-key="side:${side}" ${on ? "" : "disabled"}>${on ? "Play here" : `${title(side)} end`}</button>`;
  };
  const mine = view.turn.p === view.seat;
  // Outlines show how many more cards the court may keep.
  const room = Math.max(0, pl.courtLimit - pl.court.length);
  return `${end("left")}<div class="cards">${pl.court
    .map(({ card, favored, hostage }) =>
      cardHTML(
        view,
        card,
        ui,
        `${mine && view.turn.used.includes(card) ? '<span class="used">Used</span>' : favored && CARDS[card].actions.length ? '<span class="free" title="Favored: using this card is free">Free</span>' : ""}${hostage ? `<span class="hostage" title="Held hostage">Bribe ${hostage.amount}</span>` : ""}`,
      ),
    )
    .join(
      "",
    )}${`<span class="slot" aria-hidden="true">${pl.court.length ? "" : "<i>Your court</i>"}</span>`.repeat(room)}</div>${end("right")}`;
}
export const handHTML = (view, ui) => {
  const { hand } = view.players[view.seat];
  if (!hand) return '<p class="unseen">Hands are not part of the replay.</p>';
  return (
    hand.map((id) => cardHTML(view, id, ui)).join("") ||
    '<span class="slot" aria-hidden="true"><i>Your hand</i></span>'
  );
};

/** Who stands in a region, and how many more tribes would let this seat rule it. */
export function standing(view, region) {
  const here = Object.entries(view.pieces).filter(([, at]) => at === region);
  const count = (who) =>
    here.filter(([id]) => id.slice(0, id.lastIndexOf("-")) === who).length;
  const armies = Object.fromEntries(COALITIONS.map((c) => [c, count(c)]));
  // Wakhan rules with the largest army here, whichever coalition it serves.
  const [largest] = [...COALITIONS].sort((a, b) => armies[b] - armies[a]);
  const forces = view.players.map((pl, p) => {
    const side = isWakhan(view, p) ? largest : pl.loyalty;
    const tribes = count(`p${p}`);
    return { ...pl, p, side, tribes, sum: tribes + (armies[side] ?? 0) };
  });
  const most = Math.max(
    ...forces.filter((x) => x.p !== view.seat && x.tribes).map((x) => x.sum),
    ...Object.values(armies),
  );
  const need = Math.max(1, most + 1 - forces[view.seat].sum);
  return { armies, forces, need: view.rulers[region] === view.seat ? 0 : need };
}
export function regionHTML(view, region) {
  const { armies, forces, need } = standing(view, region);
  const ruler = view.rulers[region];
  const lines = forces
    .filter((x) => x.tribes)
    .sort((a, b) => b.sum - a.sum)
    .map(
      (x) =>
        `<li><img src="art/pieces/cylinder_${COLORS[x.p]}.svg" alt="">${x.p === view.seat ? "You" : esc(x.name)}: ${plural(x.tribes, "tribe")}${armies[x.side] ? ` and ${armies[x.side]} ${title(x.side)} ${armies[x.side] === 1 ? "army" : "armies"}` : ""}</li>`,
    )
    .concat(
      COALITIONS.filter(
        (c) => armies[c] && !forces.some((x) => x.tribes && x.side === c),
      ).map(
        (c) =>
          `<li><img src="art/pieces/army_${c}.svg" alt="">${armies[c]} ${title(c)} ${armies[c] === 1 ? "army" : "armies"}</li>`,
      ),
    );
  const how = need
    ? `${need} more ${need === 1 ? "tribe" : "tribes"} of yours would make you the ruler.`
    : "Here you can build, and rivals pay you to play cards from here.";
  return `<h3>${title(region)}</h3><p>${ruler === null ? "Nobody rules here." : `Ruled by <b>${esc(ruler === view.seat ? "you" : view.players[ruler].name)}</b>.`}</p>${lines.length ? `<ul>${lines.join("")}</ul>` : ""}<p>${how}</p>`;
}
