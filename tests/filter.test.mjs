// Run with: node --experimental-detect-module --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";

import { matchesSources, pickVersion } from "../web/js/filter.js";

const song = { versions: [{ id: "own", source: "own" }, { id: "jradl", source: "jradl" }] };

test("no selection lets every song through", () => {
    assert.equal(matchesSources(song, []), true);
});

test("a song passes when any of its versions is in a selected source", () => {
    assert.equal(matchesSources(song, ["jradl"]), true);
    assert.equal(matchesSources(song, ["marian", "own"]), true);
});

test("a song with no version in the selected sources is hidden", () => {
    assert.equal(matchesSources(song, ["marian", "bratr"]), false);
});

test("without a filter the earlier pick opens, else the default", () => {
    assert.equal(pickVersion(song.versions, "jradl", []).id, "jradl");
    assert.equal(pickVersion(song.versions, null, []).id, "own");
    assert.equal(pickVersion(song.versions, "gone", []).id, "own");
});

test("a filter opens the first version from a selected source", () => {
    assert.equal(pickVersion(song.versions, null, ["jradl"]).id, "jradl");
});

test("the earlier pick wins while its source is selected", () => {
    assert.equal(pickVersion(song.versions, "jradl", ["own", "jradl"]).id, "jradl");
});

test("the earlier pick gives way when its source is filtered out", () => {
    assert.equal(pickVersion(song.versions, "own", ["jradl"]).id, "jradl");
});

test("with no version in the selected sources the earlier pick or default opens", () => {
    assert.equal(pickVersion(song.versions, "jradl", ["marian"]).id, "jradl");
    assert.equal(pickVersion(song.versions, null, ["marian"]).id, "own");
});
