# How it works

Everything is plain JavaScript modules, with no packages and no build step.
`game/` knows the rules and nothing about screens. `web/` shows a position and
sends back the player's choice. `server/` keeps online tables and tells every
browser what is new. The same `game/` code runs in the browser and on the server.

## Using the engine

```js
import { createGame } from "./game/engine.js";
import { startSession, play, undo } from "./game/history.js";
import { viewFor } from "./game/view.js";

let session = startSession(createGame(["Ana", "Ben", "Cy"]));
const view = viewFor(session.game, 0); // all that seat 0 may see
// Seat 0's view.decision is { actor, type, title, choices: [{ id, label, ... }] }.
session = play(session, view.decision.actor, "loyalty:afghan");
session = undo(session, 0); // refused once another player can act
```

A client only ever sends back the `id` of a choice it was offered. Send clients
`viewFor`, never the game itself, which holds the deck and every hand.

| File                 | What it does                                             |
| -------------------- | -------------------------------------------------------- |
| `game/engine.js`     | Setup, turns and actions, as a stack of unfinished tasks |
| `game/state.js`      | Questions about a position: rulers, prices, influence    |
| `game/abilities.js`  | One entry for each court card with a special ability     |
| `game/events.js`     | One entry for each event                                 |
| `game/view.js`       | What each seat may see                                   |
| `game/history.js`    | Undo, redo and saving                                    |
| `game/invariants.js` | Checks after every move that nothing appears or vanishes |
| `data/cards.json`    | Card data, and the checks each card must pass            |
| `data/cards.js`      | The same for the page, made by `scripts/pack-cards.js`   |

## The table

`web/` is plain HTML, CSS and JavaScript with no build step. It shows only what
`viewFor` allows for the seat on screen.

| File             | What it does                                                     |
| ---------------- | ---------------------------------------------------------------- |
| `web/app.js`     | The game loop, the prompt, computer seats and dialogs            |
| `web/targets.js` | Matches each choice from the engine to something to click        |
| `web/board.js`   | The map and its pieces                                           |
| `web/panels.js`  | Rivals, coalitions, market, court and hand                       |
| `web/motion.js`  | Cards and coins in flight, the turn ribbon, the winner's petals  |
| `web/sound.js`   | Music and sound effects, and which move makes which sound        |
| `web/sound/`     | The recordings, made by `scripts/sound/` (see the credits)       |
| `web/crops.js`   | Where the figure starts on each card, for the small tiles        |
| `web/shapes.js`  | Click areas of the regions and borders                           |
| `web/art/`       | Board, cards and pieces, under CC BY-NC-SA 4.0 (see the credits) |

## The lesson and the coach

| File             | What it does                                                  |
| ---------------- | ------------------------------------------------------------- |
| `game/lesson.js` | The chapters: positions, words and the moves each step allows |
| `web/lesson.js`  | The lesson's prompt bar, chapter list and highlights          |
| `web/coach.js`   | What the coach says in a real game, from the seat's own view  |

## The server

There are no accounts. A seat is a secret key kept in the player's browser. The
server stores only a hash of each key, and sends each seat only what it may see.
`server/rooms.js` and `server/api.js` are the same on every kind of host. Only
the files that start them and save the tables differ.

| File              | What it does                                          |
| ----------------- | ----------------------------------------------------- |
| `server/app.js`   | The web server for a computer                         |
| `server/rooms.js` | Seats, moves, computer seats and what the host may do |
| `server/api.js`   | The JSON API, shared by every kind of host            |
| `cloud/worker.js` | The game on Cloudflare                                |
| `server/push.js`  | Encrypts, signs and sends turn alerts                 |
| `server/clock.js` | Turn limits, time banks and running out of time       |
| `server/store.js` | Saved tables, chat and replays, in SQLite             |
| `scripts/play.js` | Hosts from this computer, with a public address       |
| `web/net.js`      | The browser's live connection, and the seats it holds |
| `web/door.js`     | Joining by link, and getting back into a lost seat    |
| `web/alerts.js`   | Turning alerts on and off in this browser             |
| `web/sw.js`       | Shows alerts while the game is closed                 |
| `web/online.js`   | Lobby, clock, chat, replay and players screens        |

## The computer players

There are three levels, and online the host picks one for each computer. All of them know only
what their seat may know. The hard one remembers which cards everybody bought,
as any attentive player can, since cards are bought face up.

| Level  | How it plays                                                                        |
| ------ | ----------------------------------------------------------------------------------- |
| Easy   | Takes the best-looking action, one at a time                                        |
| Medium | Plans its whole turn, but not what the others do next                               |
| Hard   | Tries its best turns against likely answers of its rivals, and bargains over bribes |

