// The lesson: short chapters played on the real table, with the real engine.
//
// A chapter is a list of steps. Each step says something, and may also
//   scene()      set the table up in a new position
//   moves        [seat, choice id] pairs that happen as the step begins
//   point        what to light up: "#market", "card:55", "region:herat"
//   allow        the player has to make this move: a choice id, or a function
//                from a choice to whether it is allowed
//   goal(s)      the player may do anything until this holds; `over(s)` tells
//                when the attempt has failed, and `hint` helps
//
// Progress is { chapter, picks }: one pick for each thing done so far, null for
// a step that was only read. Replaying the picks gives the position, so a
// browser and the server always agree about where a lesson is.
import { CARDS, CHECKS } from "./data.js";
import { createGame, decision, transition } from "./engine.js";
import { assertInvariants } from "./invariants.js";
import { RuleError, piecesAt, sum } from "./state.js";
import { viewFor } from "./view.js";

/** Everybody at the table learns from the red seat. */
export const NAMES = ["Red", "Blue", "Tan"];
const YOU = 0;

// ---------------------------------------------------------------- Positions

/**
 * An exact position at the start of Red's actions. `market` is two rows of six
 * cards, `coins` maps market cards to rupees, `pieces` maps places to
 * { owner: count }, and `deck` lists the next cards to be drawn.
 */
function position({
  seats,
  market,
  coins = {},
  pieces = {},
  deck = [],
  favored = "political",
  start = false,
}) {
  const s = createGame(NAMES, {}, 1);
  const rest = Object.keys(CARDS).map(Number);
  const take = (id) => {
    const i = rest.indexOf(id);
    if (i < 0) throw new Error(`Card ${id} is used twice in a lesson.`);
    return rest.splice(i, 1)[0];
  };
  s.favored = favored;
  s.players.forEach((pl, p) => {
    const {
      loyalty = null,
      rupees = 4,
      vp = 0,
      court = [],
      hand = [],
    } = seats[p];
    Object.assign(pl, {
      loyalty,
      rupees,
      vp,
      court: court.map(take),
      hand: hand.map(take),
    });
  });
  // A card somebody already holds makes way for a spare one.
  const spare = [9, 53, 90, 62, 36, 26];
  s.market = market.map((row) =>
    row.map((id) => {
      const card = take(
        rest.includes(id) ? id : spare.find((x) => rest.includes(x)),
      );
      return { card, rupees: coins[card] ?? 0 };
    }),
  );
  for (const [place, owners] of Object.entries(pieces))
    for (const [owner, n] of Object.entries(owners))
      for (const id of piecesAt(s, owner, "supply").slice(0, n))
        s.pieces[id] = place;
  const top = deck.map(take);
  const checks = CHECKS.filter((id) => rest.includes(id)).map(take);
  // Enough ordinary cards that the checks stay out of sight.
  s.deck = [...top, ...rest.filter((id) => id <= 100).slice(0, 30), ...checks];
  s.unused = rest.filter((id) => !s.deck.includes(id));
  s.bank =
    sum(s.players.map((pl) => pl.rupees)) +
    sum(s.market.flat().map((x) => x.rupees));
  if (!start) {
    s.phase = "turn";
    s.turn.p = YOU;
    s.pending = [{ type: "main", p: YOU }];
  } else {
    s.pending = [
      { type: "loyalty", p: YOU },
      { type: "startTurn", p: YOU },
    ];
  }
  assertInvariants(s);
  return s;
}

const STALLS = [
  [59, 48, 12, 33, 71, 44],
  [35, 60, 27, 96, 79, 15],
];
const BAZAAR = [
  [59, 48, 61, 33, 71, 44],
  [35, 60, 27, 96, 79, 15],
];
const opening = () =>
  position({
    start: true,
    seats: [{}, { loyalty: "british" }, { loyalty: "russian" }],
    market: BAZAAR,
  });
const buying = () =>
  position({
    seats: [
      { loyalty: "afghan" },
      { loyalty: "british" },
      { loyalty: "russian" },
    ],
    market: BAZAAR,
    coins: { 60: 2 },
    deck: [93, 47],
  });
