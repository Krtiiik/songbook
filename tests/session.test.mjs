// Run: node --test tests/session.test.mjs

import assert from "node:assert/strict";
import { test } from "node:test";

import {
    CODE_ALPHABET,
    CODE_LENGTH,
    codeFromSearch,
    decodeSend,
    encodeSend,
    isNewerSend,
    joinLink,
    newCode,
    normalizeCode,
    parseRelayEvent,
    parseSession,
    topicFor,
} from "../web/js/session.js";

test("a new code has four letters from the code alphabet", () => {
    for (let i = 0; i < 200; i++) {
        const code = newCode();
        assert.equal(code.length, CODE_LENGTH);
        for (const letter of code) assert.ok(CODE_ALPHABET.includes(letter), code);
    }
});

test("a new code uses the given random source", () => {
    assert.equal(newCode(() => 0), CODE_ALPHABET[0].repeat(4));
    assert.equal(newCode(() => 0.9999), CODE_ALPHABET.at(-1).repeat(4));
});

test("the code alphabet leaves out letters that look or sound alike", () => {
    for (const letter of "GILOQW") assert.ok(!CODE_ALPHABET.includes(letter), letter);
});

test("a typed code is read without regard to case and spaces", () => {
    assert.equal(normalizeCode(" km rt "), "KMRT");
    assert.equal(normalizeCode("Kmrt"), "KMRT");
});

test("a typed code with a wrong length or a letter outside the alphabet is refused", () => {
    assert.equal(normalizeCode("KMR"), null);
    assert.equal(normalizeCode("KMRTA"), null);
    assert.equal(normalizeCode("KMR0"), null);
    assert.equal(normalizeCode("KMRO"), null);
    assert.equal(normalizeCode(""), null);
    assert.equal(normalizeCode(null), null);
});

test("each code has its own relay topic", () => {
    assert.notEqual(topicFor("KMRT"), topicFor("KMRA"));
    assert.match(topicFor("KMRT"), /^[-_A-Za-z0-9]{1,64}$/);
    assert.ok(topicFor("KMRT").endsWith("KMRT"));
});

test("a join link opens the songbook page with the code and no hash", () => {
    assert.equal(
        joinLink("https://example.github.io/songbook/index.html#pisen/own", "KMRT"),
        "https://example.github.io/songbook/index.html?session=KMRT",
    );
    assert.equal(joinLink("https://example.github.io/songbook/?session=AAAA", "KMRT"), "https://example.github.io/songbook/?session=KMRT");
});

test("the code is read back from a join link's query", () => {
    assert.equal(codeFromSearch("?session=KMRT"), "KMRT");
    assert.equal(codeFromSearch("?session=kmrt&x=1"), "KMRT");
    assert.equal(codeFromSearch("?session=K0RT"), null);
    assert.equal(codeFromSearch(""), null);
});

test("a sent song comes back as the same song and version", () => {
    const text = encodeSend({ songId: "holubi-dum", versionId: "own" }, 1700000000000);
    assert.deepEqual(decodeSend(text), { songId: "holubi-dum", versionId: "own", sent: 1700000000000 });
});

test("a sent song without a version keeps the version empty", () => {
    const text = encodeSend({ songId: "holubi-dum", versionId: null }, 5);
    assert.deepEqual(decodeSend(text), { songId: "holubi-dum", versionId: null, sent: 5 });
});

test("a message that is not a sent song is ignored", () => {
    assert.equal(decodeSend("hello"), null);
    assert.equal(decodeSend("{}"), null);
    assert.equal(decodeSend(JSON.stringify({ song: 3, sent: 1 })), null);
    assert.equal(decodeSend(JSON.stringify({ song: "a" })), null);
});

test("a relay message event gives its id, server time and sent song", () => {
    const send = encodeSend({ songId: "a", versionId: "b" }, 10);
    const data = JSON.stringify({ id: "x1", time: 1700000000, event: "message", topic: "t", message: send });
    assert.deepEqual(parseRelayEvent(data), { id: "x1", time: 1700000000, songId: "a", versionId: "b", sent: 10 });
});

test("relay events that are not sent songs are ignored", () => {
    assert.equal(parseRelayEvent(JSON.stringify({ id: "k", time: 1, event: "keepalive", topic: "t" })), null);
    assert.equal(parseRelayEvent(JSON.stringify({ id: "m", time: 1, event: "message", message: "hi" })), null);
    assert.equal(parseRelayEvent("not json"), null);
});

test("a send is newer when the relay got it later", () => {
    assert.equal(isNewerSend({ id: "b", time: 20, sent: 1 }, { id: "a", time: 10, sent: 9 }), true);
    assert.equal(isNewerSend({ id: "b", time: 10, sent: 1 }, { id: "a", time: 20, sent: 9 }), false);
});

test("within one relay second the sender's clock decides", () => {
    assert.equal(isNewerSend({ id: "b", time: 10, sent: 2 }, { id: "a", time: 10, sent: 1 }), true);
    assert.equal(isNewerSend({ id: "b", time: 10, sent: 1 }, { id: "a", time: 10, sent: 2 }), false);
});

test("the send already applied is not newer, and any send beats none", () => {
    assert.equal(isNewerSend({ id: "a", time: 10, sent: 1 }, { id: "a", time: 10, sent: 1 }), false);
    assert.equal(isNewerSend({ id: "a", time: 10, sent: 1 }, null), true);
});

test("a stored session is kept only with a known role and a valid code", () => {
    assert.deepEqual(parseSession({ role: "leader", code: "KMRT" }), { role: "leader", code: "KMRT" });
    assert.deepEqual(parseSession({ role: "follower", code: "kmrt" }), { role: "follower", code: "KMRT" });
    assert.equal(parseSession({ role: "boss", code: "KMRT" }), null);
    assert.equal(parseSession({ role: "leader", code: "K" }), null);
    assert.equal(parseSession(null), null);
});
