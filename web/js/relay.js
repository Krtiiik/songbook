// Session relay ------------------------------------------------------------------------
// Sends and receives session messages through the public ntfy.sh server, so a static site
// can link devices without a server of its own. ntfy keeps messages for 12 hours and gives
// no delivery guarantee: a receiver orders and skips messages itself (session.js).

import { parseRelayEvent, topicFor } from "./session.js";

const SERVER = "https://ntfy.sh";
const RETRY_DELAY = 3000; // ms before reconnecting after the stream fails

/** Publishes a message text to the session's topic; resolves with the relay's `{ id, time }`, rejects on failure. */
export async function publish(code, text) {
    const response = await fetch(`${SERVER}/${topicFor(code)}`, { method: "POST", body: text });
    if (!response.ok) throw new Error(`relay answered ${response.status}`);
    const { id, time } = await response.json();
    return { id, time };
}

/** The newest message on the topic as a parsed relay event, or null when the topic has none. */
async function latest(topic) {
    const response = await fetch(`${SERVER}/${topic}/json?poll=1&since=latest`);
    if (!response.ok) throw new Error(`relay answered ${response.status}`);
    const lines = (await response.text()).split("\n").filter(Boolean);
    return lines.length ? parseRelayEvent(lines.at(-1)) : null;
}

/**
 * Listens to the session's topic. Calls `onSend` with each sent song (the newest one already
 * on the topic first) and `onStatus` with "connecting", "connected" or "offline".
 * Returns a function that stops listening.
 *
 * The stream's own `since=latest` replays every cached message, so the newest one is polled
 * first and the stream opens after it. After a failure the stream is opened anew the same way
 * instead of letting EventSource reconnect, which would replay what came since the first poll.
 */
export function subscribe(code, { onSend, onStatus }) {
    const topic = topicFor(code);
    let source = null;
    let retry = null;
    let stopped = false;
    let polling = false;

    async function connect() {
        onStatus("connecting");
        polling = true;
        let since = Math.floor(Date.now() / 1000); // unix s: nothing older than this poll
        try {
            const send = await latest(topic);
            polling = false;
            if (stopped) return;
            if (send) {
                since = send.id;
                onSend(send);
            }
        } catch {
            polling = false;
            if (!stopped) fail();
            return;
        }
        source = new EventSource(`${SERVER}/${topic}/sse?since=${since}`);
        source.addEventListener("open", () => onStatus("connected"));
        source.addEventListener("message", (event) => {
            const send = parseRelayEvent(event.data);
            if (send) onSend(send);
        });
        source.addEventListener("error", fail);
    }

    function fail() {
        source?.close();
        source = null;
        if (stopped) return;
        onStatus("offline");
        clearTimeout(retry);
        retry = setTimeout(connect, RETRY_DELAY);
    }

    // A phone that wakes up or gets its signal back reconnects at once
    function reconnectNow() {
        if (stopped || polling || source) return;
        clearTimeout(retry);
        connect();
    }
    function onVisible() {
        if (document.visibilityState === "visible") reconnectNow();
    }
    window.addEventListener("online", reconnectNow);
    document.addEventListener("visibilitychange", onVisible);

    connect();
    return () => {
        stopped = true;
        clearTimeout(retry);
        source?.close();
        window.removeEventListener("online", reconnectNow);
        document.removeEventListener("visibilitychange", onVisible);
    };
}