const playing = () =>
  position({
    seats: [
      { loyalty: "afghan", hand: [55, 61] },
      { loyalty: "british" },
      { loyalty: "russian" },
    ],
    market: STALLS,
  });
const working = () =>
  position({
    favored: "economic",
    seats: [
      { loyalty: "afghan", rupees: 2, court: [58, 8] },
      { loyalty: "british", rupees: 5, court: [60] },
      { loyalty: "russian", rupees: 3, court: [75] },
    ],
    market: STALLS,
    coins: { 48: 1 },
    pieces: {
      herat: { p0: 1, afghan: 1 },
      persia: { p2: 1, russian: 1 },
      "herat-kabul": { afghan: 1 },
    },
  });
const fighting = () =>
  position({
    favored: "political",
    seats: [
      { loyalty: "afghan", rupees: 3, court: [59, 63, 57] },
      { loyalty: "british", rupees: 3, court: [44, 52] },
      { loyalty: "russian", rupees: 3, court: [75] },
    ],
    market: STALLS,
    pieces: {
      herat: { p0: 1, afghan: 3 },
      "herat-kandahar": { afghan: 1 },
      kandahar: { p1: 1, british: 1 },
      persia: { p2: 1, russian: 1 },
    },
  });
const spying = () =>
  position({
    favored: "intelligence",
    seats: [
      { loyalty: "afghan", rupees: 4, court: [18], hand: [21] },
      { loyalty: "british", rupees: 3, court: [32, 28] },
      { loyalty: "russian", rupees: 3, court: [75] },
    ],
    market: STALLS,
    pieces: { punjab: { british: 3 }, persia: { p2: 1, russian: 1 } },
  });
const dominated = () =>
  position({
    seats: [
      { loyalty: "british", rupees: 2, court: [80, 50] },
      { loyalty: "british", rupees: 3, court: [37] },
      { loyalty: "russian", rupees: 3, court: [75, 84] },
    ],
    market: [[101, ...STALLS[0].slice(1)], STALLS[1]],
    pieces: {
      "gift:2": { p0: 1 },
      kandahar: { british: 3 },
      punjab: { british: 2 },
      "persia-herat": { british: 2 },
      persia: { p2: 2, russian: 3 },
    },
  });
const contested = () =>
  position({
    seats: [
      { loyalty: "british", rupees: 2, vp: 5, court: [80, 21] },
      { loyalty: "british", rupees: 3, vp: 3, court: [37] },
      { loyalty: "russian", rupees: 3, court: [75, 84] },
    ],
    market: [[102, ...STALLS[0].slice(1)], STALLS[1]],
    pieces: {
      "gift:2": { p0: 1 },
      "card:37": { p0: 1 },
      kandahar: { british: 2 },
      persia: { p2: 3, russian: 3 },
      punjab: { p1: 1 },
    },
  });
const puzzle = () =>
  position({
    favored: "political",
    seats: [
      { loyalty: "afghan", rupees: 2, court: [6, 9], hand: [74] },
      { loyalty: "afghan", rupees: 3, court: [11] },
      { loyalty: "russian", rupees: 4, court: [84, 45] },
    ],
    market: [[103, ...STALLS[0].slice(1)], STALLS[1]],
    pieces: {
      kabul: { p0: 1, afghan: 3 },
      "herat-kabul": { afghan: 2 },
      persia: { russian: 2 },
      kandahar: { p2: 3 },
    },
  });

// ---------------------------------------------------------------- Chapters

const starts = (text) => (c) => c.id.startsWith(text);

