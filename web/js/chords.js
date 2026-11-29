// Chord diagrams ---------------------------------------------------------------
// Diagrams come from chords.json ({root: {suffix: [variants]}}, sharp roots only)
// and are drawn with SVGuitar (global `svguitar`, loaded by a classic script tag).

import { noteSemitone, parseChord } from "./transpose.js";

const DB_ROOTS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

let chordDb = null;

async function loadChordDb() {
    chordDb ??= await fetch("chords.json").then((response) => response.json());
    return chordDb;
}

// Other spellings of suffixes in chords.json; keep in step with bin/pdf.py. Czech songbooks write `maj` alone
// for maj7, mean the four-note grip by `dim`, write `7+` for maj7 (but `+7` is aug7) and put added notes
// after a slash (Esus4/7, F#mi7/5b).
// Minor `mi`/`min` becomes `m` first.
const SUFFIX_ALIASES = {
    maj: "maj7", "7maj": "maj7", "7+": "maj7", "m7+": "mmaj7", "+": "aug", "+7": "aug7", dim: "dim7",
    sus: "sus4", 4: "sus4", 2: "sus2", add2: "add9",
    "sus4/7": "7sus4", "7/9": "9", "m7/5b": "m7b5", "7/5b": "7b5", "7/5+": "aug7",
};
const MINOR = /^min?/;

/** The first chords.json variant for a chord name, or null. */
export function findDiagram(db, chordName) {
    const chord = parseChord(chordName);
    if (!chord) return null;

    const entry = db[DB_ROOTS[noteSemitone(chord.root)]];
    let suffix = chord.suffix;
    let bassSemitone = null;
    if (chord.bass !== null) {
        bassSemitone = noteSemitone(chord.bass);
        if (bassSemitone === null) suffix += "/" + chord.bass; // not a bass note but a Czech added note (Esus4/7)
    }
    suffix = suffix.replace(MINOR, "m");
    suffix = SUFFIX_ALIASES[suffix] ?? suffix;

    // Slash chord if there is a diagram for it, the plain chord otherwise
    const candidates = bassSemitone === null ? [suffix] : [`${suffix}/${DB_ROOTS[bassSemitone]}`, suffix];
    const variants = candidates.map((key) => entry?.[key]).find((v) => Array.isArray(v) && v.length > 0);
    if (!variants) return null;

    // First variant only; SVGuitar requires `barres`
    return { barres: [], ...variants[0] };
}

function drawDiagram(container, chordName) {
    const chord = findDiagram(chordDb, chordName);
    if (!chord) {
        container.append(Object.assign(document.createElement("div"), {
            className: "chord-diagram-missing",
            textContent: "?",
        }));
        return;
    }

    new svguitar.SVGuitarChord(container)
        .chord(chord)
        .configure({
            frets: 4,
            tuning: ["E", "A", "D", "G", "B", "e"],
            fretLabelPosition: "right",
            fixedDiagramPosition: true,
            showFretMarkers: true,
            fingerSize: 0.9,
            barreChordRadius: 0.6,
            sidePadding: 0.2,
            tuningsFontSize: 25,
        })
        .draw();
}

/** Fill the box with diagrams of the given chords (as currently displayed, i.e. transposed). */
export async function renderChordDiagrams(box, chordNames) {
    await loadChordDb();
    box.replaceChildren();

    for (const name of chordNames) {
        const wrapper = document.createElement("div");
        wrapper.className = "chord-diagram";
        drawDiagram(wrapper, name);

        const label = document.createElement("div");
        label.className = "chord-diagram-label";
        label.textContent = name;
        wrapper.append(label);

        box.append(wrapper);
    }
}
