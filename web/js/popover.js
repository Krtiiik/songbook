// Toggled boxes (version, transpose, zoom, chords) -----------------------------------
// A button toggles its box; clicking anywhere else or pressing Escape closes it.
// A box with the `slide` class animates out too: it keeps showing (as `.closing`) for
// SLIDE_OUT_MS before it is hidden. Opening needs no help, the CSS animation restarts
// whenever the box stops being `display: none`.

const SLIDE_OUT_MS = 85; // keep in step with `slide-up` in base.css

const popovers = [];

export function popover(button, box, { onOpen = () => {}, onClose = () => {} } = {}) {
    let hideTimer = null;

    const instance = {
        isOpen: () => !box.classList.contains("hidden") && hideTimer === null,
        open() {
            if (instance.isOpen()) return;
            closeAll(instance);
            clearTimeout(hideTimer);
            hideTimer = null;
            box.classList.remove("hidden", "closing");
            button.classList.add("open");
            button.setAttribute("aria-expanded", "true");
            onOpen();
        },
        close() {
            if (!instance.isOpen()) return;
            button.classList.remove("open");
            button.setAttribute("aria-expanded", "false");

            const hide = () => {
                hideTimer = null;
                box.classList.add("hidden");
                box.classList.remove("closing");
                onClose();
            };
            const animate = box.classList.contains("slide")
                && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
            if (animate) {
                box.classList.add("closing");
                hideTimer = setTimeout(hide, SLIDE_OUT_MS);
            } else {
                hide();
            }
        },
        toggle: () => (instance.isOpen() ? instance.close() : instance.open()),
        // Whether a click went through the box or its button (the click's composedPath)
        isOnPath: (path) => path.includes(box) || path.includes(button),
    };

    button.addEventListener("click", instance.toggle);
    popovers.push(instance);
    return instance;
}

export function closeAll(except = null) {
    popovers.filter((p) => p !== except).forEach((p) => p.close());
}

// The path is fixed when the click starts, so a click whose element a handler has already replaced (a chord
// diagram stepping to its next shape) still counts as inside its box
document.addEventListener("click", (event) => {
    const path = event.composedPath();
    popovers.filter((p) => !p.isOnPath(path)).forEach((p) => p.close());
});

document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeAll();
});
