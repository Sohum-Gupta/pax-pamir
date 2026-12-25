// Alerts on a phone or computer whose game is closed. The browser's maker
// delivers them (Web Push): this encrypts a message for one browser (RFC 8291)
// and signs it with the server's own key (RFC 8292). The key is made on first
// use and kept with the saved tables, so nobody has to set one up.
const { subtle } = globalThis.crypto;
const EC = { name: "ECDH", namedCurve: "P-256" };
const SIGN = { name: "ECDSA", namedCurve: "P-256" };
const LASTS = 3 * 86400; // seconds for which an alert waits for a phone that is off
const PATIENCE = 15_000;
const PAUSES = [1000, 1500, 3000]; // before trying again
// The server writes only to these, whatever address a browser gives.
const SERVICES =
  /^(fcm\.googleapis\.com|([\w-]+\.)*push\.apple\.com|([\w-]+\.)*push\.services\.mozilla\.com|([\w-]+\.)*notify\.windows\.com)$/;

const bytes = (text) => new TextEncoder().encode(text);
const pack = (data) => Buffer.from(data).toString("base64url");
const unpack = (text) => new Uint8Array(Buffer.from(text, "base64url"));

/** What a browser says about where to reach it, or null if that is no good. */
export function cleanPhone({ endpoint, p256dh, auth, origin } = {}) {
  const texts = [endpoint, p256dh, auth, origin];
  if (!texts.every((x) => typeof x === "string" && x.length < 1000))
    return null;
  const url = URL.parse(endpoint);
  if (url?.protocol !== "https:" || url.port || !SERVICES.test(url.hostname))
    return null;
  const point = unpack(p256dh);
  if (point.length !== 65 || point[0] !== 4 || unpack(auth).length !== 16)
    return null;
  if (URL.parse(origin)?.origin !== origin) return null;
  return { endpoint, p256dh, auth, origin };
}

async function hkdf(salt, secret, info, length) {
  const key = await subtle.importKey("raw", secret, "HKDF", false, [
    "deriveBits",
  ]);
  const how = { name: "HKDF", hash: "SHA-256", salt, info };
  return new Uint8Array(await subtle.deriveBits(how, key, length * 8));
}

/** One message that only the browser with these keys can read. */
async function seal(text, { p256dh, auth }) {
  const theirs = unpack(p256dh);
  const pair = await subtle.generateKey(EC, true, ["deriveBits"]);
  const mine = new Uint8Array(await subtle.exportKey("raw", pair.publicKey));
  const them = await subtle.importKey("raw", theirs, EC, false, []);
  const shared = await subtle.deriveBits(
    { name: "ECDH", public: them },
    pair.privateKey,
    256,
  );
  const about = Buffer.concat([bytes("WebPush: info\0"), theirs, mine]);
  const secret = await hkdf(unpack(auth), shared, about, 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const info = (what) => bytes(`Content-Encoding: ${what}\0`);
  const key = await subtle.importKey(
    "raw",
    await hkdf(salt, secret, info("aes128gcm"), 16),
    "AES-GCM",
    false,
    ["encrypt"],
  );
  const iv = await hkdf(salt, secret, info("nonce"), 12);
  // A 2 ends the only record there is.
  const plain = Buffer.concat([bytes(text), Uint8Array.of(2)]);
  const sealed = await subtle.encrypt({ name: "AES-GCM", iv }, key, plain);
  // Header: salt, record size 4096, and our half of the shared secret.
  const size = Uint8Array.of(0, 0, 16, 0, mine.length);
  return Buffer.concat([salt, size, mine, new Uint8Array(sealed)]);
}

/** `fetcher` sends the requests, so that tests can look at them. */
export function openPush(
  store,
  { fetcher = (...args) => fetch(...args), pauses = PAUSES } = {},
) {
  let ready = null;
  /** The server's own key, the same for as long as its tables are kept. */
  function identity() {
    ready ??= prepare().catch((error) => {
      ready = null;
      throw error;
    });
    return ready;
  }
  async function prepare() {
    let jwk = JSON.parse(store.recall("push key") ?? "null");
    if (!jwk) {
      const pair = await subtle.generateKey(SIGN, true, ["sign"]);
      jwk = await subtle.exportKey("jwk", pair.privateKey);
      store.keep("push key", JSON.stringify(jwk));
    }
    const sign = await subtle.importKey("jwk", jwk, SIGN, false, ["sign"]);
    const point = [Uint8Array.of(4), unpack(jwk.x), unpack(jwk.y)];
    return { sign, key: pack(Buffer.concat(point)) };
  }
  /** Shows the service who we are: the address where this browser plays. */
  async function pass({ endpoint, origin }) {
    const { sign, key } = await identity();
    const claims = {
      aud: new URL(endpoint).origin,
      exp: Math.floor(Date.now() / 1000) + 12 * 3600,
      sub: origin.startsWith("https:") ? origin : "https://example.com",
    };
    const parts = [{ typ: "JWT", alg: "ES256" }, claims];
    const text = parts.map((x) => pack(bytes(JSON.stringify(x)))).join(".");
    const how = { name: "ECDSA", hash: "SHA-256" };
    const signature = await subtle.sign(how, sign, bytes(text));
    return `vapid t=${text}.${pack(signature)}, k=${key}`;
  }

  return {
    key: async () => (await identity()).key,
    /**
     * Sends an alert to one browser. A later one with the same `topic` takes
     * its place while it waits. Answers "sent", "gone" when that browser no
     * longer wants any, or "failed".
     */
    async send(phone, message, topic) {
      const headers = {
        authorization: await pass(phone),
        "content-encoding": "aes128gcm",
        "content-type": "application/octet-stream",
        ttl: `${LASTS}`,
        urgency: "high",
        topic,
      };
      const body = await seal(JSON.stringify(message), phone);
      for (let i = 0; ; i++) {
        let status = 0;
        try {
          const answer = await fetcher(phone.endpoint, {
            method: "POST",
            headers,
            body,
            redirect: "manual",
            signal: AbortSignal.timeout(PATIENCE),
          });
          status = answer.status;
          await answer.body?.cancel();
        } catch {
          // No answer. Tried again below.
        }
        if (status >= 200 && status < 300) return "sent";
        // A browser that just turned alerts on can be unknown for a moment.
        const gone = status === 404 || status === 410;
        const passing = gone || !status || status === 429 || status >= 500;
        console.error(
          `An alert was not taken by ${new URL(phone.endpoint).host}: ${status || "no answer"}, try ${i + 1}.`,
        );
        if (!passing || i === pauses.length) return gone ? "gone" : "failed";
        await new Promise((done) => setTimeout(done, pauses[i]));
      }
    },
  };
}
