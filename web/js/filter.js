// Source filter logic -------------------------------------------------------------
// DOM-free parts of the songbook pills on the index: which songs a selection lets through
// and which version of a song opens. An empty selection means no filter.

/** True when the song has a version in one of the selected sources (or nothing is selected). */
export function matchesSources(song, selected) {
    if (!selected.length) return true;
    return song.versions.some((version) => selected.includes(version.source));
}

/**
 * The version to open: the reader's earlier pick while its source passes the filter,
 * else the first version from a selected source, else the earlier pick or the default.
 */
export function pickVersion(versions, preferredId, selected) {
    const preferred = versions.find((version) => version.id === preferredId);
    const passes = (version) => !selected.length || selected.includes(version.source);
    if (preferred && passes(preferred)) return preferred;
    return versions.find(passes) ?? preferred ?? versions[0];
}