export const CHAPTERS = [
  {
    title: "How you win",
    steps: [
      {
        scene: opening,
        say: "Afghanistan in the 1820s. The old empire has collapsed, and three coalitions fight over what is left: **Afghan**, **British** and **Russian**. You lead none of them. You are a local power who backs one, for as long as it suits you.",
      },
      {
        point: ["#dominance"],
        say: "The most points wins, and points come from one thing only: a **Dominance Check**. Four of them are shuffled into the deck. The box at the top always shows how one would turn out.",
      },
      {
        point: ["#dominance"],
        say: "A check asks: does one coalition have **at least 4 more pieces on the map** than each of the others? If so, only the players loyal to it score. If not, everybody scores with their own pieces. So you are always asking which of the two is coming.",
      },
      {
        allow: starts("loyalty:"),
        say: "Now choose a side. Any will do: this is not a life sentence, and changing sides at the right moment wins games.",
      },
      {
        point: ["#dial"],
        say: "You are red, and your mat shows your side. Others can back the same coalition. Then you pull together to make it dominant, and against each other over who gets the most out of it.",
      },
    ],
  },
  {
    title: "Buying cards",
    steps: [
      {
        scene: buying,
        point: ["#market"],
        say: "A turn is **two actions**. The two basic ones are buying a card and playing a card. This is the market: the number beside each line is the price, from 0 to 5.",
      },
      {
        point: ["card:61"],
        allow: "buy:61",
        say: "Pick **Karakul Sheep**, then buy it for 2.",
      },
      {
        point: ["card:59", "card:48"],
        say: "Look where your money went: one rupee on each cheaper card in that column. Whoever buys those cards gets the coins. Money is scarce here, and it mostly moves around.",
      },
      {
        point: ["card:60"],
        allow: "buy:60",
        say: "That works for you too. **Nomadic Warlord** costs 1 and has 2 rupees lying on it. Buy it and you come out ahead.",
      },
      {
        allow: "end",
        say: "Both actions are used. The cards you bought wait in your hand, and nobody else sees them. End your turn.",
      },
      {
        point: ["#market"],
        say: "The cards slid up to fill the gaps, so they got cheaper, and new ones came in at the bottom. Waiting makes a card cheaper, if nobody else takes it.",
      },
      {
        moves: [[1, "buy:59"]],
        say: "Blue's turn, and Blue just took **Tajik Warband** for nothing, with your rupee on it. Keep an eye on where you leave coins.",
      },
    ],
  },
  {
    title: "Playing cards",
    steps: [
      {
        scene: playing,
        point: ["#hand"],
        allow: "play:55:left",
        say: "Playing a card puts it in your **court**, the row in front of you. Pick **Hazara Chiefs** in your hand and play it.",
      },
      {
        point: ["region:herat"],
        say: "The icons down the left of the card happened once, just now, in the card's region, Herat. You got a **tribe**, the red cylinder, and an **army**, the green block.",
      },
      {
        point: ["region:herat"],
        say: "This is the part most people trip over. The cylinder is **yours**. The block is **not**: it belongs to the Afghan coalition, and helps every player who is loyal to it. Change sides and you leave it behind.",
      },
      {
        point: ["region:herat"],
        say: "The red ring means you **rule** Herat. You need a tribe there, and your tribes plus your coalition's armies must outnumber every rival. Rulers may build there, tax players with cards from there, and collect a bribe when others play one.",
      },
      {
        allow: "play:61:right",
        point: ["#hand"],
        say: "Your second action: play **Karakul Sheep**. Its icons are two **roads**. You choose the end of the court too, which matters later, for spies.",
      },
      {
        allow: starts("place:"),
        say: "Roads go on the borders of the card's region. Choose one.",
      },
      {
        allow: starts("place:"),
        say: "And the second road. It can go on another border or the same one. Roads let your coalition's armies move, and each one counts as a piece on the map for dominance.",
      },
      {
        point: ["#dial"],
        say: "Cards have one to three **stars**, and each suit's stars do something. **Purple** political: a bigger court, which otherwise holds 3. **Blue** intelligence: a bigger hand, which otherwise holds 2. **Orange** economic: rupees that nobody can tax. **Red** military: wins ties at the end of the game.",
      },
      {
        allow: "end",
        say: "The limits are only checked when your turn ends. If you are over one, you discard. You are within both, so end your turn.",
      },
    ],
  },
  {
    title: "Putting cards to work",
    steps: [
      {
        scene: working,
        point: ["#court"],
        say: "A few turns later. The icons along the bottom of a court card are **actions** it can take, once each turn. Using one costs one of your two actions, unless the card is in the **favored suit**.",
      },
      {
        point: ["#map", "card:8"],
        say: "The tower at the left edge of the map marks the favored suit. Now it is orange, economic. So your Kabul Bazaar is marked **Free**: you can use it on top of your two actions. This is how good turns get long.",
      },
      {
        point: ["card:8"],
        allow: "act:8:tax",
        say: "You have only 2 rupees. Pick **Kabul Bazaar** and use **Tax**. It has two stars, so it takes up to 2 rupees.",
      },
      {
        point: ["card:48"],
        allow: "tax:card:48",
        say: "You can tax any card in the market. Take the rupee on **Fruit Markets**.",
      },
      {
        point: ["player:1"],
        allow: "tax:player:1",
        say: "You can also tax players with a court card from a region you rule. Blue has a card from Herat, and you rule Herat. Take one from **Blue**.",
      },
      {
        point: ["card:58"],
        allow: "act:58:build",
        say: "Now **Ishaqzai Chiefs**. Purple is not favored, so this uses an action. Choose **Build**: each piece costs 2 rupees, up to three pieces.",
      },
      {
        point: ["region:herat"],
        allow: "place:herat",
        say: "You build in regions you rule: an army inside, or a road on the border. Put an **army in Herat**.",
      },
      {
        allow: starts("place:"),
        say: "You have money for one more. Put it wherever you like.",
      },
      {
        point: ["#dominance"],
        say: "The Afghans now have four pieces on the map, the Russians one and the British none. That is a lead of three. One more, and the Afghans are dominant.",
      },
      {
        actions: true,
        say: "You have now used two of the six actions. The rest work the same way. Move, battle and betray come next.",
      },
    ],
  },
  {
    title: "Moving and fighting",
    steps: [
      {
        scene: fighting,
        point: ["region:kandahar"],
        say: "Blue is loyal to the British and rules Kandahar, with one tribe and one army. You have three Afghan armies next door, and an Afghan road between.",
      },
      {
        point: ["card:63"],
        allow: "act:63:move",
        say: "Pick **Farah Road** and use **Move**. Three stars, so up to three steps.",
      },
      {
        allow: "move:army:herat>kandahar",
        say: "Armies need a road of their own coalition on the border. Pick an army in **Herat**, then **Kandahar**.",
      },
      {
        allow: "move:army:herat>kandahar",
        say: "And a second one. One army stays home with your tribe.",
      },
      { allow: "done", say: "That is enough. Press **Done**." },
      {
        point: ["card:59"],
        allow: "act:59:battle",
        say: "Now **Tajik Warband**, and **Battle**. Its two stars mean you can remove up to two pieces.",
      },
      {
        point: ["region:kandahar"],
        allow: "battle:kandahar",
        say: "Choose **Kandahar**. There are no dice. You remove one enemy piece for each star, but no more than you have armies there. Two stars, two armies: two pieces.",
      },
      {
        allow: "remove:p1@kandahar",
        say: "Take out Blue's **tribe**, the blue cylinder. You can only hit tribes of players who back another coalition: an Afghan player's tribe would be safe from you.",
      },
      {
        allow: "remove:british@kandahar",
        say: "And the British **army**. A battle can also hit enemy roads on the region's borders. Your own coalition's pieces are always safe from you.",
      },
      {
        point: ["player:1"],
        say: "Look at Blue's court: **Baluchi Chiefs** is gone. Losing your last tribe in a region also loses you every purple card from there. It is called being **overthrown**. It works the other way round too: lose the last purple card of a region, and your tribes there go.",
      },
      {
        point: ["region:kandahar"],
        say: "Kandahar has no ruler now. You have two armies there but no tribe, and armies alone never rule.",
      },
    ],
  },
  {
    title: "Spies and betrayal",
    steps: [
      {
        scene: spying,
        point: ["card:28", "card:32"],
        say: "Your cylinders can also be **spies**. A spy sits on a court card, anybody's, instead of on the map. Blue has two cards from Punjab.",
      },
      {
        point: ["#hand"],
        allow: "play:21:right",
        say: "Play **Alexander Burnes**. He is from Punjab and brings two spies.",
      },
      {
        point: ["card:28"],
        allow: "place:card:28",
        say: "Spies go on any court card from that region. Put the first on Blue's **Anarkali Bazaar**.",
      },
      {
        point: ["card:32"],
        allow: "place:card:32",
        say: "And the second on Blue's **Army of the Indus**.",
      },
      {
        point: ["card:32", "card:28"],
        say: "You have more spies on those cards than anybody, so they are **held hostage**. Blue has to pay you one rupee for each spy to use one. Offers and favors are allowed: the owner can ask you to take less.",
      },
      {
        point: ["card:18"],
        allow: "act:18:betray",
        say: "You can go further. **Harry Flashman** is blue, the favored suit, so he acts for free. Use **Betray**. It costs 2 rupees.",
      },
      {
        point: ["card:28"],
        allow: "betray:28",
        say: "Betraying throws out a card that has your spy on it. Choose **Anarkali Bazaar**.",
      },
      {
        allow: "accept",
        say: "Some cards are worth something to a coalition. This one is an Afghan **prize**, and you back the Afghans. Take it.",
      },
      {
        point: ["#dial"],
        say: "Your **influence** went from 1 to 2. Influence decides who scores most when your coalition is dominant. You start with 1, and get 1 more for each prize, each gift you buy, and each **patriot**: a court card with a coalition's color on its edge.",
      },
      {
        point: ["#dial"],
        say: "Playing a patriot, or taking a prize, of **another** coalition makes you change sides. You then lose your gifts, your prizes and your old patriots. That is the price of changing sides, and often worth paying.",
      },
    ],
  },
  {
    title: "The Dominance Check",
    steps: [
      {
        scene: dominated,
        point: ["#dominance"],
        say: "The moment everything is for. The British have seven pieces, the Russians three: a lead of four, so the British are **dominant**. You and Blue are loyal to them. Tan is not.",
      },
      {
        point: ["card:101"],
        allow: "buy:101",
        say: "A check can be bought like any card, and then it happens at once. It is free here, and good for you. **Take it.**",
      },
      {
        point: ["#map"],
        say: "Most influence got **5 points**, second got 3, and a third loyal player would get 1. Tan got nothing. Then every army and road left the map. Tribes, spies and courts stayed.",
      },
      {
        scene: contested,
        point: ["#dominance"],
        say: "Later in the game: British two, Russians three. Nobody leads by four, so a check would **fail**. Then loyalty is worth nothing, and everybody counts their own **cylinders in play**: tribes, spies and gifts.",
      },
      {
        point: ["card:102"],
        allow: "buy:102",
        say: "Tan has three tribes. You have a spy and a gift, so two. Blue has one. Normally you would not do Tan this favor, but take the check to see what happens.",
      },
      {
        say: "Now most cylinders got **3 points**, second got 1, and nobody else got any. With a tie, the points for those places are added up and shared, rounding down.",
      },
      {
        point: ["#market"],
        say: "Nobody has to buy a check. When one reaches the 0 line, it happens at the end of that turn. Two in the market at once also set it off. So once you see one, count how many turns are left.",
      },
      {
        say: "The game ends after the fourth check, which gives **double points**. It ends sooner if somebody is **4 points ahead** right after a check. So a player who is behind should worry about every single one.",
      },
    ],
  },
  {
    title: "Your turn: win the check",
    steps: [
      {
        scene: puzzle,
        point: ["#dominance", "card:103"],
        say: "Now one without help. You and Blue both back the Afghans, who lead the Russians by three. A check waits at the 0 line. If the turn ends like this, Tan's three tribes win it.",
      },
      {
        goal: (s) => s.players[YOU].vp === 5,
        over: (s) => s.players.some((pl) => pl.vp) || s.turn.p !== YOU,
        hint: "Purple is favored, so one of your cards can **build for free** and give the Afghans their fourth piece of lead. Then you need more influence than Blue: play your **Afghan patriot**. Build first, because that patriot also changes the favored suit. Then take the check.",
        failed: failedPuzzle,
        say: "**Score 5 points this turn.** You need two things: a dominant coalition, and more influence than Blue. Try anything. You can start over as often as you like.",
      },
      {
        say: "That is a whole game of Pax Pamir in one turn: money into pieces, pieces into dominance, influence for the biggest share, and a check at the moment that suits you.",
      },
    ],
  },
  {
    title: "Before your first game",
    steps: [
      {
        point: ["#dominance"],
        say: "At the start of every turn, ask two questions. **If a check came now, who would score?** And: **how soon can one come?** Then make the answer better for you, or worse for whoever is winning.",
      },
      {
        say: "**Do not run out of money.** Buying cards with coins on them and taxing are the main ways to get more. And use your free cards first, before your two actions.",
      },
      {
        say: "**Do not fall in love with a coalition.** If another player is far ahead inside yours, helping it helps them more. Join another side, or make sure nobody is dominant.",
      },
      {
        say: "**Talk.** Two players can stop a third from getting what they want, and nothing said at the table is binding. That is the end of the lesson. In your first game a coach explains each new thing when it happens.",
      },
    ],
  },
];
// The last chapter needs a table to look at.
CHAPTERS.at(-1).steps[0].scene = working;

