// Pitch -------------------------------------------------------------------------
// Finds the pitch of a microphone buffer (YIN method) and steadies the readings
// over time, so the tuner shows one calm value instead of every noisy frame.

const DETECTION = {
    minFrequency: 35, // Hz, below the lowest bass string (E1 = 41 Hz)
    maxFrequency: 1500, // Hz, above the highest violin string (E5 = 659 Hz) with room for overtones
    rmsThreshold: 0.003, // quieter input is ignored
    threshold: 0.15, // YIN dip that counts as periodic; higher accepts noisier sound
};

const STABILIZING = {
    historySize: 5, // readings in the median that removes single bad readings
    switchReadings: 3, // readings that must agree before a new note is shown
    sameNoteCents: 50, // readings closer than this belong to the same note
    smoothing: 0.35, // share of each new median taken into the shown value (0..1)
    holdMs: 1500, // ms the last value stays after the sound fades
};

// Detection ---------------------------------------------------------------------

/** Returns the fundamental frequency of the buffer in Hz, or null when it is too quiet or not periodic. */
export function detectPitch(buffer, sampleRate) {
    let sum = 0;
    for (let i = 0; i < buffer.length; i += 1) sum += buffer[i] * buffer[i];
    if (Math.sqrt(sum / buffer.length) < DETECTION.rmsThreshold) return null;

    const maxLag = Math.min(Math.ceil(sampleRate / DETECTION.minFrequency), Math.floor(buffer.length / 2));
    const minLag = Math.max(2, Math.floor(sampleRate / DETECTION.maxFrequency));
    const window = buffer.length - maxLag;

    // Cumulative mean normalized difference: near 0 at lags that are a whole period
    const difference = new Float32Array(maxLag + 1);
    difference[0] = 1;
    let runningSum = 0;
    for (let lag = 1; lag <= maxLag; lag += 1) {
        let value = 0;
        for (let i = 0; i < window; i += 1) {
            const delta = buffer[i] - buffer[i + lag];
            value += delta * delta;
        }
        runningSum += value;
        difference[lag] = runningSum ? (value * lag) / runningSum : 1;
    }

    // The first dip below the threshold is the period; later dips are its multiples
    let lag = minLag;
    while (lag < maxLag && difference[lag] >= DETECTION.threshold) lag += 1;
    if (lag >= maxLag) return null;
    while (lag + 1 < maxLag && difference[lag + 1] < difference[lag]) lag += 1;

    // Parabolic interpolation for a lag between samples
    const x1 = difference[lag - 1];
    const x2 = difference[lag];
    const x3 = difference[lag + 1];
    const curve = x1 + x3 - 2 * x2;
    const shift = curve ? (x1 - x3) / (2 * curve) : 0;
    return sampleRate / (lag + shift);
}

// Stabilizing -------------------------------------------------------------------

function median(values) {
    const sorted = [...values].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

const toCents = (frequency) => 1200 * Math.log2(frequency / 440);
const toFrequency = (cents) => 440 * Math.pow(2, cents / 1200);

/** Turns a stream of raw pitch readings into a steady value that ignores outliers and short gaps. */
export class PitchStabilizer {
    constructor() {
        this.reset();
    }

    reset() {
        this.value = null; // shown pitch, in cents from A4
        this.history = []; // recent readings of the shown note
        this.candidate = []; // readings of a different note that may replace it
        this.lastHeard = -Infinity;
    }

    /** Adds a reading (Hz, or null for no pitch) taken at `now` ms; returns the frequency to show, or null. */
    push(frequency, now) {
        if (!(frequency > 0)) {
            if (this.value !== null && now - this.lastHeard <= STABILIZING.holdMs) return toFrequency(this.value);
            this.reset();
            return null;
        }
        this.lastHeard = now;
        const cents = toCents(frequency);

        if (this.value !== null && Math.abs(cents - this.value) <= STABILIZING.sameNoteCents) {
            this.candidate = [];
            this.history.push(cents);
            if (this.history.length > STABILIZING.historySize) this.history.shift();
            this.value += STABILIZING.smoothing * (median(this.history) - this.value);
            return toFrequency(this.value);
        }

        // A different note (or an octave error) must repeat before it is shown
        if (this.candidate.length && Math.abs(cents - median(this.candidate)) > STABILIZING.sameNoteCents) {
            this.candidate = [];
        }
        this.candidate.push(cents);
        if (this.candidate.length >= STABILIZING.switchReadings) {
            this.history = this.candidate;
            this.candidate = [];
            this.value = median(this.history);
        }
        return this.value === null ? null : toFrequency(this.value);
    }
}
