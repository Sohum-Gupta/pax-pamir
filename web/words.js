// Cards and rules in plain words, for players who do not know the icons yet.
import { CARDS, title } from "../game/data.js";
import { esc } from "./panels.js";

const times = (n) => ["", "a", "two", "three"][n];
const IMPACT = {
  spy: (n, r) =>
    n > 1
      ? `Place ${times(n)} spies on ${r} cards in any court.`
      : `Place a spy on a ${r} card in any court.`,
  tribe: (n, r) =>
    n > 1 ? `Place ${times(n)} tribes in ${r}.` : `Place a tribe in ${r}.`,
  army: (n, r) =>
    n > 1
      ? `Place ${times(n)} armies of your coalition in ${r}.`
      : `Place an army of your coalition in ${r}.`,
  road: (n, r) =>
    n > 1
      ? `Place ${times(n)} roads of your coalition on borders of ${r}.`
      : `Place a road of your coalition on a border of ${r}.`,
  leverage: () =>
    "Take 2 rupees now. You pay them back when this card leaves your court.",
};
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const ACTION = {
  tax: (n) =>
    `<b>Tax:</b> take up to ${plural(n, "rupee")} from market cards, or from players with a card in a region you rule.`,
  gift: () =>
    "<b>Gift:</b> pay 2, 4 or 6 rupees for a gift. Each gives 1 influence.",
  build: () =>
    "<b>Build:</b> place up to 3 armies or roads where you rule, for 2 rupees each.",
  move: (n) =>
    `<b>Move:</b> ${plural(n, "step")} with your spies or your coalition's armies. Armies need a road.`,
  betray: () =>
    "<b>Betray:</b> pay 2 rupees to discard a card that holds your spy. You may keep its prize.",
  battle: (n) =>
    `<b>Battle:</b> in one place, remove up to ${plural(n, "enemy piece")}, and no more than you have armies or spies there.`,
};
const STARS = {
  political: (n) => `Your court holds ${n} more.`,
  intelligence: (n) => `Your hand holds ${n} more.`,
  economic: (n) => `${plural(n, "more rupee")} of yours cannot be taxed.`,
  military: () => "Military stars break a tie at the end of the game.",
};

/** What a card does, as HTML. */
export function explain(id) {
  const c = CARDS[id];
  if (c.check)
    return "<h3>Dominance Check</h3><p>Buy it, or leave it to reach the edge of the market, and the game is scored at once.</p>";
  if (c.event)
    return `<h3>If somebody buys it</h3><p>${esc(c.ifPurchased.text)}</p><h3>If it leaves the market unbought</h3><p>${esc(/icon/.test(c.ifDiscarded.text) ? `The favored suit becomes ${c.ifDiscarded.key.slice(8)}.` : c.ifDiscarded.text)}</p>`;
  const r = title(c.region);
  const counts = new Map();
  for (const i of c.impactIcons) counts.set(i, (counts.get(i) ?? 0) + 1);
  const impact = [...counts].map(([i, n]) =>
    i.startsWith("favored-")
      ? `The favored suit becomes ${i.slice(8)}.`
      : IMPACT[i](n, r),
  );
  if (c.patriot)
    impact.unshift(
      `You become loyal to the ${title(c.patriot)} coalition. While it stays in your court it gives 1 influence.`,
    );
  const list = (xs) => `<ul>${xs.map((x) => `<li>${x}</li>`).join("")}</ul>`;
  return `${impact.length ? `<h3>When you play it</h3>${list(impact)}` : ""}<h3>While it is in your court</h3>${list(
    [
      STARS[c.suit](c.rank),
      ...(c.ability
        ? [`<b>${esc(c.ability.title)}:</b> ${esc(c.ability.text)}`]
        : []),
    ],
  )}${c.actions.length ? `<h3>Once a turn, one of</h3>${list(c.actions.map((a) => ACTION[a](c.rank)))}` : ""}${c.prize ? `<p>Whoever betrays it may take ${c.prize === "afghan" ? "an" : "a"} ${title(c.prize)} prize.</p>` : ""}`;
}

export const GUIDE = `<h2>How to play</h2><p>These are the rules in short. The lesson on the start screen teaches them move by move.</p><div class="guide">
<section><h3>The goal</h3><p>Have the most points when the game ends. Points come only from the four Dominance Checks hidden in the deck. The game stops early if a check leaves somebody 4 points ahead.</p></section>
<section><h3>Your turn</h3><p>Take up to two actions, then end your turn.</p><ul>
<li><b>Buy</b> a market card into your hand. The price is the number beside it, twice that while the military suit is favored. Your rupees land on the cheaper cards above it.</li>
<li><b>Play</b> a card from your hand to either end of your court. If a rival rules its region, you owe them a bribe of one rupee for each of their tribes there.</li>
<li><b>Use</b> a court card for one of the actions printed on it. Cards of the favored suit act for free. If a rival has the most spies on your card, you owe them a bribe to use it.</li></ul></section>
<section><h3>Ruling a region</h3><p>You rule where your tribes plus your coalition's armies outnumber everybody else's, and you have at least one tribe. You need to rule to build, and ruling lets you tax players and collect bribes.</p></section>
<section><h3>When a check comes</h3><ul>
<li><b>One coalition has at least 4 more blocks than each other one:</b> only players loyal to it score, by influence, for 5, 3 and 1 points. All blocks are then cleared. Influence is 1, plus 1 for each patriot, prize and gift.</li>
<li><b>Otherwise:</b> everybody counts their own cylinders in play: tribes, spies and gifts. The most scores 3 and the second scores 1.</li>
<li>The last check counts double.</li></ul></section>
<section><h3>Ending your turn</h3><p>Your court holds 3 cards plus your purple stars, and your hand holds 2 plus your blue stars. Discard what is over. An event on the 0 line then takes effect and leaves. The cards move up to fill the gaps, and new ones are drawn.</p></section>
<section><h3>Playing with Wakhan</h3><p>Wakhan is the automated opponent from the rulebook, for one or two players. A card says what she does each turn: tap the list on her panel to read it. She is loyal to all three coalitions, so she scores in every Dominance Check, and she can win.</p></section>
<section><h3>Easy to forget</h3><ul>
<li>You cannot buy a card you put rupees on this turn.</li>
<li>Losing your last tribe in a region discards your political cards from there, and the other way round.</li>
<li>Playing a patriot of another coalition changes your loyalty and costs you your gifts, prizes and old patriots.</li></ul></section>
</div><p class="small">The <a href="https://wehrlegig.com/pages/resources" target="_blank" rel="noopener">publisher's page</a> has the full rulebook. Rest the pointer on a card, or view it, to read what it does.</p>`;
