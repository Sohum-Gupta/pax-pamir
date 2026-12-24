// Online tables: who sits where, whose move it is, and what each may do.
//
// Every change goes through `change`, which works on a copy, saves it, and only
// then shows it to the players. A failed change leaves the table as it was.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { DEFAULT_OPTIONS, RuleError, createGame } from "../game/engine.js";
import { canTravel, play, redo, startSession, undo } from "../game/history.js";
import {
  CHAPTERS,
  advance as study,
  back,
  lessonStep,
  newLesson,
  retry,
} from "../game/lesson.js";
import { pickMove } from "../game/policy.js";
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

const SEATS = 5;
const BOT_NAMES = ["Maya", "Tom", "Leila", "Omar", "Zara"];
const LONGEST_POLL = 25_000; // hosts drop connections that stay silent
const AWAY_AFTER = 5000;
const HEARTBEAT = 10_000;
const NAP = 3 * HEARTBEAT; // a longer silence means the computer was asleep
const LONGEST_WAIT = 2 ** 31 - 1; // of setTimeout

export class Refusal extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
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
    alwaysOn = false, // whether clocks run on while this program does not
    wakeAt = null, // told when the server next has something to do by itself
  } = {},
) {
  const waiting = new Map(); // table id -> Set of functions to call on a change
  const present = new Map(); // table id -> Map of key hash to { lines, timer }
  const changes = new Map(); // table id -> how often it changed
  const boot = token(6); // so that no count survives a restart
  const timers = new Map(); // table id -> what the server does next there
  const due = new Map(); // table id -> when that is

  // ---------------------------------------------------------------- Reading

  function load(id) {
    stayAwake();
    return read(id);
  }
  function read(id) {
    const room = typeof id === "string" ? store.load(id) : null;
    if (!room)
      throw new Refusal(404, "This table does not exist on this server.");
    return room.clock?.empty ? room : { ...room, clock: clockOf(room) };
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
    if (p < 0) throw new Refusal(403, "You do not have a seat at this table.");
    return { room, p };
  }

  /** Everything seat `p` is shown. */
  function look(room, p) {
    const here = [...(present.get(room.id)?.keys() ?? [])].map((x) =>
      seatOf(room, x),
    );
    const { session } = room;
    return {
      id: room.id,
      revision: room.revision,
      stamp: stamp(room.id),
      address: address(),
      opening: opening(), // the address is on its way
      status: room.status,
      me: p,
      host: p === 0,
      options: room.options,
      lesson: room.lesson ? { ...room.lesson, hands: hands(room) } : null,
      taught: !!room.taught,
      seats: room.seats.map((x, q) => ({
        name: x.name,
        bot: x.bot,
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
    const here = [...(present.get(room.id)?.keys() ?? [])].map((x) =>
      seatOf(room, x),
    );
    const now = people.filter((p) => here.includes(p));
    return now.length ? now : people;
  }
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
  /** Counts a browser as here while it waits, and a little after. */
  function arrive(id, keyHash) {
    if (!present.has(id)) present.set(id, new Map());
    const list = present.get(id);
    const known = list.get(keyHash);
    const entry = known ?? { lines: 0, timer: null };
    clearTimeout(entry.timer);
    entry.lines++;
    list.set(keyHash, entry);
    if (!known) tell({ id });
    return function depart() {
      if (--entry.lines) return;
      entry.timer = setTimeout(() => {
        list.delete(keyHash);
        if (!list.size) present.delete(id);
        tell({ id });
      }, AWAY_AFTER);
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
    store.save(next, frame);
    plan(next);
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
  /** When the server next moves by itself, or null. */
  const next = () => (due.size ? Math.min(...due.values()) : null);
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
        const frame = advance(r, play, clock.actor, pickMove(r.session.game));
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

  // ---------------------------------------------------------------- Actions

  const onlyHost = (p) => {
    if (p !== 0) throw new Refusal(403, "Only the host can do that.");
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
      const ready = [...new Set([...room.lesson.ready, p])];
      if (pupils(room).every((q) => ready.includes(q)))
        return turnTo(room, (x) => study(x));
      return change(room, (r) => {
        r.lesson.ready = ready;
      });
    },
    force(room, p) {
      onlyHost(p);
      return turnTo(room, (x) => study(x));
    },
    pick(room, p, { choice }) {
      if (p !== hands(room))
        throw new Refusal(409, "Somebody else has the controls.");
      return turnTo(room, (x) => study(x, choice));
    },
    retry(room, p) {
      if (p !== hands(room)) onlyHost(p);
      return turnTo(room, retry);
    },
    back(room, p) {
      onlyHost(p);
      return turnTo(room, back);
    },
    chapter(room, p, { chapter }) {
      onlyHost(p);
      if (!Number.isInteger(chapter) || !CHAPTERS[chapter])
        throw new Refusal(400, "There is no such chapter.");
      return turnTo(room, () => newLesson(chapter));
    },
  };
  const travelBy = (travel) => (room, p, input) => {
    if (room.status === "lobby")
      throw new Refusal(409, "The game has not started.");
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
    return change(room, (r) => advance(r, travel, p, input.choice));
  };

  const setClock = (room, config, how) => {
    room.timer = config;
    if (room.clock) room.clock = reconfigure(room.clock, config, how);
  };
  // Each changes the clock and says what happened. None touches the game.
  const TIMER = {
    set(room, input) {
      const config = validateTimer(input.config);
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
      onlyHost(p);
      onlyLobby(room);
      return change(room, (r) => {
        r.options = cleanOptions(input.options);
      });
    },
    bot(room, p) {
      onlyHost(p);
      onlyLobby(room);
      if (room.seats.length >= SEATS)
        throw new Refusal(409, "The table is full.");
      const taken = room.seats.map((x) => x.name.toLowerCase());
      const name = BOT_NAMES.find((x) => !taken.includes(x.toLowerCase()));
      return change(room, (r) => {
        r.seats.push({ name, bot: true, key: null });
      });
    },
    /** The host can clear any other seat, and anybody can leave their own. */
    remove(room, p, { seat }) {
      beforeGame(room);
      if (!Number.isInteger(seat) || seat < 1 || seat >= room.seats.length)
        throw new Refusal(400, "Choose another player's seat.");
      if (seat !== p) onlyHost(p);
      return change(room, (r) => {
        r.seats.splice(seat, 1);
        if (r.lesson) r.lesson.ready = [];
      });
    },
    /** Opens the lesson for the whole table. */
    learn(room, p) {
      onlyHost(p);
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
      onlyHost(p);
      beforeGame(room);
      if (room.seats.length < 2)
        throw new Refusal(409, "Pax Pamir needs at least two players.");
      return change(room, (r) => {
        const names = r.seats.map((x) => x.name);
        const seed = randomBytes(4).readUInt32LE();
        r.session = startSession(createGame(names, r.options, seed));
        r.status = "playing";
        r.lesson = null;
        r.clock = newClock(r.timer, names.length);
        follow(r.clock, r.session.game);
        return { cut: 0, game: r.session.game };
      });
    },
    timer(room, p, input) {
      onlyHost(p);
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
      onlyHost(p);
      if (!seat || !room.seats[seat] || room.seats[seat].bot || !room.session)
        throw new Refusal(409, "There is nobody to replace in that seat.");
      const key = token(24);
      const next = change(room, (r) => {
        r.seats[seat].key = hash(key);
        notice(r, `The host made a new link for ${r.seats[seat].name}'s seat.`);
      });
      return { ...next, granted: { seat, key } };
    },
    /** Lets the computer play a person's seat, or gives the seat back. */
    auto(room, p, { seat, on }) {
      if (seat !== p) onlyHost(p);
      if (
        room.status !== "playing" ||
        !room.seats[seat] ||
        room.seats[seat].bot
      )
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

  stayAwake(0);
  for (const id of store.playing()) {
    try {
      plan(read(id));
    } catch (error) {
      console.error(`Table ${id} could not be resumed.`, error);
    }
  }

  return {
    create({ name }) {
      const invite = token(12);
      const key = token(24);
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
      return { key, invite, room: look(room, 0) };
    },
    join(id, { name, invite }) {
      const room = load(id);
      if (!same(room.invite, hash(invite)))
        throw new Refusal(403, "This invitation link is not complete.");
      if (!["lobby", "lesson"].includes(room.status))
        throw new Refusal(409, "This game has already started.");
      if (room.seats.length >= SEATS)
        throw new Refusal(409, "The table is full.");
      const key = token(24);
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
    look(id, key) {
      const { room, p } = enter(id, key);
      return look(room, p);
    },
    act(id, key, action, input) {
      const { room, p } = enter(id, key);
      if (!Object.hasOwn(ACTIONS, action))
        throw new Refusal(404, "There is no such action.");
      const next = ACTIONS[action](room, p, input);
      const seat = seatOf(next, hash(key));
      if (seat < 0) return { left: true };
      const { granted } = next;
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
    async wait(id, key, since, signal) {
      enter(id, key);
      const depart = arrive(id, hash(key));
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
    close() {
      clearInterval(heartbeat);
      if (!alwaysOn) store.stayAwake(Date.now());
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
      for (const list of present.values())
        for (const { timer } of list.values()) clearTimeout(timer);
      present.clear();
    },
  };
}
