// The line to the server: requests, waiting for news of one table, and the seats
// this browser holds. Phones lose their line all the time, so a request that got
// no answer is sent again. It carries a mark, and the server acts on it once.
const base = new URL("../api/", document.baseURI);
const SEATS = "pax-pamir-seats";
const PATIENCE = 14_000; // the server answers within 10 seconds
const TRIES = [600, 1500, 3000, 5000]; // pauses between them

const pause = (ms) => new Promise((done) => setTimeout(done, ms));
/** A new key for a seat, or a mark for a request. */
export const newKey = () =>
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24))))
    .replaceAll("+", "-")
    .replaceAll("/", "_");

/** A signal that ends a request after `ms`, or when `other` does. */
function patience(ms, other) {
  const mine = new AbortController();
  const end = () => mine.abort();
  setTimeout(end, ms);
  other?.addEventListener("abort", end, { once: true });
  return mine.signal;
}
/** One request. An error has the server's status, or 0 if it never answered. */
async function once(path, { key, body, signal }) {
  let response;
  let data = null;
  try {
    response = await fetch(new URL(path, base), {
      method: body ? "POST" : "GET",
      headers: {
        ...(body && { "content-type": "application/json" }),
        ...(key && { authorization: `Bearer ${key}` }),
      },
      body: body && JSON.stringify(body),
      signal,
      priority: "high", // before pictures and sounds
    });
    data = await response.json();
  } catch {
    // No answer, or not one from our server. Handled below.
  }
  if (response?.ok && data) return data;
  throw Object.assign(
    new Error(data?.error ?? "The server did not answer. Try again shortly."),
    { status: data?.error ? response.status : 0, web: response?.status ?? 0 },
  );
}
/** A request that is repeated until it gets through or `TRIES` runs out. */
export async function api(path, { key, body } = {}) {
  const marked = body && { once: newKey(), ...body };
  for (let i = 0; ; i++) {
    try {
      // Most answers take a moment. Pictures can hold one up on a slow line.
      const signal = patience(i ? 10_000 : 8000);
      return await once(path, { key, body: marked, signal });
    } catch (error) {
      if (error.status || i === TRIES.length) throw error;
      await pause(TRIES[i]);
    }
  }
}
/**
 * Whether this page comes from a server that hosts online tables. When the
 * address says so, this keeps `trying` for longer.
 */
export async function hosted(trying) {
  for (const wait of [0, ...TRIES.slice(0, trying ? 4 : 1)]) {
    await pause(wait);
    try {
      const signal = patience(10_000);
      return (await once("health", { signal })).game === "pax-pamir";
    } catch (error) {
      // An answer without our server behind it settles it, silence does not.
      if (error.web && error.web < 500) return false;
    }
  }
  return false;
}

/**
 * Follows a table until `stop()`. Calls `onRoom` with each update, `onLine`
 * with null when the line is up or with the time it went down, and `onGone` if
 * the seat no longer exists.
 */
export function listen(id, key, { onRoom, onLine, onGone }) {
  let active = true;
  let attempt = 0;
  let since = "";
  let asked = 0;
  let abort = null;
  let retry = 0;
  let down = null;

  const isDown = (is) => {
    down = is ? (down ?? Date.now()) : null;
    onLine(down);
  };
  // The server holds each request until the table changes. That passes through
  // every kind of proxy and tunnel, which lasting connections do not.
  async function ask() {
    clearTimeout(retry);
    const mine = (abort = new AbortController());
    while (active && mine === abort) {
      asked = Date.now();
      try {
        // Without a line to rely on, ask for an answer at once.
        const from = attempt || down ? "" : since;
        const signal = patience(from ? PATIENCE : 10_000, mine.signal);
        // The server sends alerts only to somebody who is not looking.
        const eyes = document.hidden ? "&hidden" : "";
        const next = await once(`rooms/${id}/wait?since=${from}${eyes}`, {
          key,
          signal,
        });
        if (!active || mine !== abort) return;
        attempt = 0;
        isDown(false);
        if (next.same) continue;
        since = next.stamp;
        onRoom(next);
      } catch (error) {
        if (!active || mine !== abort) return;
        if ([403, 404].includes(error.status)) {
          stop();
          return onGone(error.message, error.status);
        }
        // One lost answer is common. Only a failed retry is news.
        if (attempt || !navigator.onLine) isDown(true);
        const wait = Math.min(5000, 400 * 2 ** attempt++);
        retry = setTimeout(ask, wait * (0.8 + Math.random() * 0.4));
        return;
      }
    }
  }
  /** Drops whatever is under way, which may be dead, and asks afresh. */
  const again = () => {
    attempt = Math.min(attempt, 1);
    abort?.abort();
    ask();
  };
  // Asking again when the page is hidden or shown also tells the server so.
  // A phone that was locked, or changed from Wi-Fi to its own network, can hold
  // a dead line without noticing.
  // Browsers also report every change of speed. Only a new kind of line counts.
  let kind = navigator.connection?.type;
  const moved = () => {
    if (navigator.connection.type === kind) return;
    kind = navigator.connection.type;
    again();
  };
  const lost = () => isDown(true);
  const back = ({ persisted }) => persisted && again();
  // Timers stand still while a computer sleeps, so a gap shows that it did.
  let beat = Date.now();
  const pulse = setInterval(() => {
    const now = Date.now();
    if (now - beat > 12_000 && now - asked > 12_000) again();
    beat = now;
  }, 3000);
  const ears = [
    [document, "visibilitychange", again],
    [window, "online", again],
    [window, "offline", lost],
    [window, "pageshow", back],
    [navigator.connection, "change", moved],
  ];
  for (const [on, event, what] of ears) on?.addEventListener?.(event, what);
  function stop() {
    active = false;
    abort?.abort();
    clearTimeout(retry);
    clearInterval(pulse);
    for (const [on, event, what] of ears)
      on?.removeEventListener?.(event, what);
  }
  ask();
  return Object.assign(stop, { again });
}

// ---- Seats held by this browser: { [table]: { key, invite, name, at } }
export function mySeats() {
  try {
    return JSON.parse(localStorage.getItem(SEATS)) ?? {};
  } catch {
    return {};
  }
}
/** Says whether the browser could store it. */
export function keepSeat(id, seat) {
  const all = mySeats();
  if (seat) all[id] = { ...all[id], ...seat, at: Date.now() };
  else delete all[id];
  try {
    localStorage.setItem(SEATS, JSON.stringify(all));
    return true;
  } catch {
    return false; // The page's address has to carry the key instead.
  }
}
