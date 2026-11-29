// Session mode on the page ---------------------------------------------------------------
// Keeps this device's session (Leader or Follower), connects Followers to the relay and opens
// each song the Leader sends, and drives the session button of the song view and the code
// chips in the top bars. The settings menu starts, joins and leaves sessions through the
// object setupSession() returns.

import { publish, subscribe } from "./relay.js";
import { currentRoute, goToSong, onRouteChange } from "./router.js";
import { codeFromSearch, encodeSend, isNewerSend, newCode, normalizeCode, parseSession } from "./session.js";
import * as settings from "./settings.js";
import { onSongShown, shownSong } from "./views/song.js";

const button = document.getElementById("session-button");
const chips = document.querySelectorAll(".session-chip");

const SENT_MS = 1500; // how long the Leader's button shows the check after a send
const FAILED_MS = 4000; // how long it shows a failed send before it offers to send again

// Button texts for each role and state (the contract is in base.css, "Session button")
const BUTTON_LABELS = {
    leader: {
        idle: "Poslat píseň všem v relaci",
        current: "Píseň je poslaná, poslat znovu",
        sending: "Posílám píseň…",
        sent: "Píseň odeslána",
        failed: "Píseň se nepodařilo poslat, zkusit znovu",
    },
    follower: {
        none: "",
        current: "Na poslanou píseň",
        away: "Na novou poslanou píseň",
        offline: "Odpojeno, připojuji se…",
    },
};

/** Whether the route shows the sent song (a send without a version matches any version). */
function showsSend(route, send) {
    if (!send || route.songId !== send.songId) return false;
    return !send.versionId || !route.versionId || route.versionId === send.versionId;
}

/** Starts session mode for the page; returns the controls the settings menu uses. */
export function setupSession() {
    let session = parseSession(settings.getSession());
    let status = "offline"; // Follower's relay connection: "connecting", "connected" or "offline"
    let lastSend = null; // the newest send a Follower got, { id, time, songId, versionId, sent }
    let leaderState = "idle"; // "idle", or "sending", "sent" or "failed" while a send shows
    let leaderSent = null; // the song this Leader sent last, { songId, versionId }
    let leaderTimer = null;
    let unsubscribe = null;
    const listeners = new Set();

    function changed() {
        render();
        for (const listener of listeners) listener();
    }

    // Following -----------------------------------------------------------------------

    function receive(send) {
        if (!isNewerSend(send, lastSend)) return;
        lastSend = send;
        // A reload replays the newest send: open it only when it was not opened before
        if (send.id !== settings.getSeenSend()) {
            settings.setSeenSend(send.id);
            if (!showsSend(currentRoute(), send)) goToSong(send.songId, send.versionId);
        }
        changed();
    }

    function connect() {
        unsubscribe?.();
        unsubscribe = null;
        lastSend = null;
        if (session?.role !== "follower") return;
        unsubscribe = subscribe(session.code, {
            onSend: receive,
            onStatus: (value) => {
                status = value;
                changed();
            },
        });
    }

    function start(role, code) {
        session = { role, code };
        settings.setSession(session);
        if (role === "leader") settings.setLeaderCode(code);
        else settings.setSeenSend(null); // a new Follower opens the newest send, even one seen before
        leaderState = "idle";
        leaderSent = null;
        connect();
        changed();
    }

    // Leading -------------------------------------------------------------------------

    function setLeaderState(state, ms = 0) {
        clearTimeout(leaderTimer);
        leaderState = state;
        if (ms) leaderTimer = setTimeout(() => setLeaderState("idle"), ms);
        render();
    }

    async function send() {
        const song = shownSong();
        if (!song || leaderState === "sending") return;
        setLeaderState("sending");
        try {
            await publish(session.code, encodeSend({ songId: song.id, versionId: song.versionId }));
            leaderSent = { songId: song.id, versionId: song.versionId };
            setLeaderState("sent", SENT_MS);
        } catch (error) {
            console.error(error);
            setLeaderState("failed", FAILED_MS);
        }
    }

    // Button and chips ----------------------------------------------------------------

    // The route as shown: a route without a version shows the version the song view picked
    function shownRoute() {
        const route = currentRoute();
        const song = shownSong();
        if (!route.versionId && song?.id === route.songId) return { ...route, versionId: song.versionId };
        return route;
    }

    // Quiet while the Leader shows the song sent last, so a new song stands out as not sent yet
    function leaderButtonState() {
        if (leaderState !== "idle") return leaderState;
        return showsSend(shownRoute(), leaderSent) ? "current" : "idle";
    }

    function followerState() {
        if (!lastSend) return status === "offline" ? "offline" : "none";
        if (status === "offline") return "offline";
        return showsSend(currentRoute(), lastSend) ? "current" : "away";
    }

    function render() {
        button.classList.toggle("hidden", !session);
        for (const chip of chips) {
            chip.classList.toggle("hidden", !session);
            chip.dataset.role = session?.role ?? "";
            chip.querySelector(".session-code").textContent = session?.code ?? "";
        }
        if (!session) return;
        const state = session.role === "leader" ? leaderButtonState() : followerState();
        button.dataset.role = session.role;
        button.dataset.state = state;
        button.disabled = state === "sending";
        button.setAttribute("aria-busy", String(state === "sending"));
        button.title = BUTTON_LABELS[session.role][state];
        button.setAttribute("aria-label", button.title);
    }

    button.addEventListener("click", () => {
        if (session?.role === "leader") send();
        else if (lastSend) goToSong(lastSend.songId, lastSend.versionId);
    });
    onRouteChange(render);
    onSongShown(render);

    // A join link (a scanned QR code) makes this device a Follower; the code leaves the URL
    const linked = codeFromSearch(location.search);
    if (linked) {
        history.replaceState(null, "", location.pathname + location.hash);
        start("follower", linked);
    } else {
        connect();
        render();
    }

    return {
        /** The current session as `{ role, code }`, or null. */
        get: () => session,
        /** The Follower's relay connection: "connecting", "connected" or "offline". */
        status: () => status,
        /** Leads a session with the code this device led last, or a new one. */
        lead() {
            start("leader", normalizeCode(settings.getLeaderCode()) ?? newCode());
        },
        /** Leads an existing session with a typed code (a co-Leader); returns false when the code is not valid. */
        leadWith(code) {
            const valid = normalizeCode(code);
            if (!valid) return false;
            start("leader", valid);
            return true;
        },
        /** Leads with a fresh code; Followers of the old code must join again. */
        renewCode() {
            start("leader", newCode());
        },
        /** Follows the session with a typed code; returns false when the code is not valid. */
        follow(code) {
            const valid = normalizeCode(code);
            if (!valid) return false;
            start("follower", valid);
            return true;
        },
        /** Leaves the session on this device. */
        leave() {
            session = null;
            settings.setSession(null);
            clearTimeout(leaderTimer);
            connect();
            changed();
        },
        /** Calls `listener` whenever the session, its connection or its last send changes. */
        onChange: (listener) => listeners.add(listener),
    };
}
