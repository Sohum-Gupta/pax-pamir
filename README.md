# Pax Pamir

A fan-made digital version of Pax Pamir: Second Edition, to play at home with
friends. Non-commercial, and not affiliated with or endorsed by the publisher.
See [CREDITS.md](CREDITS.md) for the designers, sources and licenses.

Two to five players, each on their own device, on one shared device, or against
the computer. All 100 court cards and all 16 events work, and so does Wakhan, the
automated opponent from the rulebook, for one or two players.

```sh
npm start                 # the table, at http://localhost:3000
npm test                  # every card, every ruling, random games, the server
npm run test:browser -- chrome   # whole games in a real browser, or firefox, safari
npm run simulate -- 100   # 100 random games for each player count
npm run duel -- hard medium 60 3 # how often one computer player beats others
npm run train             # let the hard computer player practise again
```

It needs Node 22.13 or newer, a current browser, and has no dependencies.

## Learning the game

**Learn to play** on the start screen is a lesson in nine short chapters, played
on the real table with the real rules. For a group, open a table and choose
**Learn together**: everybody follows the same lesson on their own screen, takes
turns at the controls, and moves on once all have read a step. A first game after
that has a coach, who explains each new thing when it happens. Every player can
switch their own coach on or off in the menu.

| File             | What it does                                                  |
| ---------------- | ------------------------------------------------------------- |
| `game/lesson.js` | The chapters: positions, words and the moves each step allows |
| `web/lesson.js`  | The lesson's prompt bar, chapter list and highlights          |
| `web/coach.js`   | What the coach says in a real game, from the seat's own view  |

## Playing online

Open a table, send the invitation link, and start once everybody is there. A
table has a chat, optional turn clocks (a limit per turn, a time bank, or both), undo and redo, and a replay of the whole
game. Games are saved after every move, so a closed browser or a restarted
server loses nothing. If somebody has to go, the computer can play their seat.

**As a Mac app:** see [the Mac app](#the-mac-app). It hosts for friends too.

**From a Mac without the app, free and without any account:** double-click
`Play Pax Pamir.command`. It gets what it needs on the first run (Node.js if
missing, and Cloudflare's tunnel program), then opens the table in the browser.
Invitation links work from anywhere while that window stays open. The address
comes from a [Cloudflare quick tunnel](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/),
which promises no uptime and changes every time, so players of an unfinished
game open the table's link again (Menu, Players), choose their seat, and somebody
at the table lets them in.
Tables are kept in `~/Library/Application Support/Pax Pamir`. A copy
made with `git clone` updates itself at every start.

On other systems, install Node.js and `cloudflared` and run
`node scripts/play.js`. With `--home` it stays on your own Wi-Fi.

**On Cloudflare, always on and free:** the free plan of Cloudflare Workers needs
no card and never sends a bill: at a daily limit the game would stop until
midnight UTC. In the Cloudflare dashboard, open Workers & Pages, create an
application from this GitHub repository, and keep the suggested settings. Every
change to `main` is then published by itself. Without GitHub, run
`npx wrangler login` and `npx wrangler deploy` here. `npm run test:cloud` tries
it all on this computer.

**On any host that runs containers:** deploy this folder; the `Dockerfile`
is found by itself. From a copy without GitHub, use `railway init` and
`railway up`.

1. Attach a volume at `/data`. Without it, every update erases the games.
2. Set the health check path to `/api/health`.
3. Generate a public domain. The port comes from `PORT`.
4. Keep one replica: the live connections and the SQLite file belong to one
   process.

| Variable   | Default | Meaning                    |
| ---------- | ------- | -------------------------- |
| `PORT`     | `3000`  | Where the server listens   |
| `DATA_DIR` | `var/`  | Where the tables are saved |

There are no accounts. A seat is a secret key kept in the player's browser, and
"Play on another device" in the menu gives a link that carries it. The server
stores only a hash of each key, and sends each seat only what it may see. The
saved file does hold every hand and the deck, so keep it private.

**Alerts** in the menu or before the game turns on a notification for when the
table waits for you and you are not looking at it, also with the game closed.
Each browser turns them on for itself. On an iPhone or iPad, that takes adding
the game to the Home Screen first, and the window says how. Alerts come through
the browser maker's own free service, encrypted, and name only the players. The
server makes its own signing key on first use and keeps it with the saved
tables. They need an `https` address, so not plain Wi-Fi, and the Mac app shows
its mark in the Dock instead.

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

`mac/build.sh` puts Pax Pamir in `~/Applications`: the same table in a window of
its own. It needs Apple's free command line tools (`xcode-select --install`).
The app hosts the game while it is open, so invitation links work from anywhere,
and it updates itself at every start from its own clone in
`~/Library/Application Support/Pax Pamir/game`. An update to the app itself
shows the next time it opens. Saved tables stay where they were.

- **Table, Join with a Link** opens a friend's table, or an always-on server.
- **Table, Bring Tables from Browser** copies the seats, the unfinished game and
  the lesson that your browser holds from playing without the app.
- The Dock icon shows a mark when it is your turn and you are elsewhere.

The app is signed only for the Mac that made it. To send it to somebody else
without a warning would take a paid Apple developer account. Friends need
no app, only a browser.

| File              | What it does                                              |
| ----------------- | --------------------------------------------------------- |
| `mac/main.swift`  | The window, its menus, and running the host               |
| `mac/build.sh`    | Makes, updates and checks the app                         |
| `mac/check.swift` | What `mac/build.sh --check` tries in a copy of the app    |
| `scripts/play.js` | The host. `talkToApp` describes how the app listens to it |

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
