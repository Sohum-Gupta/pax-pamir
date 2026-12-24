// The map: an SVG over the printed board, in the board's own 1280 x 630 units.
// Pieces keep their element from move to move, so CSS slides them along.
import { BORDERS, REGIONS, SUITS, placeName, title } from "../game/data.js";
import { BORDER_PATHS, REGION_PATHS } from "./shapes.js";

const SPOT = {
  transcaspia: { x: 253, y: 151, army: [253, 268], wide: 6 },
  kabul: { x: 672, y: 162, army: [672, 283], wide: 8 },
  punjab: { x: 928, y: 305, army: [925, 428], wide: 4 },
  persia: { x: 204, y: 425, army: [232, 370], wide: 5 },
  herat: { x: 454, y: 383, army: [454, 497], wide: 7 },
  kandahar: { x: 730, y: 436, army: [752, 388], wide: 5 },
};
// Middle of each border, and the direction a row of roads runs along it.
const EDGE = {
  "persia-transcaspia": [160, 331, 1, 0.05],
  "persia-herat": [315, 448, 0, 1],
  "transcaspia-herat": [384, 292, -0.7, 0.7],
  "transcaspia-kabul": [474, 170, 0, 1],
  "herat-kabul": [526, 291, 0.8, 0.55],
  "herat-kandahar": [595, 446, 0, 1],
  "kabul-kandahar": [662, 343, 1, 0],
  "kabul-punjab": [866, 205, -0.4, 1],
  "kandahar-punjab": [834, 446, 0.35, 1],
};
const SIZE = { tribe: [32, 32], army: [34, 44], road: [53, 32], vp: [35, 35] };
const TRIBE_ANGLES = [-90, 90, -42, 42, -138, 138, 0, 180];

const pic = (kind, owner, colors) =>
  `art/pieces/${kind === "army" || kind === "road" ? `${kind}_${owner}` : `cylinder_${colors[owner.slice(1)]}`}.svg`;
const ownerOf = (id) => id.slice(0, id.lastIndexOf("-"));

export function buildBoard(host) {
  const paths = (list, kind) =>
    Object.entries(list)
      .map(
        ([name, d]) =>
          `<path class="${kind}" data-key="${kind}:${name}" d="${d}"/>`,
      )
      .join("");
  host.innerHTML = `<svg viewBox="18 15 1052 600" role="img" aria-label="Map of the six regions">
    <image href="art/board.webp" x="18" y="15" width="1053" height="601"/>
    <g transform="translate(-1,632) scale(0.78125,-0.78125)">${paths(REGION_PATHS, "region")}${paths(BORDER_PATHS, "border")}</g>
    <g class="rulers"></g><g class="pieces"></g><g class="leaving"></g></svg>`;
}

/** Victory points run along the tiled edge: the top, down the right, then back. */
const vpSpot = (n) =>
  n === 0
    ? [92, 58]
    : n <= 10
      ? [181 + (n - 1) * 90.4, 57]
      : n <= 16
        ? [1030, 90 + (n - 11) * 90.4]
        : [Math.max(995 - (n - 17) * 90.4, 60), 574];

function layoutPieces(view) {
  const out = [];
  const at = {};
  for (const [id, place] of Object.entries(view.pieces))
    (at[place] ??= []).push(id);
  for (const r of REGIONS) {
    const spot = SPOT[r];
    const here = at[r] ?? [];
    const tribes = here.filter((id) => /^p\d/.test(id));
    const armies = here.filter((id) => !/^p\d/.test(id));
    tribes.forEach((id, i) => {
      const a = (TRIBE_ANGLES[i % 8] * Math.PI) / 180;
      const far = 46 + 26 * Math.floor(i / 8);
      out.push({
        id,
        kind: "tribe",
        x: spot.x + Math.sin(a) * far,
        y: spot.y - Math.cos(a) * far,
        key: `piece:${ownerOf(id)}@${r}`,
      });
    });
    armies.forEach((id, i) => {
      const row = Math.floor(i / spot.wide);
      const n = Math.min(spot.wide, armies.length - row * spot.wide);
      out.push({
        id,
        kind: "army",
        x: spot.army[0] + ((i % spot.wide) - (n - 1) / 2) * 29,
        y: spot.army[1] + row * 24,
        key: `piece:${ownerOf(id)}@${r}`,
      });
    });
  }
  for (const b of BORDERS) {
    const [x, y, dx, dy] = EDGE[b];
    const here = at[b] ?? [];
    // A crowded border closes up so that the row still fits.
    const step = Math.min(1, 3 / here.length);
    here.forEach((id, i) => {
      const k = (i - (here.length - 1) / 2) * step;
      out.push({
        id,
        kind: "road",
        x: x + dx * k * 40,
        y: y + dy * k * 26,
        key: `piece:${ownerOf(id)}@${b}`,
      });
    });
  }
  const level = {};
  view.players.forEach((pl, p) => {
    const n = (level[pl.vp] = (level[pl.vp] ?? 0) + 1) - 1;
    const [x, y] = vpSpot(pl.vp);
    out.push({ id: `vp${p}-0`, kind: "vp", x: x + n * 9, y: y - n * 9 });
  });
  return out.sort((a, b) => a.y - b.y);
}

/** Lets the keyboard reach what can be clicked. */
function reach(el, can) {
  if (can) {
    el.setAttribute("tabindex", "0");
    el.setAttribute("role", "button");
  } else {
    el.removeAttribute("tabindex");
    el.removeAttribute("role");
  }
}

