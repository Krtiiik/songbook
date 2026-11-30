// Chord box -------------------------------------------------------------------
// The "Akordy" popover of a song: a diagram of each chord as shown (i.e. transposed) for the
// instrument the reader picked. Tapping a diagram steps to the chord's next shape; the steps last
// while the song is on show, and a new song starts with the default shapes.

import { findChord } from "./chord-library.js";
import { diagramSvg } from "./diagram.js";
import * as settings from "./settings.js";

const INSTRUMENTS = ["guitar", "ukulele"]; // instruments of chords.json

const diagramsBox = document.getElementById("chord-diagrams");
const instrumentChips = document.querySelectorAll("#chord-instruments .instrument");

let chordDb = null;
let chordNames = [];
const chosen = new Map(); // "<instrument> <chord>" -> index of the shape on show

/** Forget which shapes the reader stepped to, so that a new song starts with the default shapes. */
export function forgetChosenShapes() {
    chosen.clear();
}

function instrument() {
    const name = settings.getChordInstrument();
    return INSTRUMENTS.includes(name) ? name : "guitar";
}

function element(tag, className, textContent = "") {
    return Object.assign(document.createElement(tag), { className, textContent });
}

function diagramOf(name, instrumentName) {
    const chord = findChord(chordDb, name, instrumentName);
    const shapes = chord?.shapes ?? [];
    const key = `${instrumentName} ${name}`;
    const wrapper = element(shapes.length > 1 ? "button" : "div", "chord-diagram");
    const drawing = element("div", "chord-diagram-drawing");
    const count = element("div", "chord-diagram-count");

    const show = () => {
        const index = chosen.get(key) ?? 0;
        drawing.innerHTML = diagramSvg(shapes[index], { fingers: true });
        count.textContent = `${index + 1}/${shapes.length}`;
    };
    if (shapes.length === 0) {
        drawing.append(element("div", "chord-diagram-missing", "?"));
    } else {
        show();
    }
    if (shapes.length > 1) {
        wrapper.title = "Další tvar";
        wrapper.addEventListener("click", () => {
            chosen.set(key, ((chosen.get(key) ?? 0) + 1) % shapes.length);
            show();
        });
    }

    wrapper.append(drawing, element("div", "chord-diagram-label", name));
    // The shape is the plain chord when no string can take the bass
    if (chord?.bass) wrapper.append(element("div", "chord-diagram-note", `bez basu ${chord.bass}`));
    if (shapes.length > 1) wrapper.append(count);
    return wrapper;
}

/** Fill the chord box with diagrams of the given chords (as currently displayed, i.e. transposed). */
export async function renderChordDiagrams(names) {
    chordNames = names;
    chordDb ??= await fetch("chords.json").then((response) => response.json());
    const current = instrument();
    for (const chip of instrumentChips) chip.setAttribute("aria-pressed", String(chip.dataset.instrument === current));
    diagramsBox.replaceChildren(...names.map((name) => diagramOf(name, current)));
}

/** Let the instrument chips of the chord box switch the diagrams between guitar and ukulele. */
export function setupChordBox() {
    for (const chip of instrumentChips) {
        chip.addEventListener("click", () => {
            settings.setChordInstrument(chip.dataset.instrument);
            renderChordDiagrams(chordNames);
        });
    }
}
