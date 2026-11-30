# Architecture

<!--
The big picture and the reasons behind it, for Claude.
Don't list files, classes or signatures: the source shows those.
Write what a newcomer couldn't work out by reading the code: how the parts fit together,
why a design was chosen over the obvious alternative, and the constraints that shaped it.
-->

## Overview

A personal songbook (lyrics with guitar chords, Czech UI) that combines the owner's own ChordPro songs with songs scraped from online songbooks. A Python build gathers all sources, groups versions of the same song, and writes two outputs: a static, installable website for GitHub Pages and a PDF laid out by Typst. The main parts are the scrapers, the song library (loading and matching), the build, the PDF layout, and the browser app.

## Components and flow

1. **Configuration** lists the sources in priority order. A source is either a folder of own songs or a scraper whose output goes to a local cache.
2. **Scrapers** (one for each online songbook) convert each site's own format (LaTeX source, a JS app's data, a public API) into ChordPro files. The rest of the system sees only ChordPro.
3. **Library** parses all ChordPro files, groups versions into songs by matching (normalized title), applies overrides (merge, separate), puts the default version first by source priority, sorts songs in Czech order and gives each song a song id.
4. **Build** renders each version to HTML with chordpro-renderer, writes one small index plus one JSON file per song, and copies the web app next to them. It then passes the default version of each song to the PDF step.
5. **PDF step**: Python prepares plain data (sections, chord fingerings, letter sections); the Typst template makes all layout decisions.
6. **Browser app** (plain ES modules) loads the index at start and a song's JSON only when the song opens. The URL hash controls what is shown. Transposition, chord diagrams, tuner and reader preferences run in the browser. A service worker keeps what the reader opened for offline use.
7. **CI** builds and deploys on every push to `main`. It restores the scrape cache from the last run.

## Design notes

**Songs match on title only, not artist.** Songbooks credit the same song differently (performer or composer, band or singer), so comparing artists caused more wrong splits than it prevented wrong merges. Overrides fix the remaining errors.

**New own songs are drafted with a Claude skill, not a scraper.** `/new-song` reads 2-3 chord sheets from the web and the scrape cache and merges them into one own song. Chord sites differ in format and quality, and every own song gets a human review, so a per-site scraper would cost more than it saves. The mechanical parts (Ultimate Guitar's script-built pages, chords above lyrics to inline chords, chord spellings the lookup knows) are in a small helper that the skill calls, because hand-made steps placed chords in the wrong column. The helper writes chords in the own-song spelling, which the lookup knows, so that every own song gets diagrams.

**Chord names follow Czech songbook habits, except B.** Readers know Czech songbooks, so `maj` alone means maj7, `dim` shows the four-note grip, `+` is augmented and added notes after a slash (`Esus4/7`) are read as part of the chord; the source diagrams of Bratrův zpěvník confirm the first two. The maintainer dislikes the Czech H, so own songs use English notes (B, Bb) and `m` for minor. The lookup accepts both spellings, because scraped songs keep theirs.

**Czech B and H are decided per source, not by the lookup.** In Czech notation B is B flat, so a lookup cannot tell what a bare B means. The lookup reads B as English B and H as B. Each scraper converts its source to English notes, so that the website never shows H. Bratrův zpěvník has separate macros for H and B flat. Marian and JRadl, the helper and any new scraper use one shared rule: H is B, and in a song that writes H, a bare B is B flat on each line whose chords fit a key better that way. The rule works per line, not per song, because these songbooks mix spellings: most songs with H still write B for the same note (Hm and Bm in one song), a few write B for B flat (Prsa on JRadl), and songs change key between sections. In songs without H, a per-line test gave many false alarms (B7 as a passing dominant), so B stays B there; only the helper warns, when the whole song fits a key clearly better with B flat.

**One source cannot give two versions of a song automatically.** Same-titled versions from one source become separate songs; only a merge override joins them, and the version id then gets a number.

**A failed scrape keeps the previous songs.** A scraper writes to a temporary folder that replaces the cache only on success, and CI caches scraped songs between runs. This way a broken or offline site does not fail the build or the deploy.

**Front-end has no build step.** Plain ES modules are served as they are; a single `app.js` was replaced with small modules but no bundler was added. Pure logic (letters, swipe, columns, filter) is kept apart from DOM code so Node tests can run it.

**The URL hash is the single source of truth for navigation.** Every navigation only changes the hash, so per-song state (transposition, chord box) resets for each song, and versions can be linked as `#song/source`. Seeking and version switches replace the history entry so that the back button skips them.

**Song data is split into an index and per-song files.** The list needs only titles and version summaries; the rendered HTML loads on demand. The build only says the song file is "loaded when the song is opened"; a small first load is the likely aim (reason unconfirmed).

**PDF layout lives in Typst, not Python.** Only Typst can measure text, which is necessary to choose one or two columns and to decide page breaks. This replaced the chordpro-renderer PDF. Fonts are committed so that the PDF looks the same in CI as locally.

**One chord library, read by two lookups.** Chord shapes are kept by hand in `chords/*.toml`, imported once from chords-db (MIT) so that their origin is known, and are then curated. `bin/chords.py` builds them into `web/chords.json`, which the PDF and the website read. The lookup (spellings, aliases, slash chords) exists in Python and in JavaScript, because the website looks up transposed chords in the browser. To keep the two lookups the same, the aliases are data (`chords/aliases.toml`) and both lookups must pass the same cases (`tests/chord_cases.json`). `chords.json` is committed, so the website needs no build step for it, and a test fails when it is not rebuilt. The website draws diagrams with its own small SVG module (`web/js/diagram.js`) in the same layout as the Typst diagrams, so both outputs look alike; it replaced SVGuitar, whose look differed from the PDF.

**Slash chords without their own shape are derived.** Most slash chords in songs (Am7/G, D7/F#) have no shape in the library. The lookup puts the bass note on one of the three lowest strings, in reach of the chord's shape, and mutes the strings below it. It does not drop the bass silently, as the earlier lookup did. When no string can take the bass, or the instrument has no bass string (the ukulele has re-entrant tuning), the diagram shows the plain chord and names the missing bass.

**Sessions go through the public ntfy.sh relay.** GitHub Pages serves only static files, so devices cannot reach each other without an outside server. ntfy.sh needs no account, allows any origin (CORS), and keeps the newest message for 12 hours, so a late Follower opens the last sent song. The topic is a fixed prefix plus the session code, and the code is the only secret: anyone who knows it can read and send. Delivery is best effort, so a Follower orders sends itself (relay time, then the sender's clock) and skips the ones it has applied. Sending is manual, and a Leader taps a button. The stream's `since=latest` replays every cached message, so the newest one is polled first and the stream opens after it.

**The service worker is network first, with a 4 s timeout.** A new deploy shows at once, and a bad connection at a gig falls back to the saved copy. The PDF is not cached because it is large and not necessary offline.

**The build empties the output folder instead of deleting it.** On Windows a folder that a running server uses as its working directory cannot be removed. A custom local server sets MIME types because Python's server can read `.mjs` as `text/plain` from the Windows registry.
