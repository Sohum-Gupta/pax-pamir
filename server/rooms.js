// Online tables: who sits where, whose move it is, and what each may do.
//
// Every change goes through `change`, which works on a copy, saves it, and only
// then shows it to the players. A failed change leaves the table as it was.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { DEFAULT_OPTIONS, RuleError, createGame } from "../game/engine.js";
import { canTravel, play, redo, startSession, undo } from "../game/history.js";
import {
  CHAPTERS,
  advance as study,
  back,
  lessonStep,
  lessonView,
  newLesson,
  retry,
} from "../game/lesson.js";
import { LEVELS, pickMove } from "../game/policy.js";
import { viewFor } from "../game/view.js";
import {
  addTime,
  announce,
  clockView,
  expired,
  follow,
  newClock,
  reconfigure,
  remaining,
  settle,
  span,
  summary,
  timed,
  upgraded,
  validateTimer,
} from "./clock.js";
import { cleanPhone, openPush } from "./push.js";

const SEATS = 5;
const WAKHAN = "Wakhan";
const wakhanSeat = (seats) => seats.findIndex((x) => x.level === "wakhan");
/** Wakhan, the automated opponent, plays against one or two others. */
const capacity = (seats) => (wakhanSeat(seats) < 0 ? SEATS : 3);
const BOT_NAMES = ["Maya", "Tom", "Leila", "Omar", "Zara"];
const LONGEST_POLL = 10_000; // short, so that a dead line is soon noticed
const ASK_LASTS = 10_000; // somebody at the door asks again every few seconds
const HEARTBEAT = 10_000;
const NAP = 3 * HEARTBEAT; // a longer silence means the computer was asleep
const PHONES = 5; // browsers of one player that get alerts
const NEW = 3600_000; // for so long, "unknown" may only mean "not known yet"
const LONGEST_WAIT = 2 ** 31 - 1; // of setTimeout

export class Refusal extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
/** Browsers make their own keys, so that asking twice gives one seat. */
const keyFrom = (key) => {
  if (key === undefined) return token(24);
  if (typeof key === "string" && /^[\w-]{32}$/.test(key)) return key;
  throw new Refusal(400, "That is not a key.");
};
const token = (bytes) => randomBytes(bytes).toString("base64url");
const hash = (text) =>
  createHash("sha256")
    .update(String(text ?? ""))
    .digest("hex");
const same = (a, b) =>
  !!a &&
  a.length === b.length &&
  timingSafeEqual(Buffer.from(a), Buffer.from(b));

function cleanName(name, seats = []) {
  const text = typeof name === "string" ? name.trim().replace(/\s+/g, " ") : "";
  if (!text || text.length > 14)
    throw new Refusal(400, "Enter a name of up to 14 letters.");
  if (seats.some((x) => x.name.toLowerCase() === text.toLowerCase()))
    throw new Refusal(409, "Somebody at this table already has that name.");
  return text;
}
/** The seat with a number that came from a browser, if there is one. */
const seatAt = (room, seat) =>
  Number.isInteger(seat) ? room.seats[seat] : undefined;
function cleanOptions(input = {}) {
  const options = { ...DEFAULT_OPTIONS };
  for (const key of ["openHands", "claimTaxesEmptyCourts"])
    options[key] = input?.[key] === true;
  if (input?.spyTrack === "online") options.spyTrack = "online";
  return options;
}

