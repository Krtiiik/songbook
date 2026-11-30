// Tuning ------------------------------------------------------------------------
// What the tuner shows for a pitch: the strings of each instrument, which string or
// note a frequency is closest to (or the locked string), how close is "in tune",
// and the short history of readings drawn as the pitch trace. No DOM here.

const REFERENCE_FREQUENCY = 440; // Hz, A4

export const TUNING = {
    inTuneCents: 5, // closer than this is in tune
    closeCents: 20, // closer than this is nearly in tune
    traceMs: 4000, // ms of history the pitch trace shows
    traceGapMs: 250, // ms without a reading that breaks the trace line
};

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

// Strings from the lowest-sounding one as a player names them; chromatic has none (any note)
export const INSTRUMENTS = {
    guitar: ["E2", "A2", "D3", "G3", "B3", "E4"],
    bass: ["E1", "A1", "D2", "G2"],
    ukulele: ["G4", "C4", "E4", "A4"],
    violin: ["G3", "D4", "A4", "E5"],
    cello: ["C2", "G2", "D3", "A3"],
    banjo: ["G4", "D3", "G3", "B3", "D4"],
    mandolin: ["G3", "D4", "A4", "E5"],
    chromatic: [],
};

/** Returns the frequency in Hz of a note name such as "A4" or "F#2". */
export function noteFrequency(note) {
    const match = /^([A-G]#?)(\d+)$/.exec(note);
    const semitonesFromA4 = NOTE_NAMES.indexOf(match[1]) - 9 + (Number(match[2]) - 4) * 12;
    return REFERENCE_FREQUENCY * Math.pow(2, semitonesFromA4 / 12);
}

/** Returns the strings of an instrument as { name, frequency }; unknown instruments have none. */
export function instrumentStrings(instrument) {
    return (INSTRUMENTS[instrument] ?? []).map((name) => ({ name, frequency: noteFrequency(name) }));
}

const centsBetween = (frequency, target) => 1200 * Math.log2(frequency / target);

function closestNote(frequency) {
    const noteNumber = 12 * Math.log2(frequency / REFERENCE_FREQUENCY) + 49;
    const rounded = Math.round(noteNumber);
    return {
        name: NOTE_NAMES[(((rounded + 8) % 12) + 12) % 12] + Math.floor((rounded + 8) / 12),
        string: null,
        cents: Math.round((noteNumber - rounded) * 100),
    };
}

/**
 * Returns what a frequency is tuned against: { name, string, cents }. `string` is the index of
 * the string in `strings` (null in chromatic mode). A locked string is always the target, however
 * far off; otherwise the closest string, or the closest note when there are no strings.
 */
export function findTarget(frequency, strings, lockedString = null) {
    if (lockedString !== null && strings[lockedString]) {
        const { name, frequency: target } = strings[lockedString];
        return { name, string: lockedString, cents: Math.round(centsBetween(frequency, target)) };
    }
    if (!strings.length) return closestNote(frequency);
    let best = null;
    strings.forEach(({ name, frequency: target }, string) => {
        const cents = Math.round(centsBetween(frequency, target));
        if (!best || Math.abs(cents) < Math.abs(best.cents)) best = { name, string, cents };
    });
    return best;
}

/** Returns "good" (in tune), "ok" (nearly) or "bad" for a distance in cents. */
export function closeness(cents) {
    const distance = Math.abs(cents);
    return distance < TUNING.inTuneCents ? "good" : distance < TUNING.closeCents ? "ok" : "bad";
}

/** Returns what the player does with the peg: "tighten" when flat, "loosen" when sharp, "none" when in tune. */
export function pegDirection(cents) {
    if (closeness(cents) === "good") return "none";
    return cents < 0 ? "tighten" : "loosen";
}

/** Splits a note name into the parts the readout sets apart: "C#4" -> { letter: "C", sharp: true, octave: "4" }. */
export function noteParts(name) {
    const [, letter, sharp, octave] = /^([A-G])(#?)(\d+)$/.exec(name);
    return { letter, sharp: Boolean(sharp), octave };
}

/**
 * Returns the name of the microphone the tuner listens to, from its track label, without
 * the "Default - " prefix and the USB "(vendor:product)" ids that Chrome adds. The browser
 * remembers a microphone per site, so the name shows when a silent one was picked.
 */
export function microphoneName(label) {
    return (label ?? "")
        .replace(/^(Default|Communications) - /, "")
        .replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)$/i, "")
        .trim();
}

/**
 * The readings of the last few seconds, for the pitch trace. Readings form runs: a run
 * ends when the target note changes or no reading came for a while, so the line breaks there.
 */
export class PitchTrace {
    constructor() {
        this.runs = []; // [{ name, points: [{ time, cents }] }], oldest first
        this.lastTime = -Infinity;
    }

    clear() {
        this.runs = [];
        this.lastTime = -Infinity;
    }

    /** Adds a reading of `cents` from note `name` taken at `time` ms. */
    push(time, name, cents) {
        const run = this.runs.at(-1);
        if (!run || run.name !== name || time - this.lastTime > TUNING.traceGapMs) {
            this.runs.push({ name, points: [{ time, cents }] });
        } else {
            run.points.push({ time, cents });
        }
        this.lastTime = time;
    }

    /** Drops readings older than the trace shows at `now` ms; returns the runs still visible. */
    visible(now) {
        const oldest = now - TUNING.traceMs;
        for (const run of this.runs) {
            // Keep one point before the edge so the line runs out of the trace instead of ending short
            const firstKept = run.points.findIndex((point) => point.time >= oldest);
            if (firstKept === -1) run.points = run.points.slice(-1);
            else if (firstKept > 1) run.points = run.points.slice(firstKept - 1);
        }
        this.runs = this.runs.filter((run) => run.points.at(-1).time >= oldest);
        return this.runs;
    }
}
