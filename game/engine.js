// The rules engine: pure functions over a plain JSON state.
//
//   createGame(names, options, seed)  a new game
//   decision(state, p)                what seat p may do now
//   transition(state, p, choiceId)    a new state with that choice applied
//
// Unfinished work is a stack of tasks, `s.pending`; the first one is next. A
// task either runs by itself or waits for its player `p`. Any card can
// interrupt by pushing tasks on top, and whatever was going on resumes once
// they are done. TASKS has one entry per kind of task:
//
//   run(s, t)               a task that needs no decision
//   ask(s, t)               the question: { title, choices, auto }. An empty
//                           list drops the task; `auto` takes a lone choice.
//   choose(s, t, choice)    applies one of those choices
//
// A task is taken off the stack before run or choose is called, so a task that
// continues pushes itself back.
import {
  BLOCKS_PER_COALITION,
  CARDS,
  CHECKS,
  COALITIONS,
  COLUMNS,
  COURT_CARDS,
  CYLINDERS_PER_PLAYER,
  EVENTS,
  PUBLIC_WITHDRAWAL,
  REGIONS,
  STARTING_RUPEES,
  SUITS,
  bordersOf,
  placeName,
  title,
} from "./data.js";
import { has, hooks } from "./abilities.js";
import { EVENT_RULES } from "./events.js";
import {
  answer,
  canPlay,
  drawCard,
  newDeck,
  nextStep,
  sideToPlay,
} from "./wakhan.js";
import {
  RuleError,
  active,
  actorOf,
  aiCard,
  battleSites,
  battleStrength,
  battleTargets,
  betrayable,
  buildPlaces,
  buyable,
  checkNow,
  checksLeft,
  countAt,
  courtLimit,
  courtOwner,
  cylinders,
  handLimit,
  hostageBribe,
  inPlay,
  isFavored,
  isWakhan,
  loyaltyOf,
  marketSlots,
  moveOptions,
  openGifts,
  ownerOf,
  piecesAt,
  placeable,
  playBribe,
  politicalIn,
  priceOf,
  putPiece,
  seatsFrom,
  slotOf,
  tallyOf,
  taxable,
  tribesIn,
  winners,
} from "./state.js";
import { assertInvariants } from "./invariants.js";

export { RuleError, actorOf };
/** Raise this whenever a saved game from an older engine cannot be resumed. */
export const SAVE_VERSION = 1;
export const DEFAULT_OPTIONS = {
  // Show every hand to every player.
  openHands: false,
  // "rulebook" or "online": how courts join for spies with 3+ players.
  spyTrack: "rulebook",
  // Let Claim of Ancient Lineage tax a player who has no court cards.
  claimTaxesEmptyCourts: false,
};

// ---------------------------------------------------------------- Setup

