// The JSON API of the online tables, for any kind of server: app.js runs it on
// a computer, cloud/worker.js on Cloudflare.
//
//   POST /api/rooms                 open a table        { name }
//   POST /api/rooms/:id/join        take a seat         { name, invite }
//   POST /api/rooms/:id/door        who sits there      { invite }
//   POST /api/rooms/:id/ask         ask for a lost seat { invite, seat, name, key }
//   GET  /api/rooms/:id             the table as your seat sees it
//   GET  /api/rooms/:id/wait?since= the same, once it differs from that stamp
//   GET  /api/rooms/:id/replay      the public position after every move
//   POST /api/rooms/:id/test-alert  sends an alert to one browser { endpoint }
//   POST /api/rooms/:id/:action     see ACTIONS in rooms.js
//   GET  /api/alerts                the key a browser needs to receive alerts
//
// All under a table but the first four need the seat's key: `Authorization: Bearer <key>`.
import { RuleError } from "../game/engine.js";
import { Refusal, openRooms } from "./rooms.js";

// Requests a minute from one address, which may be a whole household: every move
// makes each of their browsers ask for news.
const LIMITS = { create: 20, all: 2000 };

export function openApi(store, { limits = LIMITS, ...settings } = {}) {
  const rooms = openRooms(store, settings);
  const seen = new Map();
  let minute = 0;

  function limit(visitor, kind) {
    const now = Math.floor(Date.now() / 60_000);
    if (now !== minute) seen.clear();
    minute = now;
    const key = `${kind}:${visitor}`;
    const count = (seen.get(key) ?? 0) + 1;
    seen.set(key, count);
    if (count > limits[kind])
      throw new Refusal(429, "Too many requests. Wait a minute.");
  }

  /**
   * `headers` is a function from a name to its value, `body` can be read piece
   * by piece, and `signal` tells when the visitor is gone.
   */
  async function route({ method, url, headers, visitor, body, signal }) {
    limit(visitor, "all");
    const { pathname, searchParams: query } = url;
    const [, , where, id, action, more] = pathname.split("/");
    const key = headers("authorization")?.replace(/^Bearer /, "");
    if (more !== undefined) throw new Refusal(404, "Not found.");
    if (method === "GET") {
      if (where === "health" && !id) return { ok: true, game: "pax-pamir" };
      if (where === "alerts" && !id) return { key: await rooms.alertKey() };
      if (where !== "rooms" || !id) throw new Refusal(404, "Not found.");
      if (!action) return rooms.look(id, key);
      if (action === "replay") return rooms.replay(id, key);
      if (action === "wait")
        return (
          (await rooms.wait(id, key, query.get("since"), signal, {
            hidden: query.has("hidden"),
          })) ?? { same: true }
        );
      throw new Refusal(404, "Not found.");
    }
    if (method !== "POST" || where !== "rooms")
      throw new Refusal(404, "Not found.");
    const origin = headers("origin");
    if (origin && URL.parse(origin)?.host !== headers("host"))
      throw new Refusal(403, "This request came from another site.");
    const input = await readJSON(body);
    if (!id) {
      limit(visitor, "create");
      return rooms.create(input);
    }
    if (["join", "door", "ask"].includes(action))
      return rooms[action](id, input);
    if (action === "test-alert") {
      limit(visitor, "create");
      return rooms.testAlert(id, key, input);
    }
    return rooms.act(id, key, action, input);
  }

  return {
    /** Answers a request with { status, value }. Never throws. */
    async answer(request) {
      try {
        const value = await route(request);
        const made = request.method === "POST" && value.invite;
        return { status: made ? 201 : 200, value };
      } catch (error) {
        const status = error instanceof RuleError ? 400 : (error.status ?? 500);
        if (status !== 500) return { status, value: { error: error.message } };
        console.error(error);
        return {
          status,
          value: {
            error: "Something went wrong here. The game is as it was.",
          },
        };
      }
    },
    next: rooms.next,
    refresh: rooms.refresh,
    close: rooms.close,
  };
}

async function readJSON(body) {
  const parts = [];
  let size = 0;
  for await (const part of body ?? []) {
    parts.push(part);
    size += part.length;
    if (size > 8000) throw new Refusal(413, "That is too long.");
  }
  try {
    const value = JSON.parse(Buffer.concat(parts).toString() || "{}");
    if (value && typeof value === "object" && !Array.isArray(value))
      return value;
  } catch {
    // Refused below.
  }
  throw new Refusal(400, "The request could not be read.");
}
