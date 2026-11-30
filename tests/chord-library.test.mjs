// Run with: node --test "tests/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { deriveSlash, findChord } from "../web/js/chord-library.js";

const db = JSON.parse(readFileSync(new URL("../web/chords.json", import.meta.url), "utf8"));
const cases = JSON.parse(readFileSync(new URL("./chord_cases.json", import.meta.url), "utf8"));

test("spellings find the chord of the library", () => {
    for (const [spelling, name] of cases.names) assert.equal(findChord(db, spelling)?.name, name, spelling);
});

test("default shapes are the same as in the Python lookup", () => {
    for (const [instrument, name, frets, bass] of cases.frets) {
        const found = findChord(db, name, instrument);
        assert.deepEqual([found.shapes[0].frets, found.bass], [frets, bass], `${instrument} ${name}`);
    }
});

test("things that are not chords have no shapes", () => {
    for (const text of cases.none) assert.equal(findChord(db, text), null, text);
});

test("a slash chord puts its bass lowest", () => {
    const tuning = db.instruments.guitar.tuning;
    const semitone = { G: 7, "F#": 6, D: 2, B: 11, C: 0, E: 4 };
    for (const name of ["Am7/G", "D7/F#", "Em7/D", "C/B", "Dm7/C", "A7/E"]) {
        for (const shape of findChord(db, name).shapes) {
            const lowest = shape.frets.findIndex((fret) => fret >= 0);
            assert.equal((tuning[lowest] + shape.frets[lowest]) % 12, semitone[name.split("/")[1]], name);
        }
    }
});

test("a slash chord on an instrument without a bass string names the missing bass", () => {
    const found = findChord(db, "Am7/G", "ukulele");
    assert.deepEqual([found.name, found.bass], ["Am7", "G"]);
});

test("muted strings below the bass do not limit its reach", () => {
    const shape = { frets: [3, 6, 7, 7, -1, -1], position: 6 };
    assert.deepEqual(deriveSlash(shape, 5, [4, 9, 2, 7, 11, 4]).frets, [-1, 8, 7, 7, -1, -1]);
});
