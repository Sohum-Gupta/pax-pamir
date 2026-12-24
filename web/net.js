// The line to the server: requests, the live stream of one table, and the seats
// this browser holds. Moves are never sent twice; if an answer is lost, the next
// update from the stream shows whether the move arrived.
const base = new URL("../api/", document.baseURI);
const SEATS = "pax-pamir-seats";
const SILENCE = 50_000; // the server speaks at least every 20 seconds

export async function api(path, { key, body } = {}) {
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
      signal: AbortSignal.timeout(20_000),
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
  let heard = 0;
  let abort = null;
  let retry = 0;

  async function connect() {
    clearTimeout(retry);
    const mine = (abort = new AbortController());
    heard = Date.now();
    try {
      const response = await fetch(new URL(`rooms/${id}/stream`, base), {
        headers: { authorization: `Bearer ${key}` },
        signal: mine.signal,
      });
      if ([403, 404].includes(response.status)) {
        const { error } = await response.json();
        active = false;
        return onGone(error);
      }
      if (!response.ok) throw new Error("No stream");
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let text = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (mine !== abort || !active) return;
        heard = Date.now();
        text += decoder.decode(value, { stream: true });
        const parts = text.split("\n\n");
        text = parts.pop();
        // Only the newest update matters.
        const last = parts.findLast((x) => x.startsWith("data: "));
        if (!last) continue;
        attempt = 0;
        onLine(true);
        onRoom(JSON.parse(last.slice(6)));
      }
    } catch {
      // Dropped. Reconnect below.
    }
    if (!active || mine !== abort) return;
    // Hosts end long connections now and then. Only a failed retry is news.
    if (attempt) onLine(false);
    const wait = Math.min(10_000, 500 * 2 ** attempt++);
    retry = setTimeout(connect, wait * (0.8 + Math.random() * 0.4));
  }
  const again = () => {
    abort?.abort();
    connect();
  };
  // A laptop that slept can hold a dead line without noticing.
  const check = () => {
    if (!document.hidden && Date.now() - heard > SILENCE) again();
  };
  const watchdog = setInterval(check, 5000);
  document.addEventListener("visibilitychange", check);
  window.addEventListener("online", again);
  connect();
  return function stop() {
    active = false;
    abort?.abort();
    clearTimeout(retry);
    clearInterval(watchdog);
    document.removeEventListener("visibilitychange", check);
    window.removeEventListener("online", again);
  };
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
