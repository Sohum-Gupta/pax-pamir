// The coach in a real game: explains each new thing the first time it happens,
// and says what matters on your turn. It knows only what the seat's own view
// shows, so it never gives away anything hidden.
import { CARDS, PUBLIC_WITHDRAWAL, title } from "../game/data.js";
import { plural } from "./panels.js";

const STORE = "pax-pamir-coach";
const read = () => {
  try {
    return JSON.parse(localStorage.getItem(STORE)) ?? {};
  } catch {
    return {};
  }
};
let memory = read(); // { on, seen: [ids of things already explained] }
const keep = () => {
  try {
    localStorage.setItem(STORE, JSON.stringify(memory));
  } catch {
    // It lasts as long as the page.
  }
};
export const coaching = () => memory.on === true;
/** Turning the coach on starts its explanations over. */
export function setCoaching(on) {
  memory = { on, seen: [] };
  hushed.clear();
  keep();
}

const hushed = new Set(); // advice put away for this turn
export function gotIt(id) {
  if (id.startsWith("now-")) hushed.add(id);
  else memory.seen = [...(memory.seen ?? []), id];
  keep();
}

// ---------------------------------------------------------------- New things

const blocksOf = (view) => {
  const n = { afghan: 0, british: 0, russian: 0 };
  for (const [id, place] of Object.entries(view.pieces))
    if (id.split("-")[0] in n && place !== "supply") n[id.split("-")[0]]++;
  return n;
};
const checkColumn = (view) =>
  Math.min(
    ...view.market.flatMap((row) =>
      row.map((x, col) => (CARDS[x.card]?.check ? col : 9)),
    ),
  );
/** An event that somebody could still buy before it falls off the market. */
const edgeEvent = (view) =>
  view.market
    .map((row) => row[0].card)
    .find(
      (id) => CARDS[id]?.event && !CARDS[id].check && id !== PUBLIC_WITHDRAWAL,
    );
const me = (view) => view.players[view.seat];
const nameOf = (view, p) => (p === view.seat ? "You" : view.players[p].name);

