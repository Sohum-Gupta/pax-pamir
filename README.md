# Pax Pamir

A free, fan-made digital table for
[Pax Pamir: Second Edition](https://wehrlegig.com/products/pax-pamir-second-edition), the board game
by Cole Wehrle about Afghanistan in the 1820s. Three foreign and local coalitions
fight over the country, and you back whichever suits you, for as long as it
suits you.

### [Play now in your browser](https://sohum-gupta.github.io/pax-pamir/)

Nothing to install and no account. That version is for one device: learn the
game, play against the computer, or pass the screen around. To play with friends
on their own devices, [host a table](#play-with-friends).

![The table in the middle of a game: the map, the market of cards, two rivals along the top, and your own court and hand at the bottom](docs/images/table.webp)

- **Two to five players**, on their own devices, on one shared device, or against
  the computer (easy, medium or hard).
- **The whole game:** all 100 court cards, all 16 events, and Wakhan, the
  rulebook's automated opponent, for one or two players.
- **Made for learning it:** a lesson in nine short chapters on the real table, for
  one person or for a group together, then a coach for your first game.
- **Made for game nights:** invitation links, saved games, undo, chat, turn
  clocks, turn alerts, and a replay of the whole game.

![The first step of the lesson, which explains the game on the real table](docs/images/lesson.webp)

## Play with friends

One person hosts, and everybody else only opens a link. You need
[Node.js](https://nodejs.org/) 22.13 or newer, and nothing else:

```sh
git clone https://github.com/Sohum-Gupta/pax-pamir.git
cd pax-pamir
npm start
```

Open http://localhost:3000, choose **Open a table**, and send the link. This works
for devices on your own Wi-Fi. For friends elsewhere, choose one of these, all
free:

- **From your computer:** `node scripts/play.js` gives you a link that works from
  anywhere while it runs. On a Mac, double-click `Play Pax Pamir.command`.
- **As a Mac app** that does the same in a window of its own.
- **Always on,** in your own Cloudflare account:

  [![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/Sohum-Gupta/pax-pamir)

There is a `Dockerfile` for any other host too. The steps for each way, and what to
do when something goes wrong, are in **[Hosting Pax Pamir](docs/hosting.md)**.

## Look inside

Plain JavaScript, with no packages to install and no build step. Change a file,
reload the page, and run `npm test`.

| Folder     | What is in it                                                    |
| ---------- | ---------------------------------------------------------------- |
| `game/`    | The rules, the computer players and the lesson. Knows no screens |
| `data/`    | The cards                                                        |
| `web/`     | The table you see: pages, art and sound                          |
| `server/`  | Online tables, for your computer or a container                  |
| `cloud/`   | The same, for Cloudflare                                         |
| `mac/`     | The Mac app                                                      |
| `scripts/` | Hosting from your computer, tests in browsers, practice games    |
| `tests/`   | Every card, every ruling, random games, and the server           |

[How it works](docs/how-it-works.md) explains the engine, the computer players, the
house rules, and what we decided where the rulebook leaves something open.

## Credits and license

Pax Pamir: Second Edition is designed by Cole Wehrle and published by
[Wehrlegig Games](https://wehrlegig.com/). This is a non-commercial fan project,
not affiliated with or endorsed by them. If you like it, buy the real thing.

The code is under the [MIT license](LICENSE). The art, card text and map are under
[CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/): share and
change them with credit and under the same license, but **never commercially**.
That covers any copy of this game you host. [CREDITS.md](CREDITS.md) has every
source.