| File               | What it does                                                  |
| ------------------ | ------------------------------------------------------------- |
| `game/policy.js`   | The way in, `pickMove(game)`, and the easy and medium players |
| `game/planner.js`  | The hard player: whole turns, rivals' answers and bribes      |
| `game/value.js`    | How good a position is, with weights learned from practice    |
| `game/guess.js`    | What a seat can work out about hidden cards                   |
| `scripts/train.js` | Practice games, and fitting those weights to their results    |
| `scripts/duel.js`  | Measures one level against another, and how long it thinks    |

## Wakhan

Wakhan is the publisher's own opponent for solo and two-player games, designed
by Richard Wilkins. She follows a deck of 24 cards instead of planning, is loyal
to all three coalitions at once, and takes the first turn. On one device, choose
**You against Wakhan** or give her any seat. Online, the host adds her in the
lobby. She plays against one or two others, who may be computer players. Her
panel lists what her card tells her to try, and a tap on it shows the whole card.

| File             | What it does                                                  |
| ---------------- | ------------------------------------------------------------- |
| `data/wakhan.js` | Her 24 cards                                                  |
| `game/wakhan.js` | What she does next, and her answers to the engine's questions |

On her turn the engine offers exactly one choice at a time, so she needs no
special treatment anywhere else: `pickMove` returns it, whatever the level.

Where her rules leave something open, we decided:

- "Left" is the next player clockwise, for the red arrow too.
- She moves armies only. An army that has moved stays put for the rest of that
  action. She compares her armies with all tribes at the destination, as long as
  a rival has one there.
- In battle she removes only what belongs to rivals: their tribes, and blocks of
  the coalitions they serve.
- She taxes one player until nothing is left to take, then the next.
- "Net the most rupees" has to be more than none. Leverage counts if she can pay
  the bribe to play the card.
- She answers Rumor and Other Persuasive Methods with the player the red arrow
  means, Pashtunwali Values with the suit that is already favored, and Rebuke
  with the first region on her card where a rival has tribes or armies.
- Nobody can offer her less than the full bribe.

## The Mac app

Installing and using it is in [hosting](hosting.md#as-a-mac-app).

| File              | What it does                                              |
| ----------------- | --------------------------------------------------------- |
| `mac/main.swift`  | The window, its menus, and running the host               |
| `mac/build.sh`    | Makes, updates and checks the app                         |
| `mac/check.swift` | What `mac/build.sh --check` tries in a copy of the app    |
| `scripts/play.js` | The host. `talkToApp` describes how the app listens to it |

## Options

`createGame(names, options, seed)` takes these. The first value is the default.

| Option                  | Values               | Meaning                                                                                                                                   |
| ----------------------- | -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `openHands`             | `false`, `true`      | Show every hand to every player                                                                                                           |
| `spyTrack`              | `rulebook`, `online` | How courts join for spies with 3 or more players: as the rulebook's Move example draws it, or as Rally the Troops and Board Game Arena do |
| `wakhan`                | none, or a seat      | Which seat, counted from 0, Wakhan takes. For 2 or 3 seats                                                                                |
| `claimTaxesEmptyCourts` | `false`, `true`      | Let Claim of Ancient Lineage tax a player with no court cards                                                                             |

## Rulings the rulebook leaves open

- Pieces removed in one battle leave together. Overthrows and Safe Houses are
  settled once the attacker has finished.
- After a bribe offer is refused, only a higher offer can be made for the same
  thing that turn.
- Infrastructure needs at least one paid block, and its extra block is not
  optional.
- An ability due to be used later is lost if its card leaves the court first.
- Rumor names another player, not yourself.
- A piece reused from the board counts as placed this turn, like any other.

## Tests and tools

```sh
npm test                         # every card, every ruling, random games, the server
npm run test:browser -- chrome   # whole games in a real browser, or firefox, safari
npm run test:cloud               # the Cloudflare version, on this computer
npm run simulate -- 100          # 100 random games for each player count
npm run duel -- hard medium 60 3 # how often one computer player beats others
npm run train                    # let the hard computer player practise again
```

`npm test` needs nothing but Node.js, but two of its tests need a Mac or Linux. The browser tests need that browser and its
driver (such as `chromedriver`), and the Cloudflare ones download Cloudflare's
tool. [card-tests.md](card-tests.md) lists what each card's test covers.

Two tests keep the rules honest. `tests/reference.js` is the whole game written a
second time from the rulebook, and is played beside the engine. The checks in
`game/invariants.js` run after every move.