function failedPuzzle(s) {
  const check = s.log.findLast((l) => l.check)?.check;
  if (!check) return "The turn is over without a check.";
  if (!check.coalition)
    return "The check failed: no coalition led by four, so everybody counted cylinders, and Tan had the most.";
  return "The Afghans were dominant, but Blue had as much influence as you, so you shared the points.";
}

// ---------------------------------------------------------------- Playing it

const allows = (step, c) =>
  step.goal
    ? true
    : typeof step.allow === "string"
      ? c.id === step.allow
      : step.allow(c);

export const newLesson = (chapter = 0) => ({ chapter, picks: [] });

/** Where a lesson stands: { game, step, at, steps, failed, from }. */
export function standing({ chapter, picks }) {
  const { steps } = CHAPTERS[chapter] ?? {};
  if (!steps || !Array.isArray(picks))
    throw new RuleError("There is no such chapter.");
  let game = null;
  let at = -1;
  let from = 0; // the first pick of the current step
  const enter = (i) => {
    at++;
    from = i;
    const step = steps[at];
    if (step?.scene) game = step.scene();
    for (const [p, id] of step?.moves ?? []) game = transition(game, p, id);
  };
  enter(0);
  picks.forEach((pick, i) => {
    const step = steps[at];
    if (!step) throw new RuleError("This chapter is finished.");
    if (!step.allow && !step.goal) {
      if (pick !== null) throw new RuleError("There is nothing to play here.");
      return enter(i + 1);
    }
    const choice = decision(game, YOU).choices.find((c) => c.id === pick);
    if (!choice || !allows(step, choice) || step.over?.(game))
      throw new RuleError("That is not what this step is about.");
    game = transition(game, YOU, pick);
    if (!step.goal || step.goal(game)) enter(i + 1);
  });
  const step = steps[at] ?? null;
  return {
    game,
    step,
    at,
    steps: steps.length,
    from,
    failed: step?.over?.(game) ? step.failed(game) : null,
  };
}

