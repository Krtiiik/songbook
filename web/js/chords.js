// Chord diagrams ---------------------------------------------------------------
// Shapes come from chords.json, built from chords/*.toml by bin/chords.py:
// {notes, prefixes, aliases, instruments: {name: {tuning, slashBass, chords: {name: [shapes]}}}}.
// A shape has absolute frets per string from the lowest (-1 muted, 0 open), fingers, barres as
// [fret, from string, to string] and the fret the diagram starts at.

import { noteSemitone, parseChord } from "./transpose.js";

const DIAGRAM_FRETS = 4; // frets a diagram shows; a shape fits in them
const SLASH_STRINGS = 3; // a derived slash chord puts its bass on one of this many lowest strings
const MIN_SOUNDING = 3; // strings that must still sound in a derived slash chord

let chordDb = null;

async function loadChordDb() {
    chordDb ??= await fetch("chords.json").then((response) => response.json());
    return chordDb;
}

// Lookup ----------------------------------------------------------------------
// Keep in step with bin/chords.py; both must pass tests/chord_cases.json.

function positionOf(frets) {
    const fretted = frets.filter((fret) => fret > 0);
    return fretted.length === 0 || Math.max(...fretted) <= DIAGRAM_FRETS ? 1 : Math.min(...fretted);
}

/** The library's name of the chord without its bass and the bass semitone, or null for no chord. */
export function canonicalChord(db, name) {
    const chord = parseChord(name);
    if (!chord) return null;
    let suffix = chord.suffix;
    let bass = null;
    if (chord.bass !== null) {
        bass = noteSemitone(chord.bass);
        if (bass === null) suffix += "/" + chord.bass; // not a bass note but a Czech added note (Esus4/7)
    }
    const prefix = db.prefixes.find(([start]) => suffix.startsWith(start));
    if (prefix) suffix = prefix[1] + suffix.slice(prefix[0].length);
    suffix = db.aliases[suffix] ?? suffix;
    return { name: db.notes[noteSemitone(chord.root)] + suffix, bass };
}

/** The shape with the bass on one of the lowest strings (in reach of the other fingers) and the strings below it muted, or null. */
export function deriveSlash(shape, bass, tuning) {
    const frets = shape.frets;
    const lowest = frets.findIndex((fret) => fret >= 0);
    if (lowest >= 0 && (tuning[lowest] + frets[lowest]) % 12 === bass) return shape; // the bass already sounds lowest
    for (let string = 0; string < Math.min(SLASH_STRINGS, frets.length); string++) {
        const fret = (((bass - tuning[string]) % 12) + 12) % 12;
        const others = frets.slice(string + 1).filter((f) => f > 0); // strings below the bass are muted
        const reach = fret > 0 ? [...others, fret] : others;
        if (reach.length > 0 && Math.max(...reach) - Math.min(...reach) >= DIAGRAM_FRETS) continue;
        if (shape.position === 1 && fret > DIAGRAM_FRETS) continue; // a shape at the nut stays there
        const next = [...Array(string).fill(-1), fret, ...frets.slice(string + 1)];
        if (next.filter((f) => f >= 0).length < MIN_SOUNDING) continue;
        const barres = [];
        for (const [barreFret, from, to] of shape.barres ?? []) {
            const start = next[string] < barreFret ? Math.max(from, string + 1) : Math.max(from, string);
            let held = true;
            for (let i = start; i <= to; i++) held &&= next[i] >= barreFret;
            if (to > start && held) barres.push([barreFret, start, to]);
        }
        const derived = { frets: next, position: positionOf(next) };
        if (barres.length > 0) derived.barres = barres;
        return derived;
    }
    return null;
}

/**
 * The shapes of a chord, default first, as {name, shapes, bass}, or null when there are none. A slash chord
 * without shapes of its own gets shapes derived from its chord; when none can be derived, it gets the chord's
 * shapes and `bass` names the bass note they leave out.
 */
export function findChord(db, chordName, instrument = "guitar") {
    const parsed = canonicalChord(db, chordName);
    if (!parsed) return null;
    const data = db.instruments[instrument];
    const shapes = data.chords[parsed.name];
    if (parsed.bass === null) return shapes ? { name: parsed.name, shapes, bass: null } : null;

    const slash = `${parsed.name}/${db.notes[parsed.bass]}`;
    if (data.chords[slash]) return { name: slash, shapes: data.chords[slash], bass: null };
    if (!shapes) return null;
    if (data.slashBass) {
        const derived = [];
        for (const shape of shapes) {
            const next = deriveSlash(shape, parsed.bass, data.tuning);
            if (next && !derived.some((d) => d.frets.join() === next.frets.join())) derived.push(next);
        }
        if (derived.length > 0) return { name: slash, shapes: derived, bass: null };
    }
    return { name: parsed.name, shapes, bass: db.notes[parsed.bass] };
}

// Drawing ---------------------------------------------------------------------

// The default shape in SVGuitar's format (string 6 is the low E, frets counted from the position)
function svguitarChord(shape) {
    const strings = shape.frets.length;
    const relative = (fret) => (fret <= 0 ? fret : fret - shape.position + 1);
    return {
        fingers: shape.frets.map((fret, i) => [strings - i, fret < 0 ? "x" : relative(fret)]),
        barres: (shape.barres ?? []).map(([fret, from, to]) => ({
            fret: relative(fret), fromString: strings - from, toString: strings - to,
        })),
        position: shape.position,
    };
}

function drawDiagram(container, chordName) {
    const chord = findChord(chordDb, chordName);
    if (!chord) {
        container.append(Object.assign(document.createElement("div"), {
            className: "chord-diagram-missing",
            textContent: "?",
        }));
        return;
    }

    new svguitar.SVGuitarChord(container)
        .chord(svguitarChord(chord.shapes[0]))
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
