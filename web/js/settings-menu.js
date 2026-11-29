// Settings menu ----------------------------------------------------------------
// A modal opened from the gear in either top bar. It opens on a list of settings; a
// setting with more to it (the tuner) is a page of its own, reached from the list and
// left with the back arrow in the title bar. Closing the modal always returns to the list.
// The session code chips in the top bars open the modal straight on the session page.

import { onRouteChange } from "./router.js";
import { joinLink } from "./session.js";
import * as settings from "./settings.js";

const STATUS_TEXT = {
    connecting: "Připojuji se…",
    connected: "Připojeno. Písně od Leadera se otevřou samy.",
    offline: "Odpojeno, zkusím se připojit znovu…",
};

/** The join link as a QR code in SVG, drawn in the current colour (`qrcode` is web/vendor/qrcode.js). */
function qrSvg(text) {
    const qr = qrcode(0, "M");
    qr.addData(text);
    qr.make();
    const size = qr.getModuleCount();
    const quiet = 2; // modules of empty margin around the code
    let path = "";
    for (let row = 0; row < size; row++) {
        for (let col = 0; col < size; col++) {
            if (qr.isDark(row, col)) path += `M${col + quiet} ${row + quiet}h1v1h-1z`;
        }
    }
    const box = size + 2 * quiet;
    return `<svg viewBox="0 0 ${box} ${box}" shape-rendering="crispEdges" aria-hidden="true"><path d="${path}"/></svg>`;
}

/**
 * `tuner` is what setupTuner() returns: the microphone runs only while the tuner page is shown.
 * `session` is what setupSession() returns.
 */
export function setupSettingsMenu({ tuner, session }) {
    const dialog = document.getElementById("settings-dialog");
    const title = document.getElementById("settings-title");
    const back = document.getElementById("settings-back");

    const pages = {
        root: { element: document.getElementById("settings-root"), title: "Nastavení" },
        tuner: { element: document.getElementById("settings-tuner"), title: "Ladička" },
        session: { element: document.getElementById("settings-session"), title: "Session" },
    };

    function show(name) {
        for (const [pageName, page] of Object.entries(pages)) {
            page.element.classList.toggle("hidden", pageName !== name);
        }
        title.textContent = pages[name].title;
        back.classList.toggle("hidden", name === "root");
        if (name === "tuner") tuner.start();
        else tuner.stop();
    }
    document.getElementById("open-tuner").addEventListener("click", () => show("tuner"));
    document.getElementById("open-session").addEventListener("click", () => show("session"));

    // Session page: one block per state (none, Leader, Follower)
    const sessionStates = {
        none: document.getElementById("session-none"),
        leader: document.getElementById("session-leader"),
        follower: document.getElementById("session-follower"),
    };
    const codeInput = document.getElementById("session-code-input");
    const codeError = document.getElementById("session-code-error");
    const qrBox = document.getElementById("session-qr");
    let qrCode = null; // the code the QR shows now, so it is drawn only when the code changes

    function showSession() {
        const current = session.get();
        const role = current?.role ?? "none";
        for (const [name, element] of Object.entries(sessionStates)) {
            element.classList.toggle("hidden", name !== role);
        }
        document.getElementById("session-summary").textContent = current?.code ?? "";
        for (const big of document.querySelectorAll(".session-code-big")) big.textContent = current?.code ?? "";
        if (role === "leader" && qrCode !== current.code) {
            qrCode = current.code;
            const link = joinLink(location.href, current.code);
            qrBox.innerHTML = qrSvg(link);
            qrBox.title = link;
        }
        if (role === "follower") document.getElementById("session-status").textContent = STATUS_TEXT[session.status()];
    }
    session.onChange(showSession);
    showSession();

    // `action` is session.follow or session.leadWith; it returns false for a code that is not valid
    function useTypedCode(action) {
        const ok = action(codeInput.value);
        codeError.classList.toggle("hidden", ok);
        if (ok) codeInput.value = "";
    }
    document.getElementById("session-lead").addEventListener("click", () => session.lead());
    document.getElementById("session-follow").addEventListener("click", () => useTypedCode(session.follow));
    document.getElementById("session-lead-code").addEventListener("click", () => useTypedCode(session.leadWith));
    codeInput.addEventListener("keydown", (event) => {
        if (event.key === "Enter") useTypedCode(session.follow);
    });
    codeInput.addEventListener("input", () => codeError.classList.add("hidden"));
    document.getElementById("session-renew").addEventListener("click", () => session.renewCode());
    for (const leave of document.querySelectorAll(".session-leave")) {
        leave.addEventListener("click", () => session.leave());
    }

    // Theme choice
    const choices = document.querySelectorAll("#theme-choice .segment");
    function showTheme() {
        for (const choice of choices) {
            choice.setAttribute("aria-pressed", String(choice.dataset.choice === settings.getTheme()));
        }
    }
    for (const choice of choices) {
        choice.addEventListener("click", () => {
            settings.setTheme(choice.dataset.choice);
            showTheme();
        });
    }

    // Opening and closing
    function open(page) {
        if (dialog.open) return;
        show(page);
        showTheme();
        dialog.showModal();
    }
    for (const button of document.querySelectorAll(".settings-toggle")) {
        button.addEventListener("click", () => open("root"));
    }
    for (const chip of document.querySelectorAll(".session-chip")) {
        chip.addEventListener("click", () => open("session"));
    }
    // The `close` event comes a task later (and not at all in a hidden page), so the microphone
    // is released here; Escape, which closes the dialog by itself, is covered by the event.
    function close() {
        dialog.close();
        tuner.stop();
    }
    back.addEventListener("click", () => show("root"));
    document.getElementById("settings-close").addEventListener("click", close);
    // Only the backdrop is the dialog itself; everything inside sits in .dialog-body
    dialog.addEventListener("click", (event) => {
        if (event.target === dialog) close();
    });
    dialog.addEventListener("close", () => tuner.stop());
    // Back and forward buttons change the page behind the modal
    onRouteChange(close);
}
