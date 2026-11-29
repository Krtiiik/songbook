// Song data written by bin/build.py ---------------------------------------------
//   index.json        { title, pdf, sources: {id: {label, url}}, songs: [{id, title, artist, versions}] }
//   songs/<id>.json   { id, versions: [{id, source, title, artist, key, capo, url, html}] }

export let index = { title: "", sources: {}, songs: [] };
const positions = new Map(); // song id -> position in index.songs
const cache = new Map(); // song id -> Promise of song data

export async function loadIndex() {
    index = await fetch("index.json").then((response) => response.json());
    positions.clear();
    index.songs.forEach((song, position) => positions.set(song.id, position));
    queue = shuffle(index.songs.map((song) => song.id));
    prefetchRandom();
    return index;
}

export function getEntry(id) {
    return positions.has(id) ? index.songs[positions.get(id)] : null;
}

/** The song `offset` places after (or before) the given one, wrapping around. */
export function getNeighbour(id, offset) {
    const count = index.songs.length;
    const position = positions.get(id) ?? 0;
    return index.songs[(((position + offset) % count) + count) % count];
}

/** 1-based place of the song in the list, the order seeking follows. */
export function getPosition(id) {
    return (positions.get(id) ?? 0) + 1;
}

// Random songs come from one shuffled queue, so the random button gives every song once
// before any song comes again. The next few start loading at once: on the hosted site a
// song takes a CDN round trip, which a quick run of random clicks would otherwise wait for.
const RANDOM_AHEAD = 3;
let queue = []; // song ids the random button has not given yet in this round, the next first

function shuffle(ids) {
    for (let i = ids.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    return ids;
}

function prefetchRandom() {
    for (const id of queue.slice(0, RANDOM_AHEAD)) loadSong(id).catch(() => {});
}

/** The next song of the shuffled queue, never the shown one; a new round starts when it runs out. */
export function getRandom(shownId = null) {
    if (queue[0] === shownId) queue.shift(); // reached another way; giving it would change nothing
    if (queue.length === 0) {
        queue = shuffle(index.songs.map((song) => song.id));
        if (queue.length > 1 && queue[0] === shownId) queue.push(queue.shift());
    }
    const id = queue.shift();
    prefetchRandom();
    return getEntry(id);
}

export function loadSong(id) {
    if (!cache.has(id)) {
        const request = fetch(`songs/${encodeURIComponent(id)}.json`).then((response) => {
            if (!response.ok) throw new Error(`Song ${id}: ${response.status}`);
            return response.json();
        });
        request.catch(() => cache.delete(id)); // allow a retry
        cache.set(id, request);
    }
    return cache.get(id);
}

/** Start loading the previous and next songs, so swiping feels instant. */
export function prefetchNeighbours(id) {
    for (const offset of [-1, 1]) {
        loadSong(getNeighbour(id, offset).id).catch(() => {});
    }
}

export function sourceLabel(sourceId) {
    return index.sources[sourceId]?.label ?? sourceId;
}
