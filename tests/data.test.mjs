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

test("a random pick is never the song shown", () => {
    for (let i = 0; i < 50; i++) {
        assert.notEqual(getRandom("song-3").id, "song-3");
    }
});
