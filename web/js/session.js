// Session rules ----------------------------------------------------------------------
// A session links one Leader, who sends songs, with Followers, who open each sent song.
// Devices meet on a relay topic named after a short session code that people say aloud
// or scan as a join link. DOM-free, so the rules can be tested; relay.js does the network.

// Session code ----------------------------------------------------------------------

// Letters that are easy to say and to read: no G (said differently in Czech and English),
// I/L (look like 1 and each other), O/Q (look like 0), W (long to say). 20^4 = 160 000 codes.
export const CODE_ALPHABET = "ABCDEFHJKMNPRSTUVXYZ";
export const CODE_LENGTH = 4;

/** A random session code; `random` returns numbers in [0, 1) like Math.random. */
export function newCode(random = Math.random) {
    let code = "";
    for (let i = 0; i < CODE_LENGTH; i++) {
        code += CODE_ALPHABET[Math.floor(random() * CODE_ALPHABET.length)];
    }
    return code;
}

/** A typed code in its stored form (upper case, no spaces), or null when it cannot be a code. */
export function normalizeCode(text) {
    if (typeof text !== "string") return null;
    const code = text.replace(/\s+/g, "").toUpperCase();
    if (code.length !== CODE_LENGTH) return null;
    return [...code].every((letter) => CODE_ALPHABET.includes(letter)) ? code : null;
}

// ntfy topics are public: the prefix keeps our codes apart from other apps' topics,
// and the code itself is the only secret.
const TOPIC_PREFIX = "krtkuv-zpevnik-session-";

/** The relay topic that the devices of a session share. */
export function topicFor(code) {
    return TOPIC_PREFIX + code;
}

// Join link --------------------------------------------------------------------------

/** The link a phone camera opens to join: the page at `pageUrl` with the code and no song. */
export function joinLink(pageUrl, code) {
    const url = new URL(pageUrl);
    url.hash = "";
    url.search = "?session=" + code;
    return url.href;
}

/** The session code in a page's query string (`location.search`), or null. */
export function codeFromSearch(search) {
    return normalizeCode(new URLSearchParams(search).get("session"));
}

// Stored session ---------------------------------------------------------------------

export const ROLES = ["leader", "follower"];

/** A stored session as `{ role, code }`, or null when nothing valid is stored. */
export function parseSession(stored) {
    if (!stored || !ROLES.includes(stored.role)) return null;
    const code = normalizeCode(stored.code);
    return code ? { role: stored.role, code } : null;
}

// Sent songs -------------------------------------------------------------------------

/** The relay message text for sending a song; `now` is the sender's clock in ms. */
export function encodeSend({ songId, versionId }, now = Date.now()) {
    return JSON.stringify({ song: songId, version: versionId ?? null, sent: now });
}

/** A relay message text as `{ songId, versionId, sent }`, or null when it is not a sent song. */
export function decodeSend(text) {
    let data;
    try {
        data = JSON.parse(text);
    } catch {
        return null;
    }
    if (!data || typeof data.song !== "string" || !data.song || typeof data.sent !== "number") return null;
    const versionId = typeof data.version === "string" && data.version ? data.version : null;
    return { songId: data.song, versionId, sent: data.sent };
}

/** An ntfy event (the JSON of one stream event) as a sent song with its relay `id` and `time` (s), or null. */
export function parseRelayEvent(data) {
    let event;
    try {
        event = JSON.parse(data);
    } catch {
        return null;
    }
    if (!event || event.event !== "message" || typeof event.id !== "string") return null;
    const send = decodeSend(event.message);
    return send ? { id: event.id, time: event.time, ...send } : null;
}

/** Whether a route `{ songId, versionId }` shows the sent song; a missing version on either side matches any. */
export function showsSend(route, send) {
    if (!send || route.songId !== send.songId) return false;
    return !send.versionId || !route.versionId || route.versionId === send.versionId;
}

/**
 * Whether a newer `send` should open its song on this device. Not when this device opened it
 * before (`seenId`, the relay id; a reload replays the newest send), when it is this device's
 * own send coming back (`ownSent`, the sent time of its last send), or when `route` shows it.
 * Leaders open each other's sends too, so co-Leaders stay on one song.
 */
export function shouldOpenSend(send, { seenId, ownSent, route }) {
    if (send.id === seenId || send.sent === ownSent) return false;
    return !showsSend(route, send);
}

/**
 * Whether `send` should replace `last` (the send applied before, or null). The relay's clock
 * orders sends from different Leaders; it counts whole seconds, so within one second the
 * sender's own clock decides. The relay may deliver a message twice or out of order.
 */
export function isNewerSend(send, last) {
    if (!last) return true;
    if (send.id === last.id) return false;
    if (send.time !== last.time) return send.time > last.time;
    return send.sent > last.sent;
}
