// Writes data/cards.js, the card data as code. Phones from before 2024 cannot
// load JSON as a module, and the page has no use for each card's checks. Run it
// after changing data/cards.json; a test compares the two.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const at = (path) => fileURLToPath(new URL(path, import.meta.url));
export function packed() {
  const all = JSON.parse(readFileSync(at("../data/cards.json"), "utf8"));
  const bare = (list) => list.map(({ tests, ...card }) => card);
  const cards = {
    courtCards: bare(all.courtCards),
    events: bare(all.events),
  };
  return `// Made by scripts/pack-cards.js from cards.json. Do not edit.\nexport default ${JSON.stringify(cards)};\n`;
}
if (process.argv[1] === fileURLToPath(import.meta.url))
  writeFileSync(at("../data/cards.js"), packed());
