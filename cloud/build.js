// Gathers the files a browser may load into cloud/public, for wrangler.
import { cpSync, rmSync, writeFileSync } from "node:fs";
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
