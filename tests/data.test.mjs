// Run with: node --test "tests/*.test.mjs"
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";

const songs = Array.from({ length: 20 }, (_, i) => ({ id: `song-${i}`, title: `Song ${i}`, versions: [] }));
const requested = []; // every url fetched; data.js caches songs, so a song is fetched once at most

globalThis.fetch = async (url) => {
    requested.push(url);
    const body = url === "index.json" ? { title: "", sources: {}, songs } : { id: url, versions: [] };
    return { ok: true, status: 200, json: async () => body };
};

const { getRandom, loadIndex } = await import("../web/js/data.js");

beforeEach(async () => {
    await loadIndex();
});

const songUrl = (id) => `songs/${encodeURIComponent(id)}.json`;

test("the next random song is already loading before it is asked for", () => {
    const pick = getRandom();
    assert.ok(requested.includes(songUrl(pick.id)));
});

test("each random pick leaves the following one loading", () => {
    for (let i = 0; i < 10; i++) {
        getRandom();
        const before = [...requested];
        const pick = getRandom();
        assert.ok(before.includes(songUrl(pick.id)), `${pick.id} was requested only when picked`);
    }
});

test("random picks give every song once before any song comes again", () => {
    let shown = null;
    for (let round = 0; round < 3; round++) {
        const seen = new Set();
        for (let i = 0; i < songs.length; i++) {
            shown = getRandom(shown).id;
            assert.ok(!seen.has(shown), `${shown} came twice in round ${round}`);
            seen.add(shown);
        }
        assert.equal(seen.size, songs.length);
    }
});

test("a new round does not start with the song a round ended on", () => {
    for (let i = 0; i < 20; i++) {
        let shown = null;
        for (let j = 0; j < songs.length; j++) shown = getRandom(shown).id;
        assert.notEqual(getRandom(shown).id, shown);
    }
});

test("a random pick is never the song shown", () => {
    for (let i = 0; i < 50; i++) {
        assert.notEqual(getRandom("song-3").id, "song-3");
    }
});
