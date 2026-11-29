// Run with: node --test "tests/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";

import { detectPitch, PitchStabilizer } from "../web/js/pitch.js";

const SAMPLE_RATE = 48000;
const SIZE = 4096;

/** A buffer with the given [harmonic, amplitude] pairs over a fundamental frequency. */
function tone(frequency, harmonics = [[1, 0.5]]) {
    const buffer = new Float32Array(SIZE);
    for (let i = 0; i < SIZE; i += 1) {
        for (const [harmonic, amplitude] of harmonics) {
            buffer[i] += amplitude * Math.sin(2 * Math.PI * frequency * harmonic * i / SAMPLE_RATE + harmonic);
        }
    }
    return buffer;
}

function noise() {
    let seed = 12345;
    const buffer = new Float32Array(SIZE);
    for (let i = 0; i < SIZE; i += 1) {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        buffer[i] = (seed / 2147483648 - 0.5) * 0.4;
    }
    return buffer;
}

function cents(frequency, reference) {
    return 1200 * Math.log2(frequency / reference);
}

/** Pushes readings 50 ms apart and returns the last result. */
function feed(stabilizer, frequencies, start = 0) {
    let result = null;
    frequencies.forEach((frequency, i) => { result = stabilizer.push(frequency, start + i * 50); });
    return result;
}

test("a pure tone is found to within a cent", () => {
    assert.ok(Math.abs(cents(detectPitch(tone(440), SAMPLE_RATE), 440)) < 1);
});

test("a low string is found by its fundamental even when an overtone is louder", () => {
    const string = tone(82.41, [[1, 0.2], [2, 0.5], [3, 0.3], [4, 0.2]]);
    assert.ok(Math.abs(cents(detectPitch(string, SAMPLE_RATE), 82.41)) < 2);
});

test("the lowest bass string is in range", () => {
    assert.ok(Math.abs(cents(detectPitch(tone(41.2, [[1, 0.4], [2, 0.3]]), SAMPLE_RATE), 41.2)) < 2);
});

test("silence and noise have no pitch", () => {
    assert.equal(detectPitch(new Float32Array(SIZE), SAMPLE_RATE), null);
    assert.equal(detectPitch(noise(), SAMPLE_RATE), null);
});

test("nothing is shown until a few readings agree", () => {
    const stabilizer = new PitchStabilizer();
    assert.equal(feed(stabilizer, [440, 441]), null);
    assert.ok(Math.abs(cents(feed(stabilizer, [440], 100), 440)) < 2);
});

test("a single octave jump is ignored", () => {
    const stabilizer = new PitchStabilizer();
    feed(stabilizer, [110, 110, 110, 110]);
    assert.ok(Math.abs(cents(stabilizer.push(220, 200), 110)) < 1);
    assert.ok(Math.abs(cents(stabilizer.push(110, 250), 110)) < 1);
});

test("jittery readings settle close to their centre", () => {
    const stabilizer = new PitchStabilizer();
    const jitter = [8, -10, 6, -7, 10, -9, 5, -6, 9, -8, 7, -10, 8, -5];
    const result = feed(stabilizer, jitter.map((offset) => 440 * Math.pow(2, offset / 1200)));
    assert.ok(Math.abs(cents(result, 440)) < 3);
});

test("the reading is held through a short silence and cleared after a longer one", () => {
    const stabilizer = new PitchStabilizer();
    feed(stabilizer, [196, 196, 196]);
    assert.ok(stabilizer.push(null, 1000) > 0);
    assert.equal(stabilizer.push(null, 3000), null);
});

test("a new note is taken once it lasts", () => {
    const stabilizer = new PitchStabilizer();
    feed(stabilizer, [110, 110, 110, 110]);
    const result = feed(stabilizer, [147, 147, 147], 200);
    assert.ok(Math.abs(cents(result, 147)) < 2);
});

test("turning the peg is followed", () => {
    const stabilizer = new PitchStabilizer();
    const sweep = Array.from({ length: 30 }, (_, i) => 440 * Math.pow(2, (-40 + i * 2) / 1200));
    const result = feed(stabilizer, [...sweep, ...Array(10).fill(sweep.at(-1))]);
    assert.ok(Math.abs(cents(result, sweep.at(-1))) < 3);
});
