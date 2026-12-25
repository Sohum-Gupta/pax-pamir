// Saved tables in SQLite: the table itself, its chat, and one public picture of
// the position after every move for the replay. It works
// with any database that offers the few functions below; file.js has the usual one.
import { gunzipSync, gzipSync } from "node:zlib";
import { viewFor } from "../game/view.js";

const TABLES = `
  CREATE TABLE IF NOT EXISTS rooms (
    id TEXT PRIMARY KEY, status TEXT NOT NULL, data TEXT NOT NULL,
    updated INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS frames (
    room TEXT NOT NULL, n INTEGER NOT NULL, log INTEGER NOT NULL,
    view BLOB NOT NULL, PRIMARY KEY (room, n));
  CREATE TABLE IF NOT EXISTS chat (
    id INTEGER PRIMARY KEY AUTOINCREMENT, room TEXT NOT NULL,
    seat INTEGER NOT NULL, text TEXT NOT NULL, at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS server (
    id INTEGER PRIMARY KEY CHECK (id = 1), awake INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS kept (name TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS chat_by_room ON chat (room, id);
  CREATE INDEX IF NOT EXISTS rooms_by_status ON rooms (status);`;

/**
 * `db` has `exec(sql)`, `all(sql, ...values)` for rows, `run(sql, ...values)`,
 * `together(work)` for a transaction, and `close()`.
 */
export function createStore(db, { cached = 200 } = {}) {
  db.exec(TABLES);
  const cache = new Map();

  return {
    load(id) {
      if (!cache.has(id)) {
        const [row] = db.all("SELECT data FROM rooms WHERE id = ?", id);
        if (!row) return null;
        cache.set(id, JSON.parse(row.data));
        if (cache.size > cached) cache.delete(cache.keys().next().value);
      }
      return cache.get(id);
    },
    /** Saves a table and its replay together, or neither. */
    save(room, frame = null) {
      const { id, status } = room;
      db.together(() => {
        db.run(
          "INSERT INTO rooms VALUES (?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET status = excluded.status, data = excluded.data, updated = excluded.updated",
          id,
          status,
          JSON.stringify(room),
          Date.now(),
        );
        if (!frame) return;
        // An undone move leaves the replay, and a new one takes its place.
        db.run("DELETE FROM frames WHERE room = ? AND n >= ?", id, frame.cut);
        if (!frame.game) return;
        // The log is left out: it is the same list as in the live view.
        const { log, ...view } = viewFor(frame.game, null);
        const blob = gzipSync(JSON.stringify(view));
        db.run(
          "INSERT INTO frames VALUES (?, ?, ?, ?)",
          id,
          frame.cut,
          log.length,
          blob,
        );
      });
      cache.delete(id); // so that the table used last leaves last
      cache.set(id, room);
      if (cache.size > cached) cache.delete(cache.keys().next().value);
    },
    playing: () =>
      db
        .all("SELECT id FROM rooms WHERE status = 'playing'")
        .map((row) => row.id),
    frames: (id) =>
      db
        .all("SELECT n, log, view FROM frames WHERE room = ? ORDER BY n", id)
        .map(({ n, log, view }) => ({
          n,
          log,
          view: JSON.parse(gunzipSync(view)),
        })),
    /** When the server was last known to be running, or null. */
    awake: () => db.all("SELECT awake FROM server")[0]?.awake ?? null,
    stayAwake: (now) =>
      db.run("INSERT OR REPLACE INTO server VALUES (1, ?)", now),
    /** Things the server keeps for itself, by name. */
    recall: (name) =>
      db.all("SELECT value FROM kept WHERE name = ?", name)[0]?.value ?? null,
    keep: (name, value) =>
      db.run("INSERT OR REPLACE INTO kept VALUES (?, ?)", name, value),
    say: (id, seat, text) =>
      db.run(
        "INSERT INTO chat (room, seat, text, at) VALUES (?, ?, ?, ?)",
        id,
        seat,
        text,
        Date.now(),
      ),
    /** Keeps messages with their writers when a seat goes and others move up. */
    unseat(id, seat) {
      db.run("UPDATE chat SET seat = -1 WHERE room = ? AND seat = ?", id, seat);
      db.run(
        "UPDATE chat SET seat = seat - 1 WHERE room = ? AND seat > ?",
        id,
        seat,
      );
    },
    chat: (id, count = 80) =>
      db
        .all(
          "SELECT id, seat, text, at FROM chat WHERE room = ? ORDER BY id DESC LIMIT ?",
          id,
          count,
        )
        .reverse()
        .map((row) => ({ ...row })),
    close: () => db.close(),
  };
}
