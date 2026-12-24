// Music and sound effects. The files in sound/ are our own: scripts/sound/ makes
// them. Nothing loads or plays until the page has been touched, because browsers
// refuse sound before that.
const EFFECTS = [
  "tap",
  "pick",
  "card",
  "deal",
  "coins",
  "block",
  "cylinder",
  "lift",
  "march",
  "clash",
  "blade",
  "favor",
  "pledge",
  "turn",
  "gift",
  "lose",
  "council",
  "point",
  "win",
  "sheet",
  "no",
  "clock",
];
const TUNES = ["caravan", "garden", "bazaar", "mountains", "campfire"];
const PAUSE = 9000; // silence between two tunes

const KEY = "pax-pamir-sound";
const OLD_KEY = "pax-pamir-quiet"; // earlier versions only kept on or off
const settings = { mute: false, music: 0.4, effects: 0.7, ...kept() };
function kept() {
  try {
    if (localStorage.getItem(OLD_KEY) === "yes") return { mute: true };
    return JSON.parse(localStorage.getItem(KEY)) ?? {};
  } catch {
    return {};
  }
}
export const sound = () => ({ ...settings });
export function setSound(change) {
  Object.assign(settings, change);
  try {
    localStorage.removeItem(OLD_KEY);
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // It lasts until the page is closed.
  }
  level();
  music();
}

let audio = null;
let out = null; // the effects' volume
let tune = null; // { el, gain }
let next = Math.floor(Math.random() * TUNES.length);
let wait = 0;
const buffers = new Map();
const url = (name) => new URL(`sound/${name}.mp3`, document.baseURI).href;

function wake() {
  if (audio) {
    // Phones put sound to sleep when the page is left.
    if (audio.state !== "running") audio.resume().catch(() => {});
    return music();
  }
  if (!window.AudioContext) return;
  audio = new AudioContext();
  out = audio.createGain();
  // Several effects at once must not crackle.
  const limit = audio.createDynamicsCompressor();
  limit.threshold.value = -6;
  limit.knee.value = 4;
  limit.ratio.value = 12;
  limit.attack.value = 0.002;
  limit.release.value = 0.15;
  out.connect(limit).connect(audio.destination);
  level();
  gather();
  music();
}
/** One at a time: on a slow line the game's own requests must not wait. */
async function gather() {
  for (const name of EFFECTS)
    try {
      const answer = await fetch(url(name), { priority: "low" });
      if (!answer.ok) continue;
      const data = await answer.arrayBuffer();
      buffers.set(name, await audio.decodeAudioData(data));
    } catch {
      // It plays from an audio element instead.
    }
}
// The tests load this file outside a browser.
const page = globalThis.document;
for (const type of ["pointerdown", "click", "keydown"])
  page?.addEventListener(type, wake, { capture: true });
page?.addEventListener("visibilitychange", () => music());

function level() {
  if (!audio) return;
  const now = audio.currentTime;
  out.gain.setTargetAtTime(settings.effects, now, 0.02);
  tune?.gain.gain.setTargetAtTime(loudness(), now, 0.15);
}
const loudness = () => settings.music * 0.55;

/** Plays an effect, `delay` seconds from now. */
export function play(name, delay = 0) {
  if (!audio || settings.mute || !settings.effects) return;
  const buffer = buffers.get(name);
  if (!buffer) {
    const el = new Audio(url(name));
    el.volume = settings.effects;
    setTimeout(() => el.play().catch(() => {}), delay * 1000);
    return;
  }
  const from = audio.createBufferSource();
  from.buffer = buffer;
  // No two knocks on wood are the same.
  if (["block", "cylinder", "card", "coins", "tap", "deal"].includes(name))
    from.playbackRate.value = 0.94 + Math.random() * 0.12;
  from.connect(out);
  from.start(audio.currentTime + delay);
}

/** Starts, goes on with, or pauses the music, whichever the settings ask for. */
function music() {
  if (!audio) return;
  const wanted = !settings.mute && settings.music > 0 && !document.hidden;
  if (!wanted) {
    tune?.el.pause();
    return;
  }
  if (tune) {
    if (tune.el.paused && !wait) tune.el.play().catch(() => {});
    return;
  }
  const el = new Audio(url(TUNES[next]));
  const gain = audio.createGain();
  gain.gain.value = loudness();
  audio.createMediaElementSource(el).connect(gain).connect(audio.destination);
  tune = { el, gain };
  el.addEventListener("ended", () => {
    next = (next + 1) % TUNES.length;
    el.src = url(TUNES[next]);
    wait = setTimeout(() => {
      wait = 0;
      music();
    }, PAUSE);
  });
  el.play().catch(() => {});
}
/** Holds the music down while something important sounds. */
export function hush(seconds) {
  if (!tune || !audio) return;
  const now = audio.currentTime;
  tune.gain.gain.setTargetAtTime(loudness() * 0.25, now, 0.1);
  tune.gain.gain.setTargetAtTime(loudness(), now + seconds, 0.6);
}

/** The effects that go with a change from one view of a game to the next. */
export function soundsFor(old, now) {
  const heard = [];
  const add = (name) => heard.includes(name) || heard.push(name);
  if (now.log.length < old.log.length) return ["lift"];
  for (const l of now.log.slice(old.log.length)) {
    if (l.check) add("council");
    else if (l.result)
      continue; // the result has its own moment
    else if (l.price !== undefined) {
      add("card");
      if (l.price || l.found) add("coins");
    } else if (l.side) add("card");
    else if (l.loyalty) add("pledge");
    else if (l.suit) add("favor");
    else if (l.drawn) add("deal");
    else if (l.action === "battle") add("clash");
    else if (l.action === "betray") add("blade");
    else if (l.piece && l.to)
      add(
        l.from !== "supply" && !l.from.startsWith("gift:")
          ? "march"
          : /^p\d/.test(l.piece)
            ? "cylinder"
            : "block",
      );
    else if (l.piece && l.from) add("block");
    else if (l.piece) add("gift");
    else if (/overthrown/.test(l.text)) add("lose");
    else if (l.amount || / taxes | leverage/.test(l.text)) add("coins");
    else if (/leaves .* court|discards/.test(l.text)) add("lift");
  }
  return heard;
}

const speaker = (on) =>
  `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M3 9.2v5.6h3.8L12 19V5L6.8 9.2z" fill="currentColor"/>${on ? '<path d="M15 8.8a4.5 4.5 0 0 1 0 6.4M17.7 6a8.4 8.4 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>' : '<path d="m15.5 9.5 5 5m0-5-5 5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>'}</svg>`;
export const muteHTML = () =>
  `<button type="button" class="btn mute" data-do="mute" title="${settings.mute ? "Turn the sound on" : "Turn the sound off"}" aria-label="${settings.mute ? "Turn the sound on" : "Turn the sound off"}">${speaker(!settings.mute)}</button>`;
const slider = (kind, label) =>
  `<label class="volume"><span>${label}</span><input type="range" min="0" max="1" step="0.05" data-volume="${kind}" value="${settings.mute ? 0 : settings[kind]}"></label>`;
export const soundHTML = () =>
  `<h2>Sound</h2>${slider("music", "Music")}${slider("effects", "Sound effects")}<p class="small keys">Press M at any time to turn all sound on or off.</p>`;