/** Each is explained once: `when` finds it, and `say` puts it in words. */
const NEWS = [
  {
    id: "loyalty",
    when: (v) => v.decision.type === "loyalty" && v.decision.choices.length,
    say: () =>
      "Pick any coalition. Sharing one with another player means you build it up together and then compete for influence inside it. You can change sides later.",
  },
  {
    id: "wakhan",
    when: (v) => v.wakhan?.card && mainTurn(v),
    say: () =>
      "**Wakhan** follows a card, not a plan. Her panel lists what she tries each turn, and a tap on it explains the rest. She is loyal to all three coalitions, so she scores whichever one dominates. Keep her influence and her cylinders below yours.",
  },
  {
    id: "first-turn",
    when: (v) => mainTurn(v) && !me(v).court.length && !me(v).hand?.length,
    say: () =>
      "A good first turn is to buy two cards. A **purple** card brings a tribe, which you need to rule and build. An **orange** card that can tax keeps you in money. Look for cheap ones, or ones with coins on them.",
  },
  {
    id: "first-hand",
    when: (v) => mainTurn(v) && me(v).hand?.length && !me(v).court.length,
    say: () =>
      "Cards in your hand do nothing yet. Playing one costs an action and no money, unless a rival rules its region: then you owe them a bribe.",
  },
  {
    id: "prize",
    when: (v) => v.decision.type === "prize" && v.decision.choices.length,
    say: (v) =>
      v.decision.choices[0].changesLoyalty
        ? "Taking this prize **changes your side**. You lose your gifts, your other prizes and patriots of your old coalition. Leave it unless you want to switch."
        : "A prize gives 1 influence for as long as you stay loyal. There is rarely a reason to leave it.",
  },
  {
    id: "bribe",
    when: (v) => v.decision.type === "bribe" && v.decision.choices.length,
    say: () =>
      "You owe a bribe here. You can pay it, offer less, or ask to have it waived. The other player decides, so talk. **Do something else** takes the whole thing back.",
  },
  {
    id: "bribe-offer",
    when: (v) => v.decision.type === "bribeOffer" && v.decision.choices.length,
    say: () =>
      "Somebody wants a discount from you. Say yes if you gain from what they are about to do, or if you want something back later. Promises are not binding.",
  },
  {
    id: "check",
    log: (l) => l.check,
    say: (v, { check }) =>
      check.coalition
        ? `The ${title(check.coalition)} coalition led by enough, so only its players scored, and all armies and roads left the map. The race for dominance starts from nothing, so roads and armies you add now count for a lot.`
        : "No coalition led by enough, so everybody counted their own cylinders in play. The armies and roads stay on the map after a check like this.",
  },
  {
    id: "check-out",
    when: (v) => checkColumn(v) < 9,
    say: (v) =>
      `A **Dominance Check** is in the market, ${checkColumn(v) ? `${plural(checkColumn(v), "step")} from the edge` : "at the edge, so it happens when this turn ends"}. Anybody who can pay for it can set it off, on their own turn. The box at the top shows who would score now.`,
  },
  {
    id: "overthrown",
    log: (l) => l.text.includes("overthrown"),
    say: (v, l) =>
      `${nameOf(v, l.p)} ${l.p === v.seat ? "were" : "was"} **overthrown** in ${title(l.region)}. Tribes and purple cards of a region stand or fall together: without the last tribe the cards go, and without the last card the tribes go.`,
  },
  {
    id: "switched",
    log: (l) => l.loyalty && l.text.includes("is now loyal"),
    say: (v, l) =>
      `${nameOf(v, l.p)} changed sides, to the **${title(l.loyalty)}** coalition. That costs all gifts, prizes and old patriots, and leaves the old coalition's armies to others. It pays when the new side is about to be dominant.`,
  },
  {
    id: "taxed",
    log: (l, v) => l.text.endsWith(`taxes ${me(v).name}.`),
    say: (v, l) =>
      `${nameOf(v, l.p)} took money from you, because you have a court card from a region they rule. Orange stars shelter that many of your rupees. So does not having cards there, or breaking their rule.`,
  },
  {
    id: "spied",
    when: (v) => me(v).court.some((x) => x.hostage),
    say: (v) => {
      const held = me(v).court.find((x) => x.hostage);
      return `${nameOf(v, held.hostage.to)} holds **${CARDS[held.card].name}** hostage with the most spies on it. You pay ${plural(held.hostage.amount, "rupee")} each time you use it. A spy there can also betray the card. Put your own spies on it, or fight theirs with a battle.`;
    },
  },
  {
    id: "betrayed",
    log: (l) => l.action === "betray",
    say: (v, l) =>
      `${nameOf(v, l.p)} used **betray**: 2 rupees to throw out a court card that holds their spy. If the card is worth a prize, they may keep it for influence.`,
  },
  {
    id: "battled",
    log: (l) => l.action === "battle",
    say: (v, l) =>
      `${nameOf(v, l.p)} went to **battle**. It removes as many enemy pieces as the card has stars, but no more than the attacker has armies or spies there. There is no defending, so tribes on their own are always at risk.`,
  },
  {
    id: "favored",
    log: (l) => l.suit,
    say: (v, l) =>
      `The favored suit changed to **${l.suit}**. Everybody's ${l.suit} cards now act for free.${l.suit === "military" ? " And while it is military, every card in the market costs **double**." : ""} Cards that change it can take free actions away from a rival.`,
  },
  {
    id: "leverage",
    when: (v) => me(v).court.some((x) => v.leveraged.includes(x.card)),
    say: () =>
      "**Leverage** gave you 2 rupees, as a loan. When that card leaves your court you pay 2 back, or discard a card for each rupee you are short.",
  },
  {
    id: "rule",
    when: (v) => Object.values(v.rulers).includes(v.seat),
    say: (v) =>
      `You rule **${title(Object.keys(v.rulers).find((r) => v.rulers[r] === v.seat))}**. Now a card with **build** can put armies and roads there. You can tax players with cards from there, and they pay you a bribe to play more of them.`,
  },
  {
    id: "gift",
    when: (v) => v.decision.type === "gift" && v.decision.choices.length,
    say: () =>
      "A gift is one of your cylinders on your own mat. It counts twice: as 1 influence, and as a cylinder in play when nobody is dominant. You lose it if you change sides.",
  },
  {
    id: "event",
    when: (v) => edgeEvent(v),
    say: (v, id) =>
      `**${CARDS[id].ifPurchased.title}** is at the edge of the market. An event does one thing when bought, and another when it falls off at the end of this turn. Read both halves before you let it go.`,
  },
];

// ---------------------------------------------------------------- Advice for this turn

