// Run with: node --test "tests/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { findDiagram } from "../web/js/chords.js";

const db = JSON.parse(readFileSync(new URL("../web/chords.json", import.meta.url), "utf8"));
const title = (name) => findDiagram(db, name)?.title;

test("flat, Czech H and English B spellings find the same diagram", () => {
    assert.equal(title("Bb"), "A#");
    assert.equal(title("H"), "B");
    assert.equal(title("Hm"), "Bm");
});

test("every mi and min minor spelling finds the m diagram", () => {
    assert.equal(title("Ami"), "Am");
    assert.equal(title("Ami6"), "Am6");
    assert.equal(title("Emi9"), "Em9");
    assert.equal(title("Cmin7"), "Cm7");
    assert.equal(title("Dmimaj7"), "Dmmaj7");
    assert.equal(title("Hmi/A"), "Bm/A");
});

test("maj alone is a major seventh, as in Czech songbooks", () => {
    assert.equal(title("Cmaj"), "Cmaj7");
});

test("dim shows the four-note diminished seventh grip", () => {
    assert.equal(title("C#dim"), "C#dim7");
});

test("Czech and short spellings find their diagrams", () => {
    for (const [spelling, key] of [["G+7", "Gaug7"], ["Gsus", "Gsus4"], ["Cadd2", "Cadd9"],
        ["Esus4/7", "E7sus4"], ["G7/9", "G9"], ["F#mi7/5b", "F#m7b5"], ["C7/5b", "C7b5"], ["C7/5+", "Caug7"],
        ["A7+", "Amaj7"], ["Dm7+", "Dmmaj7"], ["E4", "Esus4"], ["D2", "Dsus2"]]) {
        assert.equal(title(spelling), key, spelling);
    }
});

test("rare chords from the sources have diagrams", () => {
    for (const name of ["Cm13", "Em7add11", "D9sus2", "A6sus2", "Am13"]) assert.equal(title(name), name);
});

test("things that are not chords have no diagram", () => {
    assert.equal(findDiagram(db, "N.C."), null);
    assert.equal(findDiagram(db, "(2x)"), null);
});
