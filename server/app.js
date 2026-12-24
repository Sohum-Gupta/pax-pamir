// The web server: the table's files, and the JSON API of the online tables.
//
//   POST /api/rooms                 open a table        { name }
//   POST /api/rooms/:id/join        take a seat         { name, invite }
//   GET  /api/rooms/:id             the table as your seat sees it
//   GET  /api/rooms/:id/stream      the same, again after every change
//   GET  /api/rooms/:id/replay      the public position after every move
//   POST /api/rooms/:id/:action     see ACTIONS in rooms.js
//
// All but the first two need the seat's key: `Authorization: Bearer <key>`.
import { createReadStream, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { gzip } from "node:zlib";
import { RuleError } from "../game/engine.js";
import { Refusal, openRooms } from "./rooms.js";
import { openStore } from "./store.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
};
const PUBLIC = ["web", "game", "data"];
const HEARTBEAT = 20_000; // hosts drop connections that stay silent
const LIMITS = { create: 20, all: 600 }; // requests a minute from one address
const zip = promisify(gzip);

export function createApp({
  dir,
  behindProxy = false,
  limits = LIMITS,
  ...settings
}) {
  const store = openStore(dir);
  const rooms = openRooms(store, settings);
  const seen = new Map();
  const sweep = setInterval(() => seen.clear(), 60_000).unref();

  function limit(request, kind) {
    // The last address is the one our own host's proxy added.
    const forwarded = behindProxy && request.headers["x-forwarded-for"];
    const address = forwarded
      ? forwarded.split(",").at(-1).trim()
      : request.socket.remoteAddress;
    const key = `${kind}:${address}`;
    const count = (seen.get(key) ?? 0) + 1;
    seen.set(key, count);
    if (count > limits[kind])
      throw new Refusal(429, "Too many requests. Wait a minute.");
  }

  async function api(request, response, path) {
    limit(request, "all");
    const [, , where, id, action, more] = path.split("/");
    const key = request.headers.authorization?.replace(/^Bearer /, "");
    const reply = async (status, value) => {
      let body = JSON.stringify(value);
      const headers = { "content-type": TYPES[".json"] };
      if (
        body.length > 2000 &&
        /\bgzip\b/.test(request.headers["accept-encoding"] ?? "")
      ) {
        body = await zip(body);
        headers["content-encoding"] = "gzip";
      }
      response.writeHead(status, headers).end(body);
    };
    if (more !== undefined) throw new Refusal(404, "Not found.");
    if (request.method === "GET") {
      if (where === "health" && !id)
        return reply(200, { ok: true, game: "pax-pamir" });
      if (where !== "rooms" || !id) throw new Refusal(404, "Not found.");
      if (!action) return reply(200, rooms.look(id, key));
      if (action === "replay") return reply(200, rooms.replay(id, key));
      if (action === "stream") return stream(request, response, id, key);
      throw new Refusal(404, "Not found.");
    }
    if (request.method !== "POST" || where !== "rooms")
      throw new Refusal(404, "Not found.");
    const { origin, host } = request.headers;
    if (origin && URL.parse(origin)?.host !== host)
      throw new Refusal(403, "This request came from another site.");
    const input = await readJSON(request);
    if (!id) {
      limit(request, "create");
      return reply(201, rooms.create(input));
    }
    if (action === "join") return reply(200, rooms.join(id, input));
    return reply(200, rooms.act(id, key, action, input));
  }

  function stream(request, response, id, key) {
    const send = (value) => {
      // Someone who stopped reading gets a fresh start when they come back.
      if (response.writableLength > 4_000_000) return response.destroy();
      response.write(`data: ${JSON.stringify(value)}\n\n`);
    };
    let started = false;
    const early = [];
    const stop = rooms.watch(
      id,
      key,
      (value) => (started ? send(value) : early.push(value)),
      () => response.end(),
    );
    response.writeHead(200, {
      "content-type": "text/event-stream",
      "x-accel-buffering": "no",
    });
    started = true;
    early.forEach(send);
    const beat = setInterval(() => response.write(":\n\n"), HEARTBEAT);
    response.on("close", () => {
      clearInterval(beat);
      stop();
    });
  }

  const server = createServer(async (request, response) => {
    response.setHeader("x-content-type-options", "nosniff");
    response.setHeader("referrer-policy", "no-referrer");
    response.setHeader("x-frame-options", "SAMEORIGIN");
    try {
      const { pathname } = new URL(request.url, "http://x");
      if (!pathname.startsWith("/api/"))
        return serveFile(request, response, pathname);
      response.setHeader("cache-control", "no-store");
      await api(request, response, pathname);
    } catch (error) {
      const status =
        error instanceof RuleError
          ? 400
          : (error.status ?? (error.code === "ERR_INVALID_URL" ? 400 : 500));
      if (status === 500) console.error(error);
      if (response.headersSent) return response.destroy();
      response.writeHead(status, { "content-type": TYPES[".json"] }).end(
        JSON.stringify({
          error:
            status === 500
              ? "Something went wrong here. The game is as it was."
              : error.message,
        }),
      );
    }
  });
  return {
    server,
    close() {
      clearInterval(sweep);
      rooms.close();
      server.closeAllConnections();
      return new Promise((done) =>
        server.close(() => {
          store.close();
          done();
        }),
      );
    },
  };
}

async function readJSON(request) {
  let text = "";
  request.setEncoding("utf8");
  for await (const part of request) {
    text += part;
    if (text.length > 8000) throw new Refusal(413, "That is too long.");
  }
  try {
    const value = JSON.parse(text || "{}");
    if (value && typeof value === "object" && !Array.isArray(value))
      return value;
  } catch {
    // Refused below.
  }
  throw new Refusal(400, "The request could not be read.");
}

function serveFile(request, response, pathname) {
  const refuse = () => response.writeHead(404).end("Not found");
  let path;
  try {
    path = normalize(decodeURIComponent(pathname));
  } catch {
    return refuse();
  }
  if (path === sep) return response.writeHead(302, { location: "/web/" }).end();
  if (path.endsWith(sep)) path += "index.html";
  if (path.includes("\0") || !PUBLIC.includes(path.split(sep)[1]))
    return refuse();
  const file = join(root, path);
  const stat = statSync(file, { throwIfNoEntry: false });
  if (!stat?.isFile()) return refuse();
  const etag = `"${stat.size}-${Math.floor(stat.mtimeMs)}"`;
  const headers = {
    "content-type": TYPES[extname(file)] ?? "application/octet-stream",
    // Art rarely changes; code is checked every time so an update shows at once.
    "cache-control": path.startsWith(join(sep, "web", "art"))
      ? "public, max-age=86400"
      : "no-cache",
    etag,
  };
  if (request.headers["if-none-match"] === etag)
    return response.writeHead(304, headers).end();
  response.writeHead(200, headers);
  createReadStream(file).pipe(response);
}
