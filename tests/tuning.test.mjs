// Run with: node --test "tests/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";

import {
    closeness, findTarget, instrumentStrings, microphoneName, noteFrequency, noteParts, pegDirection, PitchTrace, TUNING,
} from "../web/js/tuning.js";

const guitar = instrumentStrings("guitar");
const offset = (frequency, cents) => frequency * Math.pow(2, cents / 1200);

test("note frequencies follow A4 = 440 Hz", () => {
    assert.equal(noteFrequency("A4"), 440);
    assert.ok(Math.abs(noteFrequency("E2") - 82.41) < 0.01);
});

test("a frequency is tuned against the closest string", () => {
    const target = findTarget(offset(noteFrequency("D3"), -12), guitar);
    assert.deepEqual(target, { name: "D3", string: 2, cents: -12 });
});

test("without strings the closest note is the target", () => {
    const target = findTarget(offset(noteFrequency("C#4"), 20), []);
    assert.deepEqual(target, { name: "C#4", string: null, cents: 20 });
});

test("a locked string stays the target however far off the pitch is", () => {
    // A low E far below A2 is still measured against the locked A string
    const target = findTarget(noteFrequency("E2"), guitar, 1);
    assert.deepEqual(target, { name: "A2", string: 1, cents: -500 });
});

test("a lock on a string the instrument does not have is ignored", () => {
    assert.equal(findTarget(noteFrequency("E4"), guitar, 9).name, "E4");
});

test("closeness bands", () => {
    assert.equal(closeness(-TUNING.inTuneCents + 1), "good");
    assert.equal(closeness(TUNING.inTuneCents), "ok");
    assert.equal(closeness(-TUNING.closeCents), "bad");
});

test("a flat string is tightened and a sharp one loosened", () => {
    assert.equal(pegDirection(-30), "tighten");
    assert.equal(pegDirection(30), "loosen");
    assert.equal(pegDirection(2), "none");
});

test("note names split into letter, sharp and octave", () => {
    assert.deepEqual(noteParts("F#2"), { letter: "F", sharp: true, octave: "2" });
    assert.deepEqual(noteParts("A4"), { letter: "A", sharp: false, octave: "4" });
});

test("the trace starts a new run when the note changes or the sound stops", () => {
    const trace = new PitchTrace();
    trace.push(0, "E2", -4);
    trace.push(50, "E2", -2);
    trace.push(100, "A2", 3);
    trace.push(100 + TUNING.traceGapMs + 1, "A2", 1);
    assert.deepEqual(trace.runs.map((run) => [run.name, run.points.length]), [["E2", 2], ["A2", 1], ["A2", 1]]);
});

test("the trace forgets readings older than it shows, keeping one to run off the edge", () => {
    const trace = new PitchTrace();
    for (let time = 0; time <= 5000; time += 50) trace.push(time, "G3", 0);
    trace.push(5000 + TUNING.traceGapMs + 1, "B3", 0);
    const now = 6000;
    const [run] = trace.visible(now);
    assert.ok(run.points[0].time < now - TUNING.traceMs);
    assert.ok(run.points[1].time >= now - TUNING.traceMs);
});

test("runs that left the trace are dropped", () => {
    const trace = new PitchTrace();
    trace.push(0, "E2", 0);
    trace.push(5000, "A2", 0);
    assert.deepEqual(trace.visible(5000).map((run) => run.name), ["A2"]);
});

test("a microphone name drops the browser's default prefix and USB ids", () => {
    assert.equal(microphoneName("Default - Microphone (Realtek(R) Audio)"), "Microphone (Realtek(R) Audio)");
    assert.equal(microphoneName("Communications - Headset (Jabra Evolve 20)"), "Headset (Jabra Evolve 20)");
    assert.equal(microphoneName("USB Audio Device (046d:0825)"), "USB Audio Device");
    assert.equal(microphoneName("iPhone Microphone"), "iPhone Microphone");
});

test("a microphone without a label has no name", () => {
    assert.equal(microphoneName(""), "");
    assert.equal(microphoneName(undefined), "");
});
