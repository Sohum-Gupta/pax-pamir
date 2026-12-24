// The web server for a computer or a container: the table's files, and the API.
import { createReadStream, readFileSync, readdirSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { extname, join, normalize, sep } from "node:path";
import { pipeline } from "node:stream";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { gzip } from "node:zlib";
import { openApi } from "./api.js";
import { openStore } from "./file.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".mp3": "audio/mpeg",
};
const PUBLIC = ["web", "game", "data"];
const zip = promisify(gzip);

export function createApp({
  dir,
  visitorHeader = null, // where a proxy in front of us names the visitor
  ...settings
}) {
  const store = openStore(dir);
  const api = openApi(store, { build: buildOf(), ...settings });

  async function reply(request, response, { status, value }) {
    let body = JSON.stringify(value);
    const headers = {
      "content-type": TYPES[".json"],
      "cache-control": "no-store",
    };
    if (
      body.length > 2000 &&
      /\bgzip\b/.test(request.headers["accept-encoding"] ?? "")
    ) {
      body = await zip(body);
      headers["content-encoding"] = "gzip";
    }
    response.writeHead(status, headers).end(body);
  }

  const server = createServer(async (request, response) => {
    response.setHeader("x-content-type-options", "nosniff");
    response.setHeader("referrer-policy", "no-referrer");
    response.setHeader("x-frame-options", "SAMEORIGIN");
    const url = URL.parse(request.url, "http://x");
    if (!url) return response.writeHead(400).end();
    if (!url.pathname.startsWith("/api/")) {
      try {
        return await serveFile(request, response, url.pathname);
      } catch {
        // Such as a name that no file could have. It must not stop the games.
        return response.headersSent
          ? response.destroy()
          : response.writeHead(404).end("Not found");
      }
    }
    const gone = new AbortController();
    response.on("close", () => gone.abort());
    const answer = await api.answer({
      method: request.method,
      url,
      headers: (name) => request.headers[name],
      visitor:
        (visitorHeader && request.headers[visitorHeader]) ||
        request.socket.remoteAddress,
      body: request,
      signal: gone.signal,
    });
    if (!gone.signal.aborted) await reply(request, response, answer);
  });
  // A tunnel keeps its connections for 90 seconds and must not find one closed.
  server.keepAliveTimeout = 95_000;
  return {
    server,
    refresh: api.refresh,
    close() {
      api.close();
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

/** Changes whenever the page's code does. */
function buildOf() {
  const sum = createHash("sha256");
  for (const folder of ["web", "game"])
    for (const name of readdirSync(join(root, folder)).sort())
      if (/\.(js|css|html)$/.test(name))
        sum.update(readFileSync(join(root, folder, name)));
  return sum.digest("hex").slice(0, 12);
}

const packed = new Map(); // file -> { etag, data } of its text, compressed
async function sendText(response, file, headers) {
  let known = packed.get(file);
  if (known?.etag !== headers.etag) {
    known = { etag: headers.etag, data: await zip(readFileSync(file)) };
    packed.set(file, known);
  }
  response
    .writeHead(200, {
      ...headers,
      "content-encoding": "gzip",
      "content-length": known.data.length,
      vary: "accept-encoding",
    })
    .end(known.data);
}

function serveFile(request, response, pathname) {
  const refuse = () => response.writeHead(404).end("Not found");
  let path;
  try {
    path = normalize(decodeURIComponent(pathname));
  } catch {
    return refuse();
  }
  if ([sep, `${sep}web`].includes(path))
    return response.writeHead(302, { location: "/web/" }).end();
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
    "cache-control": /^.web.(art|sound)\b/.test(path)
      ? "public, max-age=86400"
      : "no-cache",
    etag,
    "accept-ranges": "bytes",
  };
  if (request.headers["if-none-match"] === etag)
    return response.writeHead(304, headers).end();
  if (
    /\.(js|css|html|json|svg)$/.test(file) &&
    /\bgzip\b/.test(request.headers["accept-encoding"] ?? "")
  )
    return sendText(response, file, headers);
  // Safari asks for music piece by piece, and plays none without an answer.
  const [, from, to] =
    request.headers.range?.match(/^bytes=(\d+)-(\d*)$/) ?? [];
  const start = Number(from);
  const end = Math.min(stat.size - 1, to ? Number(to) : stat.size - 1);
  if (!(start <= end)) {
    response.writeHead(200, { ...headers, "content-length": stat.size });
    return send(createReadStream(file), response);
  }
  response.writeHead(206, {
    ...headers,
    "content-range": `bytes ${start}-${end}/${stat.size}`,
    "content-length": end - start + 1,
  });
  send(createReadStream(file, { start, end }), response);
}
/** Closes the file too when the visitor leaves halfway, as with long music. */
const send = (file, response) => pipeline(file, response, () => {});
