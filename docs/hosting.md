# Hosting Pax Pamir

To play on **one device**, alone or passing it around, you need no server: use
the [browser version](https://sohum-gupta.github.io/pax-pamir/). This page is for
playing with friends **on their own devices**. One person hosts, and the others
only open a link.

| Way                                              | Good for                         | Costs                       | Online while                |
| ------------------------------------------------ | -------------------------------- | --------------------------- | --------------------------- |
| [Your computer](#from-your-computer)             | A game night                     | Nothing, no account         | Your computer runs it       |
| [The Mac app](#as-a-mac-app)                     | The same, in a window of its own | Nothing, no account         | The app is open             |
| [Cloudflare](#on-cloudflare-always-on)           | Games over days, a fixed address | Free plan, needs an account | Always, within daily limits |
| [A container](#on-any-host-that-runs-containers) | Your own server or a paid host   | Depends on the host         | Always                      |

## From your computer

You need [Node.js](https://nodejs.org/) 22.13 or newer. Check with `node --version`.
Get the game with git, or with **Code, Download ZIP** on GitHub and unpack it:

```sh
git clone https://github.com/Sohum-Gupta/pax-pamir.git
cd pax-pamir
```

### Friends in the same house

```sh
node scripts/play.js --home
```

Open `http://localhost:3000`, open a table and send its invitation link. It works
on the same Wi-Fi. If a device can't reach it, your computer's firewall is probably
blocking Node.js.

(`npm start` runs the plain server. It is meant for one device and for a server
with an address of its own: its invitation links use whatever address you opened
the page with, so a link made at `localhost` works on no other device.)

### Friends anywhere

1. Install `cloudflared`, Cloudflare's free tunnel program. On a Mac the game gets
   it by itself. On Windows, run `winget install --id Cloudflare.cloudflared`. On
   Linux, see [Cloudflare's downloads](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/).
2. Run `node scripts/play.js`, wait for "Pax Pamir is running", and open
   `http://localhost:3000`.
3. Open a table and send your friends its invitation link. It works for as long
   as that window stays open and the computer is awake.

**On a Mac, without typing:** double-click `Play Pax Pamir.command`. It gets
Node.js too if that is missing. If you downloaded the ZIP, macOS blocks the file
the first time: open System Settings, Privacy & Security, scroll down and choose
**Open Anyway**. A copy made with `git clone` is not blocked, and this file
updates it at every start.

The address is a [Cloudflare quick tunnel](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/),
which promises no uptime and changes at every start. To go on with an unfinished
game another day, send the table's link again (Menu, Players). Everybody opens
it, chooses their seat, and somebody at the table lets them in. Only the host can
hand over the host's own seat, unless the host is away.

## As a Mac app

```sh
xcode-select --install   # Apple's free command line tools, if you lack them
git clone https://github.com/Sohum-Gupta/pax-pamir.git
pax-pamir/mac/build.sh
```

This puts Pax Pamir in the `Applications` folder of your home folder: the same
table in a window of its own. It hosts while it is open, so invitation links work
from anywhere. It updates itself at every start from the repository you cloned,
through its own copy in `~/Library/Application Support/Pax Pamir/game`. An update
to the app itself shows the next time it opens.

- **Table, Join with a Link** opens a friend's table, or an always-on server.
- **Table, Bring Tables from Browser** copies the seats, the unfinished game and
  the lesson that your browser holds from playing without the app.
- The Dock icon shows a mark when it is your turn and you are elsewhere.

The app is signed only for the Mac that made it, so each person builds their own.
Friends need no app, only a browser.

## On Cloudflare, always on

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/Sohum-Gupta/pax-pamir)

The button copies this repository to your own GitHub or GitLab account and
publishes it to your own Cloudflare account. Keep the suggested settings. The
address ends in `workers.dev`, contains the name of your Cloudflare account's
subdomain, and can be changed in the dashboard.

The free plan needs no card and never sends a bill: at a daily limit the game
stops until midnight UTC. Your copy does not follow this repository. To get
updates, [fork](https://github.com/Sohum-Gupta/pax-pamir/fork) it instead, then in
the Cloudflare dashboard open Workers & Pages and create an application from your
fork. From then on, **Sync fork** on GitHub also publishes the update.

From a terminal, with no GitHub account:

```sh
npx wrangler login
npx wrangler deploy
```

`npx wrangler dev` tries it on your own computer first.

## On any host that runs containers

```sh
docker build -t pax-pamir .
docker run -d --name pax-pamir --restart unless-stopped \
  -p 3000:3000 -v pax-pamir:/data pax-pamir
```

The table is then at `http://localhost:3000`. On a hosting service, point it at
your copy of this repository, and it finds the `Dockerfile` by itself. Then:

1. Attach a volume at `/data`. Without it, every update erases the games.
2. Set the health check path to `/api/health`.
3. Give it a public `https` address. Alerts need `https`.
4. Keep one replica: the live connections and the saved tables belong to one
   process.

## Settings

| Variable   | Default                                                                                                                                    | Meaning                    |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------- |
| `PORT`     | `3000`                                                                                                                                     | Where the server listens   |
| `DATA_DIR` | `npm start`: `var/` here. `scripts/play.js`: `~/Library/Application Support/Pax Pamir` on a Mac, `~/.pax-pamir` elsewhere. Docker: `/data` | Where the tables are saved |

## Good to know

- **Saved games:** every move is saved, so a closed browser or a restart loses
  nothing. The file `pax-pamir.sqlite` holds every hand and the deck, so keep it
  private.
- **Seats:** there are no accounts. A seat is a secret key in the player's
  browser, and **Play on another device** in the menu gives a link that carries
  it. Whoever has that link can play the seat.
- **Who can play:** anybody who has your server's address can open tables on it.
  There is no password, so share it only with people you know.
- **Alerts** tell you that the table waits for you, also with the game closed.
  Each browser turns them on for itself, in the menu or before the game. They
  need an `https` address, so not plain Wi-Fi. On an iPhone or iPad, add the game
  to the Home Screen first. They come through the browser maker's own free
  service, encrypted, and name only the players.

## If something goes wrong

| What you see                         | What to do                                                               |
| ------------------------------------ | ------------------------------------------------------------------------ |
| `bad option` or `node:sqlite` errors | Node.js is too old. Install 22.13 or newer                               |
| "Port 3000 is taken"                 | Close the other program, or pick another port with the `PORT` variable   |
| "cloudflared is not installed"       | Install it as above. Until then the link works only on your Wi-Fi        |
| Friends say the link stopped working | The tunnel got a new address. Send the table's link again: Menu, Players |
| No choice to play online             | The page can't reach its server. Reload the page                         |