const SVG = "http://www.w3.org/2000/svg";
const calm = matchMedia("(prefers-reduced-motion: reduce)");
/** A piece that moves is lifted over the board. */
function hop(el) {
  if (calm.matches) return;
  el.querySelector(".body").animate(
    [
      { transform: "none" },
      { transform: "translateY(-20px) scale(1.12)", offset: 0.45 },
      { transform: "none" },
    ],
    { duration: 560, easing: "ease-in-out" },
  );
}
/** A piece leaves the board in a puff of dust. */
function take(host, el, n) {
  el.remove();
  if (calm.matches || el.dataset.gone) return;
  const layer = host.querySelector(".leaving");
  el.removeAttribute("id");
  el.removeAttribute("tabindex");
  el.removeAttribute("role");
  delete el.dataset.key;
  el.setAttribute("class", "piece gone");
  const dust = document.createElementNS(SVG, "g");
  dust.setAttribute("class", "dust");
  dust.innerHTML = Array.from({ length: 9 }, (_, i) => {
    const a = (i / 9) * 2 * Math.PI;
    const far = 26 + ((i * 7) % 11);
    return `<circle r="${4 + (i % 3) * 2}" style="--x:${Math.cos(a) * far}px;--y:${Math.sin(a) * far}px"/>`;
  }).join("");
  el.append(dust);
  el.style.setProperty("--wait", `${Math.min(n * 55, 900)}ms`);
  layer.append(el);
  setTimeout(() => el.remove(), 1900);
}
/** Crossed blades where a piece is struck down. */
export function strike(host, place) {
  if (calm.matches) return;
  const [x, y] = SPOT[place]?.army ?? EDGE[place] ?? [];
  if (x === undefined) return;
  const el = document.createElementNS(SVG, "g");
  el.setAttribute("class", "strike");
  el.style.transform = `translate(${x}px,${y}px)`;
  el.innerHTML = `<g><path class="a" d="M-34-34 26 26M14 32 32 14M24 24l11 11"/><path class="b" d="M34-34-26 26M-14 32-32 14M-24 24l-11 11"/></g>`;
  host.querySelector(".leaving").append(el);
  setTimeout(() => el.remove(), 1000);
}
/** `fresh` holds the pieces that rivals placed or moved since your last turn. */
export function drawBoard(host, view, colors, targets, fresh = new Set()) {
  const layer = host.querySelector(".pieces");
  const seen = new Set();
  const spots = layoutPieces(view);
  spots.push({
    id: "favored",
    kind: "favored",
    x: 58,
    y: 132 + SUITS.indexOf(view.favored) * 88.6,
  });
  const first = !layer.children.length;
  let landed = 0;
  for (const { id, kind, x, y, key } of spots) {
    // A block that turns from an army into a road needs the other picture.
    const name = `pc-${id}-${kind}`;
    seen.add(name);
    let el = layer.querySelector(`#${name}`);
    if (!el) {
      const [w, h] = SIZE[kind] ?? [36, 78];
      const href =
        kind === "favored"
          ? "art/pieces/favored_suit_marker.svg"
          : pic(kind, ownerOf(id).replace("vp", "p"), colors);
      el = document.createElementNS(SVG, "g");
      el.id = name;
      el.innerHTML = `<ellipse cx="3" cy="${h * 0.4}" rx="${w * 0.52}" ry="${w * 0.2}"/><rect x="${-w / 2 - 4}" y="${-h / 2 - 4}" width="${w + 8}" height="${h + 8}" rx="8"/><g class="body"><image href="${href}" x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}"/></g>`;
      layer.append(el);
      // Pieces that arrive together land one after the other.
      el.querySelector(".body").style.animationDelay =
        `${first ? 0 : 90 * landed++}ms`;
    }
    const spot = `translate(${x}px,${y}px)`;
    if (el.dataset.at && el.dataset.at !== spot) hop(el);
    el.dataset.at = spot;
    el.style.transform = spot;
    if (key) el.dataset.key = key;
    const can = key && targets.has(key);
    el.setAttribute(
      "class",
      `piece${can ? " can" : ""}${fresh.has(id) ? " fresh" : ""}`,
    );
    reach(el, can);
  }
  let lost = 0;
  for (const el of [...layer.children])
    if (!seen.has(el.id)) take(host, el, lost++);

  host.querySelector(".rulers").innerHTML = REGIONS.map((r) => {
    const p = view.rulers[r];
    if (p === null) return "";
    const { x, y } = SPOT[r];
    const taken = host.dataset[r] !== `${p}`;
    return `<circle cx="${x}" cy="${y}" r="27"${taken ? ' class="taken"' : ""} style="stroke:var(--${colors[p]})"/>`;
  }).join("");
  for (const r of REGIONS) host.dataset[r] = `${view.rulers[r]}`;
  for (const el of host.querySelectorAll(".region")) {
    const region = el.dataset.key.slice(7);
    const p = view.rulers[region];
    el.style.setProperty("--tint", p === null ? "none" : `var(--${colors[p]})`);
    el.classList.toggle("ruled", p !== null);
    el.classList.toggle("can", targets.has(el.dataset.key));
    reach(el, targets.has(el.dataset.key));
    el.setAttribute(
      "aria-label",
      `${title(region)}: ${p === null ? "no ruler" : `ruled by ${view.players[p].name}`}`,
    );
  }
  for (const el of host.querySelectorAll(".border")) {
    el.classList.toggle("can", targets.has(el.dataset.key));
    reach(el, targets.has(el.dataset.key));
    el.innerHTML = `<title>Border ${placeName(el.dataset.key.slice(7))}</title>`;
  }
}
