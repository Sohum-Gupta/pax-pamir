// Serves the table on this computer: `npm start`, then open the address shown.
import { createReadStream, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";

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

const server = createServer((request, response) => {
  const refuse = () => response.writeHead(404).end("Not found");
  let path;
  try {
    path = normalize(
      decodeURIComponent(new URL(request.url, "http://x").pathname),
    );
  } catch {
    return refuse();
  }
  if (path === sep) return response.writeHead(302, { location: "/web/" }).end();
  if (path.endsWith(sep)) path += "index.html";
  const file = join(root, path);
  if (
    !PUBLIC.includes(path.split(sep)[1]) ||
    !statSync(file, { throwIfNoEntry: false })?.isFile()
  )
    return refuse();
  response.writeHead(200, {
    "content-type": TYPES[extname(file)] ?? "application/octet-stream",
  });
  createReadStream(file).pipe(response);
});
const port = Number(process.env.PORT ?? 3000);
server.listen(port, "127.0.0.1", () =>
  console.log(`Pax Pamir is at http://localhost:${port}/`),
);
