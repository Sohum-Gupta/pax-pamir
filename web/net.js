// The line to the server: requests, waiting for news of one table, and the seats
// this browser holds. Moves are never sent twice; if an answer is lost, the next
// update shows whether the move arrived.
const base = new URL("../api/", document.baseURI);
const SEATS = "pax-pamir-seats";
const PATIENCE = 40_000; // the server answers within 25 seconds

export async function api(path, { key, body, signal } = {}) {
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
      signal: signal ?? AbortSignal.timeout(20_000),
    });
    data = await response.json();
  } catch {
    // No answer, or not one from our server. Handled below.
  }
  if (response?.ok && data) return data;
  throw Object.assign(
    new Error(data?.error ?? "The server did not answer. Try again shortly."),
    { status: data?.error ? response.status : 0 },
  );
}
/** Whether this page comes from a server that hosts online tables. */
export const hosted = () =>
  api("health").then(
    (x) => x.game === "pax-pamir",
    () => false,
  );

/**
 * Follows a table until `stop()`. Calls `onRoom` with each update, `onLine`
 * with whether the line is up, and `onGone` if the seat no longer exists.
 */
export function listen(id, key, { onRoom, onLine, onGone }) {
  let active = true;
  let attempt = 0;
  let since = "";
  let asked = 0;
  let abort = null;
  let retry = 0;

  // The server holds each request until the table changes. That passes through
  // every kind of proxy and tunnel, which lasting connections do not.
  async function ask() {
    clearTimeout(retry);
    const mine = (abort = new AbortController());
    while (active && mine === abort) {
      asked = Date.now();
      try {
        const signal = AbortSignal.any([
          mine.signal,
          AbortSignal.timeout(PATIENCE),
        ]);
        const next = await api(`rooms/${id}/wait?since=${since}`, {
          key,
          signal,
        });
        if (!active || mine !== abort) return;
        attempt = 0;
        onLine(true);
        if (next.same) continue;
        since = next.stamp;
        onRoom(next);
      } catch (error) {
        if (!active || mine !== abort) return;
        if ([403, 404].includes(error.status)) {
          stop();
          return onGone(error.message);
        }
        // One lost answer is common. Only a failed retry is news.
        if (attempt) onLine(false);
        const wait = Math.min(10_000, 500 * 2 ** attempt++);
        retry = setTimeout(ask, wait * (0.8 + Math.random() * 0.4));
        return;
      }
    }
  }
  const again = () => {
    abort?.abort();
    ask();
  };
  // A laptop that slept can hold a dead line without noticing.
  const check = () => {
    if (!document.hidden && Date.now() - asked > PATIENCE + 5000) again();
  };
  document.addEventListener("visibilitychange", check);
  window.addEventListener("online", again);
  function stop() {
    active = false;
    abort?.abort();
    clearTimeout(retry);
    document.removeEventListener("visibilitychange", check);
    window.removeEventListener("online", again);
  }
  ask();
  return stop;
}

// ---- Seats held by this browser: { [table]: { key, invite, name, at } }
export function mySeats() {
  try {
    return JSON.parse(localStorage.getItem(SEATS)) ?? {};
  } catch {
    return {};
  }
}
export function keepSeat(id, seat) {
  const all = mySeats();
  if (seat) all[id] = { ...all[id], ...seat, at: Date.now() };
  else delete all[id];
  try {
    localStorage.setItem(SEATS, JSON.stringify(all));
  } catch {
    // Without storage the seat lasts as long as the page.
  }
}
