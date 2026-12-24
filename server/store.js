// Tables on disk, in one SQLite file: the table itself, its chat, and one
// public picture of the position after every move for the replay.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { gunzipSync, gzipSync } from "node:zlib";
import { viewFor } from "../game/view.js";

const CACHED = 200;

export function openStore(dir) {
  mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(join(dir, "pax-pamir.sqlite"));
  db.exec(`PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;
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
    CREATE INDEX IF NOT EXISTS chat_by_room ON chat (room, id);`);
  const sql = {
    get: db.prepare("SELECT data FROM rooms WHERE id = ?"),
    put: db.prepare(
      "INSERT INTO rooms VALUES (?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET status = excluded.status, data = excluded.data, updated = excluded.updated",
    ),
    playing: db.prepare("SELECT id FROM rooms WHERE status = 'playing'"),
    cut: db.prepare("DELETE FROM frames WHERE room = ? AND n >= ?"),
    frame: db.prepare("INSERT INTO frames VALUES (?, ?, ?, ?)"),
    frames: db.prepare(
      "SELECT n, log, view FROM frames WHERE room = ? ORDER BY n",
    ),
    awake: db.prepare("SELECT awake FROM server"),
    stayAwake: db.prepare("INSERT OR REPLACE INTO server VALUES (1, ?)"),
    say: db.prepare(
      "INSERT INTO chat (room, seat, text, at) VALUES (?, ?, ?, ?)",
    ),
    chat: db.prepare(
      "SELECT id, seat, text, at FROM chat WHERE room = ? ORDER BY id DESC LIMIT ?",
    ),
  };
  const cache = new Map();

  return {
    load(id) {
      if (!cache.has(id)) {
        const row = sql.get.get(id);
        if (!row) return null;
        cache.set(id, JSON.parse(row.data));
        if (cache.size > CACHED) cache.delete(cache.keys().next().value);
      }
      return cache.get(id);
    },
    /** Saves a table and its replay together, or neither. */
    save(room, frame = null) {
      db.exec("BEGIN IMMEDIATE");
      try {
        sql.put.run(room.id, room.status, JSON.stringify(room), Date.now());
        if (frame) {
          // An undone move leaves the replay, and a new one takes its place.
          sql.cut.run(room.id, frame.cut);
          if (frame.game) {
            // The log is left out: it is the same list as in the live view.
            const { log, ...view } = viewFor(frame.game, null);
            const blob = gzipSync(JSON.stringify(view));
            sql.frame.run(room.id, frame.cut, log.length, blob);
          }
        }
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
      cache.set(room.id, room);
    },
    playing: () => sql.playing.all().map((row) => row.id),
    frames: (id) =>
      sql.frames.all(id).map(({ n, log, view }) => ({
        n,
        log,
        view: JSON.parse(gunzipSync(view)),
      })),
    say: (id, seat, text) => sql.say.run(id, seat, text, Date.now()),
    chat: (id, count = 80) =>
      sql.chat
        .all(id, count)
        .reverse()
        .map((row) => ({ ...row })),
    /** When the server was last known to be running, or null. */
    awake: () => sql.awake.get()?.awake ?? null,
    stayAwake: (now) => sql.stayAwake.run(now),
    close: () => db.close(),
  };
}
