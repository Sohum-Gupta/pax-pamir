// Runs in the background to show alerts, also when the game is closed. It leaves
// every request of the page alone, so it can never serve an old version.
addEventListener("install", () => skipWaiting());
addEventListener("activate", (event) => event.waitUntil(clients.claim()));

addEventListener("push", (event) => {
  const { table, title, body, tag = table } = event.data.json();
  event.waitUntil(
    registration.showNotification(title, {
      body,
      tag, // a newer alert about a table takes the old one's place
      renotify: true,
      icon: "art/icon-192.png",
      badge: "art/badge.png",
      data: { table },
    }),
  );
});

addEventListener("notificationclick", (event) => {
  event.notification.close();
  const { table } = event.notification.data;
  event.waitUntil(show(table));
});
async function show(table) {
  const pages = await clients.matchAll({ type: "window" });
  const [page] = pages;
  if (!page) return clients.openWindow(`./#table=${table}`);
  page.postMessage({ table });
  return page.focus();
}