function random(s, n) {
  s.rng = (s.rng + 0x6d2b79f5) >>> 0;
  let t = s.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return Math.floor((((t ^ (t >>> 14)) >>> 0) / 2 ** 32) * n);
}
function shuffle(s, list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = random(s, i + 1);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

export function createGame(names, options = {}, seed = Date.now() >>> 0) {
  if (!Array.isArray(names) || names.length < 2 || names.length > 5)
    throw new RuleError("Pax Pamir needs 2 to 5 players.");
  // `wakhan` is the seat of the automated opponent, against one or two others.
  const { wakhan = null, ...house } = options;
  for (const key of Object.keys(house))
    if (!(key in DEFAULT_OPTIONS))
      throw new RuleError(`Unknown option: ${key}`);
  if (wakhan !== null) {
    if (!Number.isInteger(wakhan) || !(wakhan in names))
      throw new RuleError("Wakhan needs a seat at the table.");
    if (names.length > 3)
      throw new RuleError("Wakhan plays against one or two others.");
  }
  const s = {
    version: SAVE_VERSION,
    options: { ...DEFAULT_OPTIONS, ...house },
    rng: seed >>> 0,
    phase: "setup",
    favored: "political",
    players: names.map((name) => ({
      name,
      loyalty: null,
      rupees: STARTING_RUPEES,
      vp: 0,
      hand: [],
      court: [],
      prizes: [],
    })),
    pieces: {},
    market: [0, 1].map(() =>
      Array.from({ length: COLUMNS }, () => ({ card: null, rupees: 0 })),
    ),
    deck: [],
    discard: [],
    unused: [],
    lasting: [], // events in play: { key, card, p, target? }
    leveraged: [], // court cards whose 2 rupees were taken
    bank: names.length * STARTING_RUPEES, // rupees issued, less those returned
    removed: 0, // rupees out of the game
    turn: freshTurn(null),
    pending: [],
    result: null,
    log: [],
    commit: null, // why the last choice cannot be undone
  };
  if (!["rulebook", "online"].includes(s.options.spyTrack))
    throw new RuleError(`Unknown spy track: ${s.options.spyTrack}`);
  for (const c of COALITIONS)
    for (let i = 0; i < BLOCKS_PER_COALITION; i++)
      s.pieces[`${c}-${i}`] = "supply";
  names.forEach((_, p) => {
    for (let i = 0; i < CYLINDERS_PER_PLAYER; i++)
      s.pieces[`${cylinders(p)}-${i}`] = "supply";
  });
  const court = shuffle(s, [...COURT_CARDS]);
  const events = shuffle(s, [...EVENTS]);
  const checks = shuffle(s, [...CHECKS]);
  for (let pile = 1; pile <= 6; pile++) {
    const cards = court.splice(0, 5 + names.length);
    if (pile === 2) cards.push(...events.splice(0, 2));
    if (pile > 2) cards.push(events.pop(), checks.pop());
    s.deck.push(...shuffle(s, cards));
  }
  s.unused = [...court, ...events].sort((a, b) => a - b);
  for (let col = 0; col < COLUMNS; col++)
    for (const row of s.market) row[col].card = s.deck.shift();
  // Wakhan sits to the right of whoever chooses last, and goes first.
  if (wakhan !== null)
    s.wakhan = { seat: wakhan, deck: newDeck((x) => shuffle(s, x)), seen: [] };
  const order = seatsFrom(
    s,
    wakhan === null ? random(s, names.length) : (wakhan + 2) % names.length,
  );
  s.pending = [
    ...order.filter((p) => p !== wakhan).map((p) => ({ type: "loyalty", p })),
    { type: "startTurn", p: wakhan ?? order.at(-1) },
  ];
  assertInvariants(s);
  return s;
}

const freshTurn = (p) => ({
  p,
  actions: 2,
  used: [], // court cards that acted
  paid: [], // market cards that received a rupee, so cannot be bought
  placed: [], // pieces placed, so cannot be reused for an empty supply
  refused: {}, // highest bribe offer turned down, by what it was for
});

// ---------------------------------------------------------------- Interface

/** What seat `p` may do now: `{ actor, type, title, choices }`. */
export function decision(s, p) {
  const actor = actorOf(s);
  if (actor === null)
    return { actor, type: "over", title: "The game is over.", choices: [] };
  const t = s.pending[0];
  if (actor !== p)
    return {
      actor,
      type: t.type,
      title: `Waiting for ${s.players[actor].name}.`,
      choices: [],
    };
  const { title: text, choices, ...rest } = s.asked ?? TASKS[t.type].ask(s, t);
  delete rest.auto;
  return { actor, type: t.type, title: text, choices, ...rest };
}

/** Applies one offered choice and returns the new state; `state` is untouched. */
export function transition(state, p, choiceId) {
  // An id may come from anybody's browser. Only `preview` takes a whole choice.
  if (typeof choiceId !== "string")
    throw new RuleError("That choice is not available.");
  const s = preview(state, p, choiceId);
  delete s.tally;
  delete s.asked;
  assertInvariants(s);
  return s;
}
/**
 * The same without the safety checks, for a computer player thinking ahead. It
 * also takes the choice itself, and leaves behind a `tally` of the pieces and
 * the question it `asked`: treat its result as frozen.
 */
export function preview(state, p, choiceId) {
  if (state.version !== SAVE_VERSION)
    throw new RuleError("This game was saved by a different version.");
  if (state.phase === "over") throw new RuleError("The game is over.");
  if (actorOf(state) !== p) throw new RuleError("It is not your decision.");
  const s = copy(state);
  const choice = choiceId.id
    ? choiceId
    : decision(s, p).choices.find((c) => c.id === choiceId);
  if (!choice) throw new RuleError("That choice is not available.");
  s.commit = null;
  const t = s.pending.shift();
  TASKS[t.type].choose(s, t, choice);
  pump(s);
  return s;
}

/**
 * A copy whose changes leave the original alone. Written out because planning
 * makes thousands of them; tasks, log entries and lasting events never change
 * once made, so the copies share them.
 */
function copy(s) {
  const turn = { ...s.turn, refused: { ...s.turn.refused } };
  for (const key of ["used", "paid", "placed"]) turn[key] = [...turn[key]];
  return {
    ...s,
    players: s.players.map((pl) => ({
      ...pl,
      hand: [...pl.hand],
      court: [...pl.court],
      prizes: [...pl.prizes],
    })),
    pieces: { ...s.pieces },
    market: s.market.map((row) => row.map((slot) => ({ ...slot }))),
    deck: [...s.deck],
    discard: [...s.discard],
    unused: [...s.unused],
    lasting: [...s.lasting],
    leveraged: [...s.leveraged],
    tally: s.tally?.slice() ?? tallyOf(s),
    asked: null,
    turn,
    pending: [...s.pending],
    log: [...s.log],
  };
}

/** Runs tasks until a player has something to decide. */
function pump(s) {
  while (s.phase !== "over") {
    const t = s.pending[0];
    const task = TASKS[t.type];
    if (task.run) {
      s.pending.shift();
      task.run(s, t);
      continue;
    }
    const asked = task.ask(s, t);
    const { choices, auto } = asked;
    // Wakhan stops before each of her steps, and answers all else at once.
    if (isWakhan(s, t.p) && t.type !== "wakhan") {
      const choice = answer(s, t, choices);
      s.pending.shift();
      if (choice) task.choose(s, t, choice);
      continue;
    }
    if (choices.length > 1 || (choices.length && !auto)) {
      s.asked = asked;
      return;
    }
    s.pending.shift();
    if (choices.length) task.choose(s, t, choices[0]);
  }
}

// ---------------------------------------------------------------- Changes

const push = (s, ...tasks) => s.pending.unshift(...tasks);
const name = (s, p) => s.players[p].name;
/** Adds a public log line. Never name a card that is still hidden. */
const log = (s, text, detail = {}) =>
  s.log.push({ text, turn: s.turn.p, ...detail });
const rupees = (n) => `${n} rupee${n === 1 ? "" : "s"}`;
const cardName = (id) => CARDS[id].name;
const isCard = (place) => place.startsWith("card:");
const cardAt = (place) => Number(place.slice(5));
const spot = (place) =>
  isCard(place) ? cardName(cardAt(place)) : placeName(place);
const ownerName = (s, owner) =>
  COALITIONS.includes(owner) ? title(owner) : name(s, Number(owner.slice(1)));

function gain(s, p, n) {
  s.players[p].rupees += n;
  s.bank += n;
}
/** Puts a player's rupees on a market space, or out of the game. */
function payMarket(s, p, slot, n) {
  s.players[p].rupees -= n;
  if (slot?.card && slot.card !== PUBLIC_WITHDRAWAL) {
    slot.rupees += n;
    if (!s.turn.paid.includes(slot.card)) s.turn.paid.push(slot.card);
  } else s.removed += n;
}
/** Pays an action cost, half to each row, from the card `skip` from the right. */
function payAction(s, p, cost, skip = 0) {
  for (const row of s.market) {
    const cards = row.filter((slot) => slot.card).reverse();
    for (let i = 0; i < cost / 2; i++) payMarket(s, p, cards[skip + i], 1);
  }
}
const removeFrom = (list, item) => {
  const i = list.indexOf(item);
  if (i >= 0) list.splice(i, 1);
  return i >= 0;
};

function setFavored(s, suit) {
  if (active(s, "pashtunwali-values")) {
    log(s, "Pashtunwali Values: the favored suit does not change.");
    return;
  }
  s.favored = suit;
  log(s, `The favored suit is now ${suit}.`, { suit });
}

/** Discards the political cards of a region whose last tribe `p` just lost. */
function checkTribes(s, p, region) {
  const cards = politicalIn(s, p, region);
  if (tribesIn(s, p, region) || !cards.length) return;
  log(s, `${name(s, p)} is overthrown in ${title(region)}.`, { p, region });
  push(s, ...cards.map((card) => ({ type: "discardCourt", card })));
}

function changeLoyalty(s, p, loyalty) {
  const pl = s.players[p];
  if (pl.loyalty === loyalty || isWakhan(s, p)) return;
  pl.loyalty = loyalty;
  log(s, `${name(s, p)} is now loyal to the ${title(loyalty)} coalition.`, {
    p,
    loyalty,
  });
  for (const id of inPlay(s, cylinders(p)))
    if (s.pieces[id].startsWith("gift:")) putPiece(s, id, "supply");
  s.discard.push(...pl.prizes.splice(0));
  push(
    s,
    ...pl.court
      .filter((id) => CARDS[id].patriot && CARDS[id].patriot !== loyalty)
      .map((card) => ({ type: "discardCourt", card })),
  );
}

function payBribe(s, t, amount) {
  s.players[t.p].rupees -= amount;
  s.players[t.to].rupees += amount;
  log(
    s,
    amount
      ? `${name(s, t.p)} pays ${name(s, t.to)} a bribe of ${rupees(amount)}.`
      : `${name(s, t.to)} waives the bribe.`,
    { p: t.p, to: t.to, amount },
  );
  s.commit = "A bribe was settled.";
  push(s, ...t.then);
}

/** What follows a turn: discards, events, new cards and the next player. */
const endTurn = (s, p) =>
  push(
    s,
    { type: "trimCourt", p },
    { type: "trimHand", p },
    { type: "discardEvents" },
    { type: "refill" },
    { type: "startTurn", p: seatsFrom(s, p)[1] },
  );
/** Wakhan keeps no hand: whatever she gets she plays, in any order. */
const playAll = (s) => {
  if (!s.wakhan) return;
  const { seat } = s.wakhan;
  push(
    s,
    ...shuffle(s, [...s.players[seat].hand]).map((card) => ({
      type: "wakhanPlay",
      p: seat,
      card,
    })),
  );
};

const done = (label = "Done") => ({ id: "done", label });
const ACTION_LABELS = {
  tax: (rank) => `Tax up to ${rupees(rank)}`,
  gift: () => "Give a gift",
  build: () => "Build",
  move: (rank) => `Move up to ${rank}`,
  betray: () => "Betray",
  battle: (rank) => `Battle, removing up to ${rank}`,
};
/** The least an action costs `p`, or null when it could do nothing. */
function actionCost(s, p, action) {
  const pl = s.players[p];
  const afford = (cost, possible) =>
    possible && pl.rupees >= cost ? cost : null;
  if (action === "tax")
    return afford(
      0,
      marketSlots(s).some((x) => x.card && x.rupees) ||
        s.players.some((_, q) => taxable(s, p, q)),
    );
  if (action === "gift")
    return afford(
      Math.min(...openGifts(s, p)),
      openGifts(s, p).length && placeable(s, cylinders(p)).length,
    );
  if (action === "build")
    return afford(
      2,
      buildPlaces(s, p).length && placeable(s, loyaltyOf(s, p)).length,
    );
  if (action === "move") return afford(0, moveOptions(s, p).length);
  if (action === "betray") return afford(2, betrayable(s, p).length);
  return afford(0, battleSites(s, p).length);
}

/** One choice per place a reusable piece could come from. */
function sources(s, owner) {
  const places = [...new Set(placeable(s, owner).map((id) => s.pieces[id]))];
  return places.map((place) => ({
    id: `take:${place}`,
    label: `Take the piece ${place.startsWith("gift:") ? "used as a gift" : `on ${spot(place)}`}`,
    place,
  }));
}

/**
 * Asks for a place, and for the piece to use when the supply is empty. `ask`
 * returns null when no piece can be placed at all.
 */
function askPlacement(s, t, owner, places, what) {
  const options = placeable(s, owner);
  if (!options.length || !places.length) return { title: what, choices: [] };
  const supply = s.pieces[options[0]] === "supply";
  if (!supply && !t.from)
    return {
      title: `${what}: your supply is empty, so take a piece already in play.`,
      choices: sources(s, owner),
      auto: true,
    };
  return {
    title: what,
    choices: places.map((place) => ({
      id: `place:${place}`,
      label: spot(place),
      place,
    })),
    auto: true,
  };
}
/** Puts a piece down. Returns false when `choice` only picked the piece. */
function putDown(s, t, owner, choice) {
  if (choice.id.startsWith("take:")) {
    push(s, { ...t, from: choice.place });
    return false;
  }
  const id = placeable(s, owner).find(
    (x) => s.pieces[x] === (t.from ?? "supply"),
  );
  const from = s.pieces[id];
  putPiece(s, id, choice.place);
  if (!s.turn.placed.includes(id)) s.turn.placed.push(id);
  log(
    s,
    `${name(s, t.p)} places ${COALITIONS.includes(owner) ? `${owner === "afghan" ? "an" : "a"} ${ownerName(s, owner)}` : "a"} ${kindAt(owner, choice.place)} on ${spot(choice.place)}${
      from === "supply" || from.startsWith("gift:")
        ? ""
        : `, taken from ${spot(from)}`
    }.`,
    { p: t.p, piece: id, from, to: choice.place },
  );
  if (owner === cylinders(t.p) && REGIONS.includes(from))
    checkTribes(s, t.p, from);
  return true;
}
const kindAt = (owner, place) =>
  isCard(place)
    ? "spy"
    : !REGIONS.includes(place)
      ? "road"
      : COALITIONS.includes(owner)
        ? "army"
        : "tribe";

const courtCardsIn = (s, region) =>
  s.players.flatMap((pl) =>
    pl.court
      .filter((id) => CARDS[id].region === region)
      .map((id) => `card:${id}`),
  );

// ---------------------------------------------------------------- Tasks

const TASKS = {
  // ---- Setup and turn structure
  loyalty: {
    ask: () => ({
      title: "Choose your first loyalty.",
      choices: COALITIONS.map((c) => ({
        id: `loyalty:${c}`,
        label: title(c),
        coalition: c,
      })),
    }),
    choose(s, t, { coalition }) {
      s.players[t.p].loyalty = coalition;
      log(
        s,
        `${name(s, t.p)} starts loyal to the ${title(coalition)} coalition.`,
        {
          p: t.p,
          loyalty: coalition,
        },
      );
    },
  },

  startTurn: {
    run(s, { p }) {
      s.phase = "turn";
      s.turn = freshTurn(p);
      log(s, `${name(s, p)}'s turn.`, { p, start: true });
      const wakhan = isWakhan(s, p);
      if (wakhan) {
        drawCard(s, (x) => shuffle(s, [...x]));
        log(
          s,
          `${name(s, p)} draws a card and leans to the ${title(loyaltyOf(s, p))} coalition.`,
          { p, wakhan: aiCard(s).id },
        );
      }
      push(
        s,
        ...hooks(s, p, "startOfTurn").flatMap((h) => h.value(p)),
        wakhan ? { type: "wakhan", p, next: 0 } : { type: "main", p },
      );
    },
  },

  main: {
    ask(s, { p }) {
      const pl = s.players[p];
      const { actions, used } = s.turn;
      const choices = [];
      if (actions) {
        for (const card of buyable(s, p))
          choices.push({
            id: `buy:${card}`,
            label: `Buy ${cardName(card)} for ${rupees(priceOf(s, p, card))}`,
            card,
            cost: priceOf(s, p, card),
          });
        for (const card of pl.hand)
          for (const side of ["left", "right"])
            choices.push({
              id: `play:${card}:${side}`,
              label: `Play ${cardName(card)} on the ${side}`,
              card,
              side,
              bribe: playBribe(s, p, card),
            });
      }
      for (const card of pl.court) {
        const bonus = isFavored(s, p, card);
        if (used.includes(card) || !(bonus || actions)) continue;
        for (const action of CARDS[card].actions) {
          const cost = actionCost(s, p, action);
          if (cost === null) continue;
          choices.push({
            id: `act:${card}:${action}`,
            label: `${cardName(card)}: ${ACTION_LABELS[action](CARDS[card].rank)}`,
            card,
            action,
            cost,
            bonus,
            bribe: hostageBribe(s, p, card),
          });
        }
      }
      choices.push({ id: "end", label: "End turn" });
      return {
        title: actions
          ? `Take an action (${actions} left) or end your turn.`
          : "Take bonus actions or end your turn.",
        choices,
      };
    },
    choose(s, t, c) {
      const { p } = t;
      if (c.id === "end") {
        log(
          s,
          `${name(s, p)} ends the turn${s.turn.actions === 2 ? " without using an action" : ""}.`,
          { p },
        );
        return endTurn(s, p);
      }
      push(s, t);
      if (c.id.startsWith("buy:")) return buy(s, p, c.card);
      const playing = c.id.startsWith("play:");
      const then = playing
        ? [{ type: "playCard", p, card: c.card, side: c.side }]
        : [{ type: "useCard", p, card: c.card, action: c.action }];
      if (c.bribe)
        push(s, {
          type: "bribe",
          p,
          ...c.bribe,
          card: c.card,
          action: playing ? null : c.action,
          reserve: playing ? 0 : c.cost,
          then,
        });
      else push(s, ...then);
    },
  },

  // ---- Wakhan's turn, one step at a time. See wakhan.js.
  wakhan: {
    ask: (s, t) => ({ title: "Wakhan's turn.", choices: [nextStep(s, t)] }),
    choose(s, t, c) {
      const { p } = t;
      if (c.id === "end") {
        log(s, `${name(s, p)} ends the turn.`, { p });
        return endTurn(s, p);
      }
      push(s, { type: "wakhan", p, next: c.next, bonus: !!c.bonus });
      if (!c.action) {
        buy(s, p, c.card);
        if (!CARDS[c.card].event)
          push(s, { type: "wakhanPlay", p, card: c.card });
        return;
      }
      const { card, action, site } = c;
      const use = { type: "useCard", p, card, action, site };
      if (!c.bribe) return push(s, use);
      push(s, {
        type: "bribe",
        p,
        ...c.bribe,
        card,
        action,
        reserve: c.cost,
        then: [use],
      });
    },
  },
  /** Plays a card she just got. Buying and playing is one action together. */
  wakhanPlay: {
    run(s, { p, card }) {
      if (!canPlay(s, card)) {
        log(s, `${name(s, p)} cannot pay the bribe.`, { p });
        return discardAny(s, p, { card, from: "hand" });
      }
      const play = {
        type: "playCard",
        p,
        card,
        side: sideToPlay(s),
        free: true,
      };
      const bribe = playBribe(s, p, card);
      if (!bribe) return push(s, play);
      push(s, {
        type: "bribe",
        p,
        ...bribe,
        card,
        action: null,
        reserve: 0,
        then: [play],
      });
    },
  },

  // ---- Bribes. A lower offer needs the other player's agreement. Once turned
  // down, only a better offer can be made for the same thing this turn.
  bribe: {
    ask(s, t) {
      const spare = s.players[t.p].rupees - t.reserve;
      const choices = [];
      if (spare >= t.amount)
        choices.push({
          id: "pay",
          label: `Pay ${rupees(t.amount)}`,
          amount: t.amount,
        });
      if (active(s, "courtly-manners", t.p))
        choices.push({ id: "skip", label: "Courtly Manners: pay nothing" });
      // Wakhan does not bargain.
      const most = isWakhan(s, t.to) ? 0 : t.amount;
      const least = (s.turn.refused[bribeKey(t)] ?? -1) + 1;
      for (let n = least; n < most && n <= spare; n++)
        choices.push({
          id: `offer:${n}`,
          label: n ? `Offer ${rupees(n)}` : "Ask to waive the bribe",
          amount: n,
        });
      choices.push({ id: "cancel", label: "Do something else" });
      return {
        title: `${name(s, t.to)} is owed a bribe of ${rupees(t.amount)} to ${t.action ? "use" : "play"} ${cardName(t.card)}.`,
        choices,
        card: t.card,
        to: t.to,
        amount: t.amount,
      };
    },
    choose(s, t, c) {
      if (c.id === "pay") payBribe(s, t, t.amount);
      if (c.id === "skip") {
        log(s, `Courtly Manners: ${name(s, t.p)} pays no bribe.`, { p: t.p });
        push(s, ...t.then);
      }
      if (c.id.startsWith("offer:")) {
        log(
          s,
          `${name(s, t.p)} ${c.amount ? `offers ${name(s, t.to)} ${c.amount} of ${rupees(t.amount)}` : `asks ${name(s, t.to)} to waive ${rupees(t.amount)}`} to ${t.action ? `${t.action} with` : "play"} ${cardName(t.card)}.`,
          { p: t.p, card: t.card },
        );
        push(s, { type: "bribeOffer", p: t.to, offer: c.amount, bribe: t });
      }
    },
  },
  bribeOffer: {
    ask: (s, { offer, bribe }) => ({
      title: `${name(s, bribe.p)} offers ${offer} of the ${rupees(bribe.amount)} owed to ${bribe.action ? `${bribe.action} with` : "play"} ${cardName(bribe.card)}.`,
      choices: [
        {
          id: "accept",
          label: offer ? `Accept ${rupees(offer)}` : "Waive the bribe",
        },
        { id: "refuse", label: "Refuse" },
      ],
      card: bribe.card,
      from: bribe.p,
      offer,
      amount: bribe.amount,
    }),
    choose(s, { offer, bribe }, c) {
      if (c.id === "accept") return payBribe(s, bribe, offer);
      log(s, `${name(s, bribe.to)} refuses.`, { p: bribe.to });
      s.turn.refused[bribeKey(bribe)] = offer;
      push(s, bribe);
    },
  },

  // ---- Playing a card
  playCard: {
    run(s, { p, card, side, free }) {
      const { hand, court } = s.players[p];
      if (!free) s.turn.actions--;
      removeFrom(hand, card);
      if (side === "left") court.unshift(card);
      else court.push(card);
      log(s, `${name(s, p)} plays ${cardName(card)}.`, { p, card, side });
      push(
        s,
        ...CARDS[card].impactIcons.map((icon, i, all) => ({
          type: "impact",
          p,
          card,
          icon,
          nth: all.slice(0, i).filter((x) => x === icon).length,
        })),
      );
      if (CARDS[card].patriot) changeLoyalty(s, p, CARDS[card].patriot);
    },
  },
  impact: {
    run(s, { p, card, icon, nth }) {
      // Paying off old leverage can cost a player the card they just played.
      if (!s.players[p].court.includes(card)) return;
      if (icon === "leverage") {
        gain(s, p, 2);
        s.leveraged.push(card);
        log(s, `${name(s, p)} takes 2 rupees in leverage.`, { p, card });
      } else if (icon.startsWith("favored-")) setFavored(s, icon.slice(8));
      else
        push(s, {
          type: "place",
          p,
          kind: icon,
          region: CARDS[card].region,
          nth,
        });
    },
  },
  place: {
    ask(s, t) {
      const { owner, places } = placement(s, t);
      return askPlacement(
        s,
        t,
        owner,
        places,
        `${t.why ? `${CARDS[t.why].ability.title}: place` : "Place"} ${t.kind === "army" ? "an army" : `a ${t.kind}`} in ${title(t.region)}`,
      );
    },
    choose(s, t, c) {
      putDown(s, t, placement(s, t).owner, c);
    },
  },

  // ---- Card actions
  useCard: {
    run(s, { p, card, action, site }) {
      s.turn.used.push(card);
      const bonus = isFavored(s, p, card);
      if (!bonus) s.turn.actions--;
      log(
        s,
        `${name(s, p)} uses ${cardName(card)} to ${action}${bonus ? " (bonus action)" : ""}.`,
        {
          p,
          card,
          action,
        },
      );
      const { rank } = CARDS[card];
      push(s, { type: action, p, left: rank, ...(site && { site }) });
    },
  },
  tax: {
    ask(s, { p, left }) {
      const market = marketSlots(s)
        .filter((x) => x.card && x.rupees)
        .map(({ card }) => ({
          id: `tax:card:${card}`,
          label: `From ${cardName(card)}`,
          card,
        }));
      const players = s.players.flatMap((_, q) =>
        taxable(s, p, q)
          ? [{ id: `tax:player:${q}`, label: `From ${name(s, q)}`, player: q }]
          : [],
      );
      const choices = left ? [...market, ...players] : [];
      return {
        title: `Tax: take up to ${rupees(left)} more.`,
        choices: choices.length ? [...choices, done()] : [],
        left,
      };
    },
    choose(s, t, c) {
      if (c.id === "done") return;
      if (c.card) {
        const { row, col } = slotOf(s, c.card);
        s.market[row][col].rupees--;
      } else s.players[c.player].rupees--;
      s.players[t.p].rupees++;
      log(
        s,
        `${name(s, t.p)} taxes ${c.card ? cardName(c.card) : name(s, c.player)}.`,
        { p: t.p },
      );
      push(s, { ...t, left: t.left - 1, from: c.player ?? null });
    },
  },
  gift: {
    ask(s, t) {
      if (t.gift)
        return askPlacement(
          s,
          t,
          cylinders(t.p),
          [`gift:${t.gift}`],
          "Give a gift",
        );
      return {
        title: "Choose a gift to buy.",
        choices: openGifts(s, t.p)
          .filter((g) => g <= s.players[t.p].rupees)
          .map((g) => ({
            id: `gift:${g}`,
            label: rupees(g),
            gift: g,
            cost: g,
          })),
      };
    },
    choose(s, t, c) {
      if (c.gift) return push(s, { ...t, gift: c.gift });
      if (c.id.startsWith("take:")) return push(s, { ...t, from: c.place });
      payAction(s, t.p, t.gift);
      const id = placeable(s, cylinders(t.p)).find(
        (x) => s.pieces[x] === (t.from ?? "supply"),
      );
      const from = s.pieces[id];
      putPiece(s, id, c.place);
      if (!s.turn.placed.includes(id)) s.turn.placed.push(id);
      log(s, `${name(s, t.p)} buys the ${t.gift}-rupee gift.`, {
        p: t.p,
        piece: id,
      });
      if (REGIONS.includes(from)) checkTribes(s, t.p, from);
    },
  },
  // `units` counts payments of 2 rupees; `credit` is blocks already paid for.
  build: {
    ask(s, t) {
      const { p, units = 0, credit = 0 } = t;
      const more = credit || (units < 3 && s.players[p].rupees >= 2);
      const ask = askPlacement(
        s,
        t,
        loyaltyOf(s, p),
        more ? buildPlaces(s, p) : [],
        credit
          ? "Build another block for free"
          : `Build a block for 2 rupees (${3 - units} left)`,
      );
      return {
        title: ask.title,
        // With nothing more to build, a lone "done" ends the action.
        choices: [...ask.choices, done()],
        auto: !ask.choices.length,
      };
    },
    choose(s, t, c) {
      const { p, units = 0, credit = 0 } = t;
      if (c.id === "done") {
        if (units)
          push(s, ...hooks(s, p, "afterBuild").flatMap((h) => h.value(p)));
        return;
      }
      if (c.id.startsWith("take:")) return push(s, { ...t, from: c.place });
      const next = { type: "build", p, units, credit };
      if (credit) next.credit--;
      else {
        payAction(s, p, 2, units);
        next.units++;
        next.credit = active(s, "nation-building", p) ? 1 : 0;
      }
      push(s, next);
      putDown(s, t, loyaltyOf(s, p), c);
    },
  },
  infrastructure: {
    ask: (s, t) =>
      askPlacement(
        s,
        t,
        loyaltyOf(s, t.p),
        buildPlaces(s, t.p),
        "Infrastructure: place one more block for free",
      ),
    choose(s, t, c) {
      putDown(s, t, loyaltyOf(s, t.p), c);
    },
  },
  move: {
    ask(s, { p, left }) {
      const choices = left
        ? moveOptions(s, p).map((m) => ({
            id: `move:${m.kind}:${m.from}>${m.to}`,
            label: `${title(m.kind)} from ${spot(m.from)} to ${spot(m.to)}`,
            ...m,
          }))
        : [];
      return {
        title: `Move: ${left} left.`,
        choices: choices.length ? [...choices, done()] : [],
        left,
      };
    },
    choose(s, t, c) {
      if (c.id === "done") return;
      const piece = piecesAt(s, c.owner, c.from)[0];
      putPiece(s, piece, c.to);
      log(
        s,
        `${name(s, t.p)} moves ${c.kind === "army" ? "an army" : `a ${c.kind}`} from ${spot(c.from)} to ${spot(c.to)}.`,
        {
          p: t.p,
          piece,
          from: c.from,
          to: c.to,
        },
      );
      const moved = [...(t.moved ?? []), c.to];
      push(s, { ...t, left: t.left - 1, moved });
      if (c.kind === "tribe") checkTribes(s, t.p, c.from);
    },
  },
  betray: {
    ask: (s, { p }) => ({
      title:
        "Betray: pay 2 rupees and discard a court card where you have a spy.",
      choices: betrayable(s, p).map((card) => ({
        id: `betray:${card}`,
        label: `${cardName(card)} (${name(s, courtOwner(s, card))})`,
        card,
      })),
    }),
    choose(s, { p }, { card }) {
      payAction(s, p, 2);
      push(s, { type: "discardCourt", card }, { type: "prize", p, card });
    },
  },
  prize: {
    ask(s, { p, card }) {
      const { prize } = CARDS[card];
      const change = prize && prize !== s.players[p].loyalty;
      return {
        title: `Take ${cardName(card)} as a prize${change ? ` and become loyal to the ${title(prize)} coalition` : ""}?`,
        choices: prize
          ? [
              {
                id: "accept",
                label: `Take the ${title(prize)} prize`,
                changesLoyalty: change,
              },
              { id: "refuse", label: "Leave it" },
            ]
          : [],
        card,
      };
    },
    choose(s, { p, card }, c) {
      if (c.id === "refuse") return;
      changeLoyalty(s, p, CARDS[card].prize);
      removeFrom(s.discard, card);
      s.players[p].prizes.push(card);
      log(s, `${name(s, p)} takes ${cardName(card)} as a prize.`, { p, card });
    },
  },
  battle: {
    ask: (s, { p }) => ({
      title: "Choose where to battle.",
      choices: battleSites(s, p).map((site) => ({
        id: `battle:${site}`,
        label: spot(site),
        site,
      })),
    }),
    choose(s, t, { site }) {
      const left = Math.min(t.left, battleStrength(s, t.p, site));
      push(s, { type: "battleRemove", p: t.p, site, left, removed: [] });
    },
  },
  // Everything in one battle is removed together, so overthrows and Safe
  // Houses wait until the attacker has finished choosing.
  battleRemove: {
    ask(s, { p, site, left }) {
      const targets = left ? battleTargets(s, p, site) : [];
      return {
        title: `Battle on ${spot(site)}: remove up to ${left} more.`,
        choices: [
          ...targets.map(({ owner, place, count }) => ({
            id: `remove:${owner}@${place}`,
            label: `${ownerName(s, owner)} ${kindAt(owner, place)} on ${spot(place)}`,
            owner,
            place,
            count,
          })),
          done(),
        ],
        auto: !targets.length,
        left,
      };
    },
    choose(s, t, c) {
      if (c.id !== "done") {
        const piece = piecesAt(s, c.owner, c.place)[0];
        putPiece(s, piece, "supply");
        log(
          s,
          `${name(s, t.p)} removes ${COALITIONS.includes(c.owner) ? `${c.owner === "afghan" ? "an" : "a"} ${ownerName(s, c.owner)}` : `${ownerName(s, c.owner)}'s`} ${kindAt(c.owner, c.place)} from ${spot(c.place)}.`,
          {
            p: t.p,
            piece,
            from: c.place,
          },
        );
        return push(s, {
          ...t,
          left: t.left - 1,
          removed: [...t.removed, c.owner],
        });
      }
      const order = seatsFrom(s, t.p);
      if (isCard(t.site))
        push(
          s,
          ...order.flatMap((q) =>
            t.removed
              .filter(
                (owner) => owner === cylinders(q) && has(s, q, "safeHouse"),
              )
              .map(() => ({ type: "safeHouse", p: q })),
          ),
        );
      else
        push(
          s,
          ...order
            .filter((q) => t.removed.includes(cylinders(q)))
            .map((q) => ({ type: "overthrown", p: q, region: t.site })),
        );
    },
  },

  // ---- Consequences
  overthrown: {
    run: (s, { p, region }) => checkTribes(s, p, region),
  },
  discardCourt: {
    run(s, { card }) {
      const p = courtOwner(s, card);
      if (p < 0) return; // already gone, for example to pay off leverage
      removeFrom(s.players[p].court, card);
      s.discard.push(card);
      log(s, `${cardName(card)} leaves ${name(s, p)}'s court.`, { p, card });
      for (const id of Object.keys(s.pieces))
        if (s.pieces[id] === `card:${card}`) putPiece(s, id, "supply");
      const { suit, region } = CARDS[card];
      if (suit === "political" && !politicalIn(s, p, region).length) {
        const tribes = piecesAt(s, cylinders(p), region);
        for (const id of tribes) putPiece(s, id, "supply");
        if (tribes.length)
          log(s, `${name(s, p)} is overthrown in ${title(region)}.`, {
            p,
            region,
          });
      }
      if (removeFrom(s.leveraged, card)) {
        const paid = Math.min(2, s.players[p].rupees);
        gain(s, p, -paid);
        log(s, `${name(s, p)} repays ${paid} of 2 rupees of leverage.`, { p });
        push(s, { type: "debt", p, left: 2 - paid });
      }
    },
  },
  debt: {
    ask(s, { p, left }) {
      const { hand, court } = s.players[p];
      return {
        title: `Discard ${left} more card${left === 1 ? "" : "s"} to pay back leverage.`,
        choices: left ? discardChoices(hand, court) : [],
        left,
      };
    },
    choose(s, t, c) {
      push(s, { ...t, left: t.left - 1 });
      discardAny(s, t.p, c);
    },
  },
  safeHouse: {
    ask: (s, { p }) => ({
      title: "Safe House: place your removed spy?",
      choices: has(s, p, "safeHouse")
        ? [
            ...hooks(s, p, "safeHouse").map(({ card }) => ({
              id: `place:card:${card}`,
              label: `Place it on ${cardName(card)}`,
              card,
            })),
            { id: "decline", label: "Return it to your supply" },
          ]
        : [],
    }),
    choose(s, { p }, { card }) {
      if (!card) return;
      putPiece(s, piecesAt(s, cylinders(p), "supply")[0], `card:${card}`);
      log(s, `${name(s, p)}'s spy finds a Safe House on ${cardName(card)}.`, {
        p,
        card,
      });
    },
  },
  blackmail: {
    ask(s, t) {
      // The other Blackmail card may have cost its owner this one: with no
      // cylinders left, its spy can be the last tribe that kept it in court.
      if (!s.players[t.p].court.includes(t.card))
        return { title: "Blackmail", choices: [] };
      const free = courtCardsIn(s, t.region).filter(
        (place) => !Object.values(s.pieces).includes(place),
      );
      const ask = askPlacement(
        s,
        t,
        cylinders(t.p),
        free,
        `Blackmail: place a spy on a ${title(t.region)} card without one`,
      );
      return {
        title: ask.title,
        choices: ask.choices.length
          ? [...ask.choices, { id: "decline", label: "Decline" }]
          : [],
        card: t.card,
      };
    },
    choose(s, t, c) {
      if (c.id !== "decline") putDown(s, t, cylinders(t.p), c);
    },
  },

  // ---- Cleanup
  trimCourt: {
    ask(s, { p }) {
      const { court } = s.players[p];
      const over = court.length - courtLimit(s, p);
      return {
        title: `Your court is over its limit. Discard ${over}.`,
        choices: over > 0 ? discardChoices([], court) : [],
      };
    },
    choose(s, t, c) {
      push(s, t);
      discardAny(s, t.p, c);
    },
  },
  trimHand: {
    ask(s, { p }) {
      const { hand } = s.players[p];
      const over = hand.length - handLimit(s, p);
      return {
        title: `Your hand is over its limit. Discard ${over}.`,
        choices: over > 0 ? discardChoices(hand, []) : [],
      };
    },
    choose(s, t, c) {
      push(s, t);
      discardAny(s, t.p, c);
    },
  },
  discardEvents: {
    run(s, t) {
      const slot = s.market
        .map((row) => row[0])
        .find((x) => CARDS[x.card]?.event);
      if (!slot) return;
      const { card } = slot;
      slot.card = null; // its rupees stay on the space
      s.discard.push(card);
      log(s, `${cardName(card)} is discarded from the market.`, { card });
      push(s, ...eventTasks(s, card, "discarded"), t);
    },
  },
  refill: {
    run(s, t) {
      for (const row of s.market) {
        // Rupees on an empty space join whatever card lands there.
        const cards = row.flatMap((x) =>
          x.card ? [{ card: x.card, rupees: x.rupees }] : [],
        );
        const loose = row.map((x) => (x.card ? 0 : x.rupees));
        row.forEach((slot, col) => {
          slot.card = cards[col]?.card ?? null;
          slot.rupees = (cards[col]?.rupees ?? 0) + loose[col];
        });
      }
      withdraw(s);
      const drawn = [];
      for (let col = 0; col < COLUMNS; col++)
        for (const row of s.market) {
          if (row[col].card || !s.deck.length) continue;
          row[col].card = s.deck.shift();
          drawn.push(row[col].card);
          s.commit = "New cards were drawn.";
          const checks = marketSlots(s).filter((x) => CARDS[x.card]?.check);
          if (checks.length < 2) continue;
          log(s, "Instability! Two Dominance Checks are in the market.", {
            drawn,
          });
          for (const { row: r, col: c } of checks) {
            s.discard.push(s.market[r][c].card);
            s.market[r][c].card = null;
          }
          withdraw(s);
          return push(s, { type: "dominanceCheck" }, t);
        }
      withdraw(s);
      if (drawn.length)
        log(s, `Drawn to the market: ${drawn.map(cardName).join(", ")}.`, {
          drawn,
        });
    },
  },

  // ---- Events
  lasting: {
    run(s, { key, card, p, scope }) {
      removeFrom(s.discard, card);
      s.lasting.push({ key, card, p: scope === "all" ? null : p });
      log(s, `${eventTitle(card, key)} lasts until the next Dominance Check.`, {
        card,
      });
    },
  },
  favor: { run: (s, { suit }) => setFavored(s, suit) },
  gain: {
    run(s, { p, amount }) {
      gain(s, p, amount);
      log(s, `${name(s, p)} takes ${rupees(amount)} from the bank.`, {
        p,
        amount,
      });
    },
  },
  losePrizes: {
    run(s) {
      for (const pl of s.players) s.discard.push(...pl.prizes.splice(0));
      log(s, "All loyalty prizes are discarded.");
    },
  },
  clearRegion: {
    run(s, { region }) {
      const affected = seatsFrom(s, s.turn.p).filter((p) =>
        tribesIn(s, p, region),
      );
      for (const id of Object.keys(s.pieces))
        if (s.pieces[id] === region) putPiece(s, id, "supply");
      log(s, `All tribes and armies leave ${title(region)}.`, { region });
      push(s, ...affected.map((p) => ({ type: "overthrown", p, region })));
    },
  },
  confidenceFailure: {
    ask: (s, { p }) => ({
      title: "Confidence Failure: discard a card from your hand.",
      choices: discardChoices(s.players[p].hand, []),
    }),
    choose: (s, { p }, c) => discardAny(s, p, c),
  },
  rumor: {
    ask: (s, { p }) => ({
      title: "Rumor: choose a player whose patriots will not count.",
      choices: playerChoices(
        s,
        "rumor",
        s.players.map((_, q) => q).filter((q) => q !== p),
      ),
    }),
    choose(s, { p, card }, { player }) {
      removeFrom(s.discard, card);
      s.lasting.push({ key: "rumor", card, p, target: player });
      log(
        s,
        `Rumor: ${name(s, player)}'s patriots do not count at the next Dominance Check.`,
        { p, target: player },
      );
    },
  },
  swapHands: {
    ask: (s, { p }) => ({
      title:
        "Other Persuasive Methods: choose a player to exchange hands with.",
      choices: playerChoices(
        s,
        "swap",
        s.players.map((_, q) => q).filter((q) => q !== p),
      ),
    }),
    choose(s, { p }, { player }) {
      const [a, b] = [s.players[p], s.players[player]];
      [a.hand, b.hand] = [b.hand, a.hand];
      s.commit = "Hands were exchanged.";
      log(
        s,
        `${a.name} and ${b.name} exchange hands (${b.hand.length} for ${a.hand.length} cards).`,
        { p, target: player, swap: true },
      );
      playAll(s);
    },
  },
  pashtunwali: {
    ask: () => ({
      title: "Pashtunwali Values: choose the suit to favor.",
      choices: SUITS.map((suit) => ({
        id: `suit:${suit}`,
        label: title(suit),
        suit,
      })),
    }),
    choose(s, { p, card }, { suit }) {
      setFavored(s, suit);
      push(s, {
        type: "lasting",
        key: "pashtunwali-values",
        scope: "all",
        card,
        p,
      });
    },
  },
  rebuke: {
    ask: () => ({
      title: "Rebuke: choose a region to clear of tribes and armies.",
      choices: REGIONS.map((r) => ({
        id: `region:${r}`,
        label: title(r),
        region: r,
      })),
    }),
    choose: (s, t, { region }) => push(s, { type: "clearRegion", region }),
  },

  // ---- Dominance Checks
  // Score, clear blocks, test for the end, end lasting events, then abilities.
  dominanceCheck: {
    run(s) {
      // The card itself has already left the market.
      const { final, coalition, scores, points } = checkNow(
        s,
        checksLeft(s) === 0,
      );
      const blocks = Object.fromEntries(
        COALITIONS.map((c) => [c, inPlay(s, c).length]),
      );
      s.players.forEach((pl, p) => (pl.vp += points[p]));
      log(
        s,
        `${final ? "Final " : ""}Dominance Check: ${coalition ? `the ${title(coalition)} coalition is dominant` : "no coalition is dominant"}. ${s.players
          .map((pl, p) => `${pl.name} +${points[p]}`)
          .join(", ")}.`,
        { check: { final, coalition, scores, points, blocks } },
      );
      if (coalition)
        for (const id of Object.keys(s.pieces))
          if (COALITIONS.includes(ownerOf(id))) putPiece(s, id, "supply");
      const vp = s.players.map((pl) => pl.vp).sort((a, b) => b - a);
      if (final || vp[0] - vp[1] >= 4)
        return endGame(s, final ? "final-check" : "lead");
      s.discard.push(...s.lasting.splice(0).map((e) => e.card));
      push(
        s,
        ...seatsFrom(s, s.turn.p).flatMap((p) =>
          hooks(s, p, "afterCheck").flatMap((h) => h.value(p)),
        ),
      );
    },
  },
};

// ---------------------------------------------------------------- Helpers

const bribeKey = (t) => `${t.card}:${t.action ?? "play"}`;

function placement(s, t) {
  const owner =
    t.kind === "tribe" || t.kind === "spy"
      ? cylinders(t.p)
      : (t.coalition ?? loyaltyOf(s, t.p));
  const places =
    t.kind === "spy"
      ? courtCardsIn(s, t.region)
      : t.kind === "road"
        ? bordersOf(t.region)
        : [t.region];
  return { owner, places };
}

function buy(s, p, card) {
  const { row, col } = slotOf(s, card);
  const price = priceOf(s, p, card);
  const slot = s.market[row][col];
  s.turn.actions--;
  if (price)
    for (let i = 0; i < col; i++) {
      const same = s.market[row][i];
      payMarket(s, p, same.card ? same : s.market[1 - row][i], price / col);
    }
  const found = slot.rupees;
  s.players[p].rupees += found;
  slot.card = null;
  slot.rupees = 0;
  log(
    s,
    `${name(s, p)} buys ${cardName(card)} for ${price ? rupees(price) : "free"}${found ? ` and collects ${found}` : ""}.`,
    { p, card, price, found },
  );
  if (!CARDS[card].event) return s.players[p].hand.push(card);
  s.discard.push(card);
  push(s, ...eventTasks(s, card, "bought", p));
}

/** An event's tasks. They know their card, and the buyer or current player. */
function eventTasks(s, card, half, p = s.turn.p) {
  return EVENT_RULES[card][half](p, seatsFrom(s, p)).map((t) => ({
    p,
    ...t,
    card,
  }));
}
function eventTitle(card, key) {
  const { ifDiscarded, ifPurchased } = CARDS[card];
  return [ifDiscarded, ifPurchased].find((x) => x.key === key).title;
}
/** Money that ends up on Public Withdrawal leaves the game. */
function withdraw(s) {
  for (const slot of s.market.flat())
    if (slot.card === PUBLIC_WITHDRAWAL) {
      s.removed += slot.rupees;
      slot.rupees = 0;
    }
}

const discardChoices = (hand, court) => [
  ...hand.map((card) => ({
    id: `discard:${card}`,
    label: cardName(card),
    card,
    from: "hand",
  })),
  ...court.map((card) => ({
    id: `discard:${card}`,
    label: cardName(card),
    card,
    from: "court",
  })),
];
function discardAny(s, p, { card, from }) {
  if (from === "court") return push(s, { type: "discardCourt", card });
  removeFrom(s.players[p].hand, card);
  s.discard.push(card);
  log(s, `${name(s, p)} discards ${cardName(card)} from hand.`, { p, card });
}
const playerChoices = (s, op, seats) =>
  seats.map((q) => ({ id: `${op}:${q}`, label: name(s, q), player: q }));

function endGame(s, reason) {
  s.phase = "over";
  s.pending = [];
  s.result = { reason, winners: winners(s) };
  const names = s.result.winners.map((p) => name(s, p));
  log(
    s,
    `${names.join(" and ")} ${names.length > 1 ? "share the win" : "wins"}.`,
    { result: s.result },
  );
}
