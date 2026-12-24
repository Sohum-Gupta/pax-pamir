// The game on Cloudflare: files come from its network, and one Durable Object,
// a small server with its own SQLite, holds every table. It is stopped when
// nobody needs it and starts again in an instant, so nothing may live only in
// memory: moves are saved as they are made, and an alarm wakes it for clocks.
import { DurableObject } from "cloudflare:workers";
import { build } from "./build.json";
import { openApi } from "../server/api.js";
import { createStore } from "../server/store.js";

export class Tables extends DurableObject {
  #alarm = null; // when the next one rings, if this start knows of any
  #api;

  constructor(ctx, env) {
    super(ctx, env);
    const { sql } = ctx.storage;
    const store = createStore(
      {
        exec: (text) => sql.exec(text),
        all: (text, ...values) => sql.exec(text, ...values).toArray(),
        run: (text, ...values) => void sql.exec(text, ...values),
        together: (work) => ctx.storage.transactionSync(work),
        close() {},
      },
      { cached: 20 },
    );
    this.#api = openApi(store, {
      build,
      alwaysOn: true,
      wakeAt: (time) => this.#wakeAt(time),
    });
  }
  /**
   * A timer in memory makes the server's own moves on time. The alarm follows
   * a little later, in case the object was stopped before the timer ran.
   */
  #wakeAt(time) {
    const at = Math.max(time, Date.now()) + 3000;
    if (this.#alarm !== null && this.#alarm <= at) return;
    this.#alarm = at;
    this.ctx.storage.setAlarm(at);
  }
  alarm() {
    this.#alarm = null;
    const next = this.#api.next();
    if (next !== null) this.#wakeAt(next);
  }

  async fetch(request) {
    const url = new URL(request.url);
    const { status, value } = await this.#api.answer({
      method: request.method,
      url,
      headers: (name) =>
        name === "host" ? url.host : request.headers.get(name),
      visitor: request.headers.get("cf-connecting-ip"),
      body: request.body,
      signal: request.signal,
    });
    return Response.json(value, {
      status,
      headers: {
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      },
    });
  }
}

export default {
  fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith("/api/"))
      return env.TABLES.getByName("all").fetch(request);
    if (pathname.startsWith("/web/sound/")) return sound(request, env);
    if (pathname === "/")
      return new Response(null, {
        status: 302,
        headers: { location: "/web/" },
      });
    return new Response("Not found", { status: 404 });
  },
};

/** Safari asks for music piece by piece, and plays none without an answer. */
async function sound(request, env) {
  const whole = await env.ASSETS.fetch(request);
  const [, from, to] =
    request.headers.get("range")?.match(/^bytes=(\d+)-(\d*)$/) ?? [];
  if (whole.status !== 200) return whole;
  const headers = new Headers(whole.headers);
  headers.set("accept-ranges", "bytes");
  if (from === undefined) return new Response(whole.body, { headers });
  const data = await whole.arrayBuffer();
  const start = Number(from);
  const end = Math.min(data.byteLength - 1, to ? Number(to) : Infinity);
  if (start > end)
    return new Response(null, {
      status: 416,
      headers: { "content-range": `bytes */${data.byteLength}` },
    });
  headers.set("content-range", `bytes ${start}-${end}/${data.byteLength}`);
  headers.set("content-length", String(end - start + 1));
  return new Response(data.slice(start, end + 1), { status: 206, headers });
}