/** The lesson after one more pick. Throws a RuleError if it does not fit. */
export function advance(lesson, pick = null) {
  const next = { ...lesson, picks: [...lesson.picks, pick] };
  const { step } = standing(next);
  if (step) return next;
  return CHAPTERS[lesson.chapter + 1]
    ? newLesson(lesson.chapter + 1)
    : { ...next, done: true };
}
/** Names one step of a lesson, to tell whether two people look at the same. */
export const lessonStep = ({ chapter, picks }) => `${chapter}.${picks.length}`;
/** One step back, across chapters too. */
export function back(lesson) {
  if (lesson.picks.length)
    return { chapter: lesson.chapter, picks: lesson.picks.slice(0, -1) };
  if (!lesson.chapter) return lesson;
  return newLesson(lesson.chapter - 1);
}
/** Tries the current step again from its start. */
export const retry = (lesson) => ({
  chapter: lesson.chapter,
  picks: lesson.picks.slice(0, standing(lesson).from),
});

/** What to show: the table as Red sees it, offering only what the step allows. */
export function lessonView(lesson) {
  const { game, step, failed, at, steps } = standing(lesson);
  const view = viewFor(game, YOU);
  const act = !!step && !failed && !!(step.allow || step.goal);
  view.decision = {
    ...view.decision,
    actor: YOU,
    choices: act ? view.decision.choices.filter((c) => allows(step, c)) : [],
  };
  return { view, step, act, failed, at, steps };
}