const mainTurn = (v) => v.decision.type === "main" && v.decision.choices.length;
const list = (xs) =>
  xs.length < 2
    ? xs.join("")
    : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`;

const ADVICE = [
  // A patriot of another coalition, picked up to be played.
  (v, focus) => {
    const id = Number(focus?.slice(5));
    const to = CARDS[id]?.patriot;
    if (!me(v).hand?.includes(id) || !to || to === me(v).loyalty) return null;
    const lost = [
      [3 - me(v).openGifts.length, "gift"],
      [me(v).prizes.length, "prize"],
      [me(v).court.filter((x) => CARDS[x.card].patriot).length, "patriot"],
    ].filter(([n]) => n);
    return [
      `switch-${id}`,
      `**${CARDS[id].name}** is a ${title(to)} patriot. Playing it makes you loyal to the ${title(to)} coalition${lost.length ? `, and you lose ${list(lost.map(([n, what]) => plural(n, what)))}` : ". You have no gifts, prizes or patriots to lose"}.`,
    ];
  },
  (v) => {
    const col = checkColumn(v);
    if (col > 1) return null;
    const best = Math.max(...v.checkNow);
    const mine = v.checkNow[v.seat];
    const who = v.checkNow.flatMap((n, p) =>
      n === best && p !== v.seat ? [nameOf(v, p)] : [],
    );
    const soon = col
      ? "The check reaches the edge soon"
      : "The check happens at the end of **this turn**";
    if (best && mine === best)
      return [
        "check",
        `${soon}, and right now nobody would score more than you. Protect that, or take the check yourself.`,
      ];
    return [
      "check",
      `${soon}, and right now ${who.length ? `${list(who)} would score most` : "nobody would score"}. ${v.dominant ? `Can you break the ${title(v.dominant)} lead, or join that side?` : "Can you get more cylinders in play, or make your coalition dominant?"}`,
    ];
  },
  (v) => {
    const { hand, handLimit, court, courtLimit } = me(v);
    const over = [
      [hand?.length - handLimit, "hand"],
      [court.length - courtLimit, "court"],
    ].filter(([n]) => n > 0);
    return over.length
      ? [
          "limit",
          `Your ${list(over.map(([, what]) => what))} ${over.length > 1 ? "are" : "is"} over the limit. You discard down to it when your turn ends, so play or use what you would lose first.`,
        ]
      : null;
  },
  (v) => {
    const free = me(v).court.filter(
      ({ card, favored }) =>
        favored && v.decision.choices.some((c) => c.card === card && c.action),
    );
    return free.length
      ? [
          "free",
          `**${list(free.map((x) => CARDS[x.card].name))}** can act for free this turn, on top of your two actions.`,
        ]
      : null;
  },
  (v) => {
    if (me(v).rupees > 1 || !v.turn.actions) return null;
    const coins = v.decision.choices.filter(
      (c) =>
        c.id.startsWith("buy:") &&
        v.market.flat().find((x) => x.card === c.card).rupees > c.cost,
    );
    const tax = v.decision.choices.find((c) => c.action === "tax");
    if (!coins.length && !tax) return null;
    return [
      "poor",
      `You are short of money. ${coins.length ? `**${CARDS[coins[0].card].name}** has more rupees on it than it costs you.` : `**${CARDS[tax.card].name}** can tax.`}`,
    ];
  },
  (v) => {
    const { loyalty } = me(v);
    const n = blocksOf(v);
    const others = Object.keys(n).filter((c) => c !== loyalty);
    const lead = n[loyalty] - Math.max(...others.map((c) => n[c]));
    if (
      v.dominant ||
      lead < 2 ||
      v.lasting.some((e) => e.key === "conflict-fatigue")
    )
      return null;
    return [
      "lead",
      `Your ${title(loyalty)} coalition leads by ${lead}. ${lead === 3 ? "One more army or road makes" : "Two more armies or roads make"} it dominant, and then influence decides who gets the most.`,
    ];
  },
];

/**
 * What the coach has to say, as { id, text }, or null. New things come first,
 * and wait until they are put away. Advice belongs to one turn.
 */
export function coachSays(view, focus, since = 0) {
  if (!coaching() || view.phase === "over") return null;
  const seen = memory.seen ?? [];
  const recent = view.log.slice(since);
  const mine = mainTurn(view);
  if (mine && focus) {
    const [id, text] = ADVICE[0](view, focus) ?? [];
    if (id) return { id: `now-${id}`, text, fixed: true };
  }
  for (const x of NEWS) {
    if (seen.includes(x.id)) continue;
    const found = x.log ? recent.findLast((l) => x.log(l, view)) : x.when(view);
    if (found) return { id: x.id, text: x.say(view, found) };
  }
  if (!mine || focus) return null;
  const turn = view.log.findLastIndex((l) => l.start);
  for (const rule of ADVICE.slice(1)) {
    const [id, text] = rule(view) ?? [];
    if (id && !hushed.has(`now-${id}-${turn}`))
      return { id: `now-${id}-${turn}`, text };
  }
  return null;
}
