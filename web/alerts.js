// Alerts when it is your turn, also while the game is closed. Each browser turns
// them on for itself, and then gets them for every table it sits at. The server
// sends them through the browser's own push service, and sw.js shows them.
import { api } from "./net.js";

const WANTED = "pax-pamir-alerts";
const wanted = () => {
  try {
    return localStorage.getItem(WANTED) === "on";
  } catch {
    return false;
  }
};
function want(on) {
  try {
    if (on) localStorage.setItem(WANTED, "on");
    else localStorage.removeItem(WANTED);
  } catch {
    // They stay on for the table that is open, and have to be asked for again.
  }
}
const able = () =>
  "serviceWorker" in navigator &&
  "PushManager" in window &&
  "Notification" in window;
/** Apple gives alerts only to pages that were put on the Home Screen. */
export const needsHomeScreen = () =>
  !able() && navigator.standalone === false && navigator.maxTouchPoints > 1;
/** Whether this is the game opened from an iPhone's Home Screen. */
export const onHomeScreen = () => navigator.standalone === true;

/** What the window about alerts has to say here. */
export function alertState() {
  if (needsHomeScreen()) return "home";
  if (!able()) return "unable";
  if (Notification.permission === "denied") return "blocked";
  return wanted() && Notification.permission === "granted" ? "on" : "off";
}

const unpack = (text) =>
  Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (x) =>
    x.charCodeAt(0),
  );
const pack = (data) =>
  btoa(String.fromCharCode(...new Uint8Array(data)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");

const ready = async () => {
  await navigator.serviceWorker.register("sw.js");
  return navigator.serviceWorker.ready;
};
const phoneOf = (subscription) => ({
  endpoint: subscription.endpoint,
  p256dh: pack(subscription.getKey("p256dh")),
  auth: pack(subscription.getKey("auth")),
  origin: location.origin,
});
/** This browser's address for alerts, made for this server's key. */
async function subscribe() {
  const { key } = await api("alerts");
  const { pushManager } = await ready();
  const old = await pushManager.getSubscription();
  const made = old?.options.applicationServerKey;
  if (old && made && pack(made) === key) return old;
  await old?.unsubscribe();
  return pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: unpack(key),
  });
}
const tell = (line, on, subscription) =>
  api(`rooms/${line.id}/alerts`, {
    key: line.key,
    body: { on, phone: phoneOf(subscription) },
  });

/** Asks for permission, so it has to follow a click. Throws with the reason. */
export async function turnOn(line) {
  if ((await Notification.requestPermission()) !== "granted") return;
  let subscription;
  try {
    subscription = await subscribe();
  } catch (error) {
    console.error(error);
    throw new Error(
      "This browser could not set up alerts. Try again, or try another browser.",
    );
  }
  await tell(line, true, subscription);
  want(true);
}
export async function turnOff(line) {
  want(false);
  const { pushManager } = await ready();
  const subscription = await pushManager.getSubscription();
  if (!subscription) return;
  await tell(line, false, subscription).catch(() => {});
  // That also ends them for every other table.
  await subscription.unsubscribe();
}
/** Sends one now. Answers "sent", "gone" or "failed". */
export async function tryOut(line) {
  const { endpoint } = await subscribe();
  const { result } = await api(`rooms/${line.id}/test-alert`, {
    key: line.key,
    body: { endpoint },
  });
  return result;
}
/** Tells a table that this browser wants alerts, each time it is opened. */
export async function enroll(line) {
  if (alertState() !== "on") return;
  try {
    await tell(line, true, await subscribe());
  } catch (error) {
    console.error("Alerts could not be renewed.", error);
  }
}
/** Takes away the alerts of a table that is on the screen now. */
export async function clearAlerts(table) {
  if (!able() || document.hidden) return;
  const registration = await navigator.serviceWorker.getRegistration();
  const list = (await registration?.getNotifications({ tag: table })) ?? [];
  for (const shown of list) shown.close();
}

const btn = (what, label, cls = "") =>
  `<button type="button" class="btn ${cls}" data-do="${what}">${label}</button>`;
const SAY = {
  off: `<p>Get a notification when the table waits for you, also when the game is closed. Good for a game that goes on for days.</p>
    <div class="acts">${btn("alerts:on", "Turn alerts on", "go")}</div>`,
  on: `<p>Alerts are on in this browser, for every table you open here. You get one when the table waits for you and you are not looking at it, and one when the game ends.</p>
    <div class="acts">${btn("alerts:try", "Send a test")}${btn("alerts:off", "Turn alerts off")}</div>`,
  blocked: `<p>This browser blocks notifications from the game. Allow them for this page in the browser's settings, or in the settings of your phone, and come back here.</p>`,
  home: `<p>On an iPhone or iPad, alerts work once the game is on your Home Screen:</p>
    <ol><li>Keep this window open, and tap your browser's Share button.</li><li>Choose <b>Add to Home Screen</b>, and add it.</li><li>Open Pax Pamir from there. You are in your seat.</li><li>Choose <b>Alerts</b> once more, and turn them on.</li></ol>
    <p class="small">The new icon holds the key to your seat, so set it up only on your own device.</p>`,
  unable: `<p>This browser cannot show alerts for the game. Another device can: open your seat on your phone, and turn them on there.</p>
    <div class="acts">${btn("device", "Play on another device")}</div>`,
};
export const alertsHTML = () =>
  `<h2>Alerts when it is your turn</h2>${SAY[alertState()]}<p id="alerts-oops" role="alert"></p>`;