export function openRooms(
  store,
  {
    botDelay = 900,
    address = () => null,
    opening = () => false, // whether the address is still on its way
    build = null, // which version of the page belongs to this server
    awayAfter = 5000, // without a line for this long, somebody counts as away
    hostAway = 60_000, // after this long, somebody else can run the table
    alwaysOn = false, // whether clocks run on while this program does not
    wakeAt = null, // told when the server next has something to do by itself
    // Alerts wait a moment, as a turn can bounce back at once. For somebody who
    // is looking they wait until a locked phone would have dropped its line.
    alertAfter = { away: 4000, here: LONGEST_POLL + awayAfter + 5000 },
    push: pushing = {}, // how alerts are sent, for tests
  } = {},
) {
  const waiting = new Map(); // table id -> Set of functions to call on a change
  const present = new Map(); // table id -> Map of key hash to { lines, timer }
  const changes = new Map(); // table id -> how often it changed
  const boot = token(6); // so that no count survives a restart
  const timers = new Map(); // table id -> what the server does next there
  const due = new Map(); // table id -> when that is
  const bells = new Map(); // table id -> { timer, at } of an alert to send
  const push = openPush(store, pushing);
  const left = new Map(); // table id -> when its host was last here
  const born = Date.now();
  const doors = new Map(); // table id -> Map of key hash to who is asking to sit
  const answered = new Map(); // what recent requests got, in case they come again

  // ---------------------------------------------------------------- Reading

  function load(id) {
    stayAwake();
    return read(id);
  }
  function read(id) {
    const room = typeof id === "string" ? store.load(id) : null;
    if (!room)
      throw new Refusal(404, "This table does not exist on this server.");
    if (room.lesson && !fits.has(id)) return fit(room);
    return room.clock?.empty ? room : { ...room, clock: clockOf(room) };
  }
  const fits = new Set(); // tables whose lesson this version knows
  /** A chapter that was rewritten since the table was saved starts again. */
  function fit(room) {
    fits.add(room.id);
    try {
      lessonView(room.lesson);
      return room;
    } catch {
      const chapter = CHAPTERS[room.lesson.chapter] ? room.lesson.chapter : 0;
      const next = { ...room, lesson: { ...newLesson(chapter), ready: [] } };
      store.save(next);
      return next;
    }
  }
  const clockOf = ({ clock }) => clock && upgraded(clock);

  // Nobody can play while the server is off or its computer sleeps, so that
  // time is on nobody's clock.
  let awake = store.awake() ?? Date.now();
  function stayAwake(longest = NAP) {
    const now = Date.now();
    const lost = now - awake;
    awake = now;
    if (alwaysOn || lost <= longest) return;
    for (const id of store.playing()) {
      try {
        change(read(id), ({ clock }) => {
          clock.since = Math.min(now, clock.since + lost);
        });
      } catch (error) {
        console.error(`Table ${id} could not be resumed.`, error);
      }
    }
  }
  const heartbeat =
    !alwaysOn &&
    setInterval(() => {
      stayAwake();
      store.stayAwake(awake);
    }, HEARTBEAT).unref();

  const seatOf = (room, keyHash) =>
    room.seats.findIndex((x) => same(x.key, keyHash));
  function enter(id, key) {
    const room = load(id);
    const p = seatOf(room, hash(key));
    if (p < 0)
      throw new Refusal(
        403,
        "This browser no longer has a seat at that table. It may be open somewhere else, or the host removed it.",
      );
    return { room, p };
  }

  const seatsHere = (room) =>
    [...(present.get(room.id)?.keys() ?? [])].map((x) => seatOf(room, x));
  /** Who runs the table: the host, or somebody else once they are long gone. */
  function hostOf(room) {
    if (room.status === "lobby") return 0;
    const here = seatsHere(room).filter((p) => p >= 0);
    const since = Date.now() - (left.get(room.id) ?? born);
    return !here.length || here.includes(0) || since < hostAway
      ? 0
      : Math.min(...here);
  }
  /** Who may let somebody into a seat. The host's own needs the host's yes. */
  const maySeat = (room, p, seat) =>
    p === hostOf(room) ||
    p === seat ||
    (seat === 0 && !seatsHere(room).includes(0));

  /** Everything seat `p` is shown. */
  function look(room, p) {
    const here = seatsHere(room);
    const { session } = room;
    return {
      id: room.id,
      revision: room.revision,
      stamp: stamp(room.id),
      address: address(),
      opening: opening(), // the address is on its way
      status: room.status,
      me: p,
      host: p === hostOf(room),
      build,
      asks: [...(doors.get(room.id)?.values() ?? [])]
        .filter((x) => !x.refused && maySeat(room, p, x.seat))
        .map(({ id, seat }) => ({ id, seat })),
      options: room.options,
      lesson: room.lesson ? { ...room.lesson, hands: hands(room) } : null,
      taught: !!room.taught,
      seats: room.seats.map((x, q) => ({
        name: x.name,
        bot: x.bot,
        level: x.bot ? (x.level ?? "hard") : undefined,
        auto: !!x.auto,
        here: here.includes(q),
      })),
      clock: room.clock ? clockView(room.clock) : { config: room.timer },
      notices: room.notices,
      chat: store.chat(room.id),
      move: session?.revision ?? 0,
      travel: session ? canTravel(session, p) : null,
      view: session ? viewFor(session.game, p) : null,
    };
  }
  /** The people who are here now, or everybody if the table looks empty. */
  function pupils(room) {
    const people = room.seats.flatMap((x, p) => (x.bot ? [] : [p]));
    const here = seatsHere(room);
    const now = people.filter((p) => here.includes(p));
    return now.length ? now : people;
  }
  const allReady = (room, ready = room.lesson.ready) =>
    ready.length > 0 && pupils(room).every((p) => ready.includes(p));
  /** Who has the controls: people take turns, a chapter each. */
  function hands(room) {
    const people = room.seats.flatMap((x, p) => (x.bot ? [] : [p]));
    const from = room.lesson.chapter % people.length;
    const order = [...people.slice(from), ...people.slice(0, from)];
    const now = pupils(room);
    return order.find((p) => now.includes(p));
  }
  const stamp = (id) => `${boot}.${changes.get(id) ?? 0}`;
  /** Wakes everybody who is waiting for this table to change. */
  function tell({ id }) {
    changes.set(id, (changes.get(id) ?? 0) + 1);
    for (const wake of [...(waiting.get(id) ?? [])]) wake();
  }
  /** Whether somebody has the table on their screen, as far as anybody knows. */
  function looking(room, p) {
    const entry = present.get(room.id)?.get(room.seats[p].key);
    return (
      !!entry && (entry.eyes.size > 0 || Date.now() - entry.seen < awayAfter)
    );
  }
  /**
   * Counts a browser as here while it waits, and a little after. `hidden` says
   * that the page is open but not on the screen.
   */
  function arrive(id, keyHash, hidden) {
    if (!present.has(id)) present.set(id, new Map());
    const list = present.get(id);
    const known = list.get(keyHash);
    const entry = known ?? {
      lines: 0,
      timer: null,
      eyes: new Set(), // the lines of pages on a screen
      seen: 0, // when the last of those ended
    };
    const line = {};
    if (!hidden) entry.eyes.add(line);
    clearTimeout(entry.timer);
    entry.lines++;
    list.set(keyHash, entry);
    if (!known) tell({ id });
    return function depart() {
      if (entry.eyes.delete(line)) entry.seen = Date.now();
      if (--entry.lines) return;
      entry.timer = setTimeout(() => {
        list.delete(keyHash);
        if (!list.size) present.delete(id);
        const room = store.load(id);
        if (room && seatOf(room, keyHash) === 0) left.set(id, Date.now());
        tell({ id });
        // The lesson does not wait for somebody who left.
        if (room?.status === "lesson" && list.size && allReady(room))
          turnTo(room, (x) => study(x));
        setTimeout(() => tell({ id }), hostAway + 50).unref?.();
      }, awayAfter);
      entry.timer.unref?.();
    };
  }

  // ---------------------------------------------------------------- Changing

  function change(room, work) {
    const next = {
      ...structuredClone({ ...room, session: null }),
      session: room.session, // never changed in place
    };
    const frame = work(next) ?? null;
    next.revision++;
    if (next.session?.game.phase === "over") next.status = "over";
    if (awaited(next) !== awaited(room)) next.alert = alertFor(next);
    store.save(next, frame);
    plan(next);
    setBell(next);
    if (next.status === "over" && room.status !== "over") tellResult(next);
    tell(next);
    return next;
  }
  /** `about` may say that it is news of the clock, and whose. */
  function notice(room, text, about = {}) {
    const at = Math.max(Date.now(), (room.notices.at(-1)?.at ?? 0) + 1);
    room.notices = [...room.notices, { at, text, ...about }].slice(-20);
  }
  function timeUp(room, which) {
    const { actor, config } = room.clock;
    const { name } = room.seats[actor];
    const what =
      which === "bank"
        ? `${name}'s time bank is empty`
        : `${name} ran out of time`;
    const next = {
      computer: "so the computer is playing for them",
      pause: "so the game waits for the host to add time",
      overtime: "and is playing in overtime",
    }[config.expiry];
    notice(room, `${what}, ${next}.`, { clock: true, seat: actor });
  }
  /** Makes a move or takes one back, with its clock and replay. */
  function advance(room, travel, p, choice) {
    const now = Date.now();
    settle(room.clock, now);
    const before = room.session.game;
    room.session = travel(room.session, p, choice);
    const { game } = room.session;
    follow(room.clock, game, now);
    if (travel === undo) return { cut: room.frame-- };
    room.frame++;
    // Steps nobody else can see, like picking an action, are not in the replay.
    const seen = game.log.length > before.log.length;
    return { cut: room.frame, game: seen ? game : null };
  }

  /** Arranges the server's own next move here: a computer seat, or time out. */
  function plan(room) {
    clearTimeout(timers.get(room.id));
    timers.delete(room.id);
    due.delete(room.id);
    const { clock } = room;
    if (room.status !== "playing" || clock.paused) return;
    const seat = room.seats[clock.actor];
    const left = remaining(clock);
    let wait = null;
    if (seat.bot || seat.auto) wait = botDelay;
    else if (left > 0) wait = left + 5;
    else if (left !== null && clock.config.expiry === "computer")
      wait = botDelay;
    if (wait === null) return;
    const timer = setTimeout(() => act(room.id), Math.min(wait, LONGEST_WAIT));
    timer.unref?.();
    timers.set(room.id, timer);
    due.set(room.id, Date.now() + wait);
    wakeAt?.(next());
  }
  /** When the server next does something by itself, or null. */
  const next = () => {
    const times = [...due.values(), ...[...bells.values()].map((x) => x.at)];
    return times.length ? Math.min(...times) : null;
  };
  function act(id) {
    const room = load(id);
    try {
      const { clock } = room;
      const seat = room.seats[clock.actor];
      const person = !seat.bot && !seat.auto;
      const late = person && expired(clock);
      if (person && !late) return plan(room);
      change(room, (r) => {
        const news = late && announce(r.clock);
        if (news) timeUp(r, news);
        if (late && clock.config.expiry !== "computer") return;
        const move = pickMove(r.session.game, Math.random, seat.level);
        const frame = advance(r, play, clock.actor, move);
        // Nobody can take back what the computer did.
        r.session = {
          ...r.session,
          undo: [],
          redo: [],
          reason: "The computer made the last move.",
        };
        return frame;
      });
    } catch (error) {
      console.error(`Table ${id}: the computer could not move.`, error);
      change(room, (r) => {
        settle(r.clock);
        r.clock.paused = true;
        notice(
          r,
          "The computer could not make a move, so the table is paused. The host can resume it.",
        );
      });
    }
  }

  // ---------------------------------------------------------------- Alerts

  /** The person the table is waiting for, or null. */
  function awaited({ status, seats, clock }) {
    if (status !== "playing" || clock.paused || clock.actor === null)
      return null;
    const { bot, auto } = seats[clock.actor];
    const late = clock.config.expiry === "computer" && expired(clock);
    return bot || auto || late ? null : clock.actor;
  }
  /** Saved with the table, so that a restart does not lose it. */
  function alertFor(room) {
    const seat = awaited(room);
    if (seat === null || !room.seats[seat].phones?.length) return null;
    const wait = alertAfter[looking(room, seat) ? "here" : "away"];
    return { seat, at: Date.now() + wait };
  }
  function setBell({ id, alert }) {
    clearTimeout(bells.get(id)?.timer);
    bells.delete(id);
    if (!alert) return;
    const timer = setTimeout(
      () => ring(id),
      Math.max(0, alert.at - Date.now()),
    );
    timer.unref?.();
    bells.set(id, { timer, at: alert.at });
    wakeAt?.(next());
  }
  function ring(id) {
    const { alert, ...room } = read(id);
    store.save(room);
    setBell(room);
    if (!alert || awaited(room) !== alert.seat || looking(room, alert.seat))
      return;
    const { p: owner } = room.session.game.turn;
    const mine = owner === null || owner === alert.seat;
    alertSeat(room, alert.seat, {
      title: mine
        ? "It is your turn"
        : `${room.seats[owner].name} needs your answer`,
    });
  }
  function tellResult(room) {
    const { winners } = room.session.game.result;
    const names = winners.map((p) => room.seats[p].name).join(" and ");
    const title = `${names} ${winners.length > 1 ? "share the win" : "won"}`;
    room.seats.forEach((_, p) => {
      if (!looking(room, p)) alertSeat(room, p, { title });
    });
  }
  /** Says only what everybody at the table knows. */
  async function alertSeat(room, p, { title, tag }, only = null) {
    const others = room.seats.filter((_, q) => q !== p).map((x) => x.name);
    const message = {
      table: room.id,
      title,
      tag,
      body: `Pax Pamir with ${others.join(", ") || "nobody yet"}`,
    };
    const here = address();
    const phones = (room.seats[p].phones ?? []).filter(
      // A tunnel's old address no longer opens anything.
      ({ endpoint, origin }) =>
        (!only || endpoint === only) &&
        (!here || here === origin || !origin.startsWith("https:")),
    );
    const sent = await Promise.all(
      phones.map(async (phone) => {
        const result = await push
          .send(phone, message, `table-${room.id}`)
          .catch((error) => {
            console.error("An alert could not be sent.", error);
            return "failed";
          });
        const { newFor = NEW } = pushing;
        if (result === "gone" && Date.now() - phone.since >= newFor)
          dropPhone(room.id, phone.endpoint);
        return result;
      }),
    );
    return sent[0] ?? "gone";
  }
  function dropPhone(id, endpoint) {
    const room = store.load(id);
    if (!room) return;
    const seats = room.seats.map((x) =>
      x.phones
        ? { ...x, phones: x.phones.filter((y) => y.endpoint !== endpoint) }
        : x,
    );
    store.save({ ...room, seats });
  }

  // ---------------------------------------------------------------- Actions

  const onlyHost = (room, p) => {
    if (p !== hostOf(room))
      throw new Refusal(403, "Only the host can do that.");
  };
  const onlyLobby = (room) => {
    if (room.status !== "lobby")
      throw new Refusal(409, "The game has already started.");
  };
  const beforeGame = (room) => {
    if (!["lobby", "lesson"].includes(room.status))
      throw new Refusal(409, "The game has already started.");
  };
  /** Moves the lesson on. Everybody then has to say they have read the step. */
  const turnTo = (room, work) =>
    change(room, (r) => {
      r.lesson = { ...work(r.lesson), ready: [] };
    });
  const LESSON = {
    // Done with reading. The lesson waits for everybody who is here.
    next(room, p) {
      if (lessonView(room.lesson).act)
        throw new Refusal(409, "This step needs a move first.");
      const ready = [...new Set([...room.lesson.ready, p])];
      if (allReady(room, ready)) return turnTo(room, (x) => study(x));
      return change(room, (r) => {
        r.lesson.ready = ready;
      });
    },
    force(room, p) {
      onlyHost(room, p);
      return turnTo(room, (x) => study(x));
    },
    pick(room, p, { choice }) {
      if (p !== hands(room))
        throw new Refusal(409, "Somebody else has the controls.");
      return turnTo(room, (x) => study(x, choice));
    },
    retry(room, p) {
      if (p !== hands(room)) onlyHost(room, p);
      return turnTo(room, retry);
    },
    back(room, p) {
      onlyHost(room, p);
      return turnTo(room, back);
    },
    chapter(room, p, { chapter }) {
      onlyHost(room, p);
      if (!Number.isInteger(chapter) || !CHAPTERS[chapter])
        throw new Refusal(400, "There is no such chapter.");
      return turnTo(room, () => newLesson(chapter));
    },
  };
  const travelBy = (travel) => (room, p, input) => {
    if (!room.session) throw new Refusal(409, "The game has not started.");
    if (input.move !== room.session.revision)
      throw new Refusal(409, "The table changed just now. Look again.");
    const { clock } = room;
    if (clock.paused) throw new Refusal(409, "The table is paused.");
    if (room.seats[p].auto)
      throw new Refusal(
        409,
        "The computer is playing for you. Take your seat back first.",
      );
    if (
      clock.actor === p &&
      expired(clock) &&
      clock.config.expiry !== "overtime"
    )
      throw new Refusal(409, "Your time has run out.");
    return change(room, (r) => {
      r.alert = null; // whoever makes a move knows that it is their turn
      return advance(r, travel, p, input.choice);
    });
  };

  const setClock = (room, config, how) => {
    room.timer = config;
    if (room.clock) room.clock = reconfigure(room.clock, config, how);
  };
  // Each changes the clock and says what happened. None touches the game.
  const TIMER = {
    set(room, input) {
      const config = validateTimer(input.config ?? {});
      if (!timed(config)) return TIMER.stop(room);
      const kept = room.clock?.config.bank && config.bank;
      setClock(room, config);
      return `The host set the clock to ${summary(config)}. This turn starts afresh${kept ? ", and time used from a bank stays used" : ""}.`;
    },
    restart(room) {
      const had = timed(room.clock.config);
      setClock(room, room.clock.last, { refill: true });
      return `The host ${had ? "restarted" : "started"} the clock: ${summary(room.timer)}. Everybody has full time.`;
    },
    stop(room) {
      setClock(room, validateTimer());
      return "The host took the clock away.";
    },
    pause(room) {
      settle(room.clock);
      room.clock.paused = true;
      return "The host paused the table.";
    },
    resume(room) {
      settle(room.clock);
      room.clock.paused = false;
      return "The host resumed the table.";
    },
    add(room, { seconds, seat }) {
      const { clock } = room;
      if (!Number.isInteger(seconds) || seconds < 30 || seconds > 86400)
        throw new RuleError("Add between 30 seconds and a day.");
      if (clock.actor === null || !timed(clock.config))
        throw new RuleError("Nobody is on the clock.");
      if (seat !== undefined && seat !== clock.actor)
        throw new Refusal(409, "Somebody else is on the clock now.");
      addTime(clock, seconds);
      return `The host gave ${room.seats[clock.actor].name} ${span(seconds)} more.`;
    },
  };

  const ACTIONS = {
    move: travelBy(play),
    undo: travelBy(undo),
    redo: travelBy(redo),

    options(room, p, input) {
      onlyHost(room, p);
      onlyLobby(room);
      return change(room, (r) => {
        r.options = cleanOptions(input.options);
      });
    },
    bot(room, p) {
      onlyHost(room, p);
      onlyLobby(room);
      if (room.seats.length >= capacity(room.seats))
        throw new Refusal(409, "The table is full.");
      const taken = room.seats.map((x) => x.name.toLowerCase());
      const name = BOT_NAMES.find((x) => !taken.includes(x.toLowerCase()));
      return change(room, (r) => {
        r.seats.push({ name, bot: true, level: "hard", key: null });
      });
    },
    wakhan(room, p) {
      onlyHost(room, p);
      onlyLobby(room);
      if (wakhanSeat(room.seats) >= 0)
        throw new Refusal(409, "Wakhan is already at this table.");
      if (room.seats.length > 2)
        throw new Refusal(409, "Wakhan plays against one or two others.");
      cleanName(WAKHAN, room.seats);
      return change(room, (r) => {
        r.seats.push({ name: WAKHAN, bot: true, level: "wakhan", key: null });
      });
    },
    /** How well a computer seat plays. */
    level(room, p, { seat, level }) {
      onlyHost(room, p);
      onlyLobby(room);
      if (
        !seatAt(room, seat)?.bot ||
        room.seats[seat].level === "wakhan" ||
        !LEVELS.includes(level)
      )
        throw new Refusal(400, "The computer has no such level.");
      return change(room, (r) => {
        r.seats[seat].level = level;
      });
    },
    /** The host can clear any other seat, and anybody can leave their own. */
    remove(room, p, { seat }) {
      beforeGame(room);
      if (!Number.isInteger(seat) || seat < 1 || seat >= room.seats.length)
        throw new Refusal(400, "Choose another player's seat.");
      if (seat !== p) onlyHost(room, p);
      // Whoever is at the door keeps asking for the same seat.
      for (const [keyHash, who] of doors.get(room.id) ?? [])
        if (who.seat === seat) doors.get(room.id).delete(keyHash);
        else if (who.seat > seat) who.seat--;
      store.unseat(room.id, seat);
      return change(room, (r) => {
        r.seats.splice(seat, 1);
        if (r.lesson) r.lesson.ready = [];
      });
    },
    /** Opens the lesson for the whole table. */
    learn(room, p) {
      onlyHost(room, p);
      onlyLobby(room);
      return change(room, (r) => {
        r.status = "lesson";
        r.taught = true;
        r.lesson = { ...newLesson(), ready: [] };
      });
    },
    lesson(room, p, input) {
      if (room.status !== "lesson")
        throw new Refusal(409, "There is no lesson at this table now.");
      // Several people press at once. A late press must not skip a step.
      if (input.step !== lessonStep(room.lesson)) return room;
      const work = Object.hasOwn(LESSON, input.op) ? LESSON[input.op] : null;
      if (!work) throw new Refusal(400, "The lesson has no such thing.");
      if (room.lesson.done && !["back", "chapter"].includes(input.op))
        return room;
      return work(room, p, input);
    },
    start(room, p) {
      onlyHost(room, p);
      beforeGame(room);
      if (room.seats.length < 2)
        throw new Refusal(409, "Pax Pamir needs at least two players.");
      return change(room, (r) => {
        const names = r.seats.map((x) => x.name);
        const seed = randomBytes(4).readUInt32LE();
        const wakhan = wakhanSeat(r.seats);
        const options = { ...r.options, ...(wakhan >= 0 && { wakhan }) };
        r.session = startSession(createGame(names, options, seed));
        r.status = "playing";
        r.lesson = null;
        r.clock = newClock(r.timer, names.length);
        follow(r.clock, r.session.game);
        return { cut: 0, game: r.session.game };
      });
    },
    timer(room, p, input) {
      onlyHost(room, p);
      const work = Object.hasOwn(TIMER, input.op) ? TIMER[input.op] : null;
      if (!work || (input.op !== "set" && !room.clock))
        throw new Refusal(400, "That is not a clock setting.");
      if (room.status === "over") throw new Refusal(409, "The game is over.");
      return change(room, (r) => {
        const text = work(r, input);
        if (r.clock) notice(r, text, { clock: true, seat: r.clock.actor });
      });
    },
    /**
     * Gives a player who lost their seat a new key, for the host to pass on.
     * The old key stops working and everybody is told, so it is no way to peek.
     */
    relink(room, p, { seat }) {
      onlyHost(room, p);
      if (!seat || (seatAt(room, seat)?.bot ?? true) || !room.session)
        throw new Refusal(409, "There is nobody to replace in that seat.");
      const key = token(24);
      const next = change(room, (r) => {
        r.seats[seat].key = hash(key);
        r.seats[seat].phones = [];
        notice(r, `The host made a new link for ${r.seats[seat].name}'s seat.`);
      });
      return { ...next, granted: { seat, key } };
    },
    /** Answers somebody at the door. A yes ends the seat's old key. */
    admit(room, p, { ask, yes }) {
      const door = doors.get(room.id);
      const [keyHash, who] =
        [...(door ?? [])].find(([, x]) => x.id === ask && !x.refused) ?? [];
      if (!who) throw new Refusal(409, "They are not asking any more.");
      if (!maySeat(room, p, who.seat)) onlyHost(room, p);
      if (yes !== true) {
        who.refused = true;
        tell(room);
        return room;
      }
      return change(room, (r) => {
        door.delete(keyHash);
        r.seats[who.seat].key = keyHash;
        r.seats[who.seat].phones = [];
        notice(r, `${r.seats[who.seat].name} is back, in another browser.`);
      });
    },
    /** Turns alerts on or off for one browser of this player. */
    alerts(room, p, { on, phone }) {
      const clean = cleanPhone(phone ?? {});
      if (!clean)
        throw new Refusal(
          400,
          "Alerts do not work with this browser. Try another one.",
        );
      const all = room.seats[p].phones ?? [];
      const known = all.find((x) => x.endpoint === clean.endpoint);
      const since = known?.since ?? Date.now();
      const phoneNow = { ...clean, since };
      if (on === true ? isDeepStrictEqual(known, phoneNow) : !known)
        return room;
      const rest = all.filter((x) => x !== known);
      const phones = on === true ? [...rest, phoneNow].slice(-PHONES) : rest;
      const seats = room.seats.map((x, q) => (q === p ? { ...x, phones } : x));
      const next = { ...room, seats }; // nothing the others would see
      store.save(next);
      return next;
    },
    /** Lets the computer play a person's seat, or gives the seat back. */
    auto(room, p, { seat, on }) {
      if (seat !== p) onlyHost(room, p);
      if (room.status !== "playing" || (seatAt(room, seat)?.bot ?? true))
        throw new Refusal(409, "There is nobody to replace in that seat.");
      return change(room, (r) => {
        r.seats[seat].auto = on === true;
        const { name } = r.seats[seat];
        notice(
          r,
          on === true
            ? `The computer is playing for ${name}.`
            : `${name} is playing again.`,
        );
      });
    },
    chat(room, p, { text }) {
      if (room.status === "lobby")
        throw new Refusal(409, "Chat opens when the game starts.");
      const words = typeof text === "string" ? text.trim() : "";
      if (!words || words.length > 500)
        throw new Refusal(400, "Write a message of up to 500 letters.");
      store.say(room.id, p, words);
      tell(room);
      return room;
    },
  };

  function invited(id, invite) {
    const room = load(id);
    if (!same(room.invite, hash(invite)))
      throw new Refusal(403, "This invitation link is not complete.");
    return room;
  }
  function remember(request, answer) {
    answered.set(request, answer);
    if (answered.size > 500) answered.delete(answered.keys().next().value);
  }

  stayAwake(0);
  for (const id of store.playing()) {
    try {
      const room = read(id);
      plan(room);
      setBell(room);
    } catch (error) {
      console.error(`Table ${id} could not be resumed.`, error);
    }
  }

  return {
    create({ name, key: wanted }) {
      const key = keyFrom(wanted);
      const known = answered.get(hash(key));
      if (known) return { ...known, room: look(load(known.id), 0) };
      const invite = token(12);
      const room = {
        id: randomBytes(4).toString("hex"),
        invite: hash(invite),
        revision: 0,
        status: "lobby",
        seats: [{ name: cleanName(name), bot: false, key: hash(key) }],
        options: { ...DEFAULT_OPTIONS },
        timer: validateTimer(),
        clock: null,
        notices: [],
        session: null,
        frame: 0,
      };
      store.save(room);
      remember(hash(key), { id: room.id, key, invite });
      return { key, invite, room: look(room, 0) };
    },
    join(id, { name, invite, key: wanted }) {
      const room = invited(id, invite);
      const key = keyFrom(wanted);
      const mine = seatOf(room, hash(key));
      if (mine >= 0) return { key, room: look(room, mine) };
      if (!["lobby", "lesson"].includes(room.status))
        throw new Refusal(409, "This game has already started.");
      if (room.seats.length >= capacity(room.seats))
        throw new Refusal(409, "The table is full.");
      const seat = {
        name: cleanName(name, room.seats),
        bot: false,
        key: hash(key),
      };
      const next = change(room, (r) => {
        r.seats.push(seat);
      });
      return { key, room: look(next, next.seats.length - 1) };
    },
    /** What somebody with the invitation may know before they sit. */
    door(id, { invite }) {
      const room = invited(id, invite);
      const here = seatsHere(room);
      return {
        open:
          ["lobby", "lesson"].includes(room.status) &&
          room.seats.length < capacity(room.seats),
        status: room.status,
        seats: room.seats.map((x, p) => ({
          name: x.name,
          bot: x.bot,
          here: here.includes(p),
        })),
      };
    },
    /**
     * Asks to be let back into a seat. The browser repeats this until it hears
     * "in" or "no", and stops being shown to the others when it does not.
     */
    ask(id, { invite, seat, name, key: wanted }) {
      const room = invited(id, invite);
      const keyHash = hash(keyFrom(wanted));
      if (seatOf(room, keyHash) >= 0) return { answer: "in" };
      if (seatAt(room, seat)?.bot ?? true)
        throw new Refusal(409, "Nobody can be let into that seat.");
      if (!doors.has(id)) doors.set(id, new Map());
      const door = doors.get(id);
      const known = door.get(keyHash);
      if (!known && name !== undefined && name !== room.seats[seat].name)
        throw new Refusal(
          409,
          "The seats have changed. Go back and look again.",
        );
      if (!known && door.size >= SEATS)
        throw new Refusal(429, "Too many people are asking. Wait a minute.");
      const who = known ?? { id: token(6), seat, refused: false };
      clearTimeout(who.timer);
      who.timer = setTimeout(() => {
        door.delete(keyHash);
        tell({ id });
      }, ASK_LASTS);
      who.timer.unref?.();
      door.set(keyHash, who);
      if (!known) tell({ id });
      return { answer: who.refused ? "no" : "wait" };
    },
    look(id, key) {
      const { room, p } = enter(id, key);
      return look(room, p);
    },
    act(id, key, action, input) {
      const { room, p } = enter(id, key);
      if (!Object.hasOwn(ACTIONS, action))
        throw new Refusal(404, "There is no such action.");
      // A browser that got no answer sends the same request again.
      const again =
        typeof input.once === "string" ? `${id}.${p}.${input.once}` : null;
      const known = again && answered.get(again);
      if (known) return { ...look(room, p), ...(known.granted && known) };
      const next = ACTIONS[action](room, p, input);
      const seat = seatOf(next, hash(key));
      if (seat < 0) return { left: true };
      const { granted } = next;
      if (again) remember(again, { granted });
      return { ...look(next, seat), ...(granted && { granted }) };
    },
    replay(id, key) {
      const { room } = enter(id, key);
      return { frames: store.frames(room.id) };
    },
    /**
     * Answers with one seat's view as soon as the table differs from `since`,
     * or with null when nothing happened for a while. `signal` ends the wait.
     */
    async wait(id, key, since, signal, { hidden = false } = {}) {
      enter(id, key);
      const depart = arrive(id, hash(key), hidden);
      try {
        if (since === stamp(id)) {
          let wake;
          const changed = new Promise((done) => (wake = done));
          const timer = setTimeout(wake, LONGEST_POLL);
          if (!waiting.has(id)) waiting.set(id, new Set());
          waiting.get(id).add(wake);
          signal.addEventListener("abort", wake);
          await changed;
          clearTimeout(timer);
          waiting.get(id)?.delete(wake);
          if (!waiting.get(id)?.size) waiting.delete(id);
        }
        if (signal.aborted || since === stamp(id)) return null;
        const { room, p } = enter(id, key);
        return look(room, p);
      } finally {
        depart();
      }
    },
    /** Shows everybody the table again, for when the address changed. */
    refresh() {
      for (const id of [...waiting.keys()]) tell({ id });
    },
    next,
    alertKey: push.key,
    /** Sends an alert to one browser now, and says how that went. */
    async testAlert(id, key, { endpoint }) {
      const { room, p } = enter(id, key);
      // Its own tag, or the open table would put it away at once.
      const test = { title: "Alerts work", tag: "test" };
      return { result: await alertSeat(room, p, test, `${endpoint}`) };
    },
    close() {
      clearInterval(heartbeat);
      if (!alwaysOn) store.stayAwake(Date.now());
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
      for (const { timer } of bells.values()) clearTimeout(timer);
      for (const list of present.values())
        for (const { timer } of list.values()) clearTimeout(timer);
      present.clear();
      for (const door of doors.values())
        for (const { timer } of door.values()) clearTimeout(timer);
    },
  };
}
