// Gathers the files a browser may load into cloud/public, for wrangler.
import { createHash } from "node:crypto";
import {
  cpSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { fileURLToPath } from "node:url";

const at = (path) => fileURLToPath(new URL(path, import.meta.url));
rmSync(at("public"), { recursive: true, force: true });
for (const folder of ["web", "game", "data"])
  cpSync(at(`../${folder}`), at(`public/${folder}`), { recursive: true });
// Art rarely changes; code is checked every time so an update shows at once.
writeFileSync(
  at("public/_headers"),
  `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  X-Frame-Options: SAMEORIGIN
/web/art/*
  ! Cache-Control
  Cache-Control: public, max-age=86400
/web/sound/*
  ! Cache-Control
  Cache-Control: public, max-age=86400
`,
);
// Lets an open page notice that a newer version is out.
const sum = createHash("sha256");
for (const folder of ["web", "game"])
  for (const name of readdirSync(at(`../${folder}`)).sort())
    if (/\.(js|css|html)$/.test(name))
      sum.update(readFileSync(at(`../${folder}/${name}`)));
writeFileSync(
  at("build.json"),
  JSON.stringify({ build: sum.digest("hex").slice(0, 12) }),
);
