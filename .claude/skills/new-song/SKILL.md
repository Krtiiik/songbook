---
name: new-song
description: Draft a new own song (songs/*.cho) from online chord sheets - search Czech chord sites and the scrape cache, compare 2-3 versions, write one clean ChordPro file and list the doubtful spots. Use when the user wants to add, write or transcribe a new song, gives a title and artist, or pastes a chord-site URL.
---

# New own song

Input: a title and artist, or a source URL (optionally with extra notes from the user). The result is one new file in `songs/` and a short summary in chat. The user reviews and edits the file afterwards, so write it directly; do not ask for approval of the draft first.

## 1. Check what exists

Matching is by title only, ignoring case, accents and punctuation (see CONTEXT.md).

- Search `songs/*.cho` for the title (Grep `{title:` lines, case-insensitive, try the title without diacritics too).
  - If an own song already has this title, **stop**: tell the user the file path and ask whether to continue (a different song with the same title, or a replacement).
- Search `.cache/sources/*/` the same way. A scraped version found there is one of the sources to compare in step 3. If the cache is missing, skip this.

## 2. Find web sources

- With a URL: read that page; then find 1-2 more versions as below to compare.
- With title + artist: WebSearch (standard mode), Czech sites first:
  1. pisnicky-akordy.cz
  2. supermusic.cz
  3. velkyzpevnik.cz
  4. ultimate-guitar.com: for English songs, or when the Czech sites have nothing.
- Aim for 2-3 sources in total, scraped versions included. More is not better.
- Read pages with your fetch tool, or through the `web-fetch` agent when you have no WebFetch tool. Fetch the sources in parallel. Ask for the **verbatim** lyrics with chords and the exact chord positions in each line (chords above lyrics or inline), plus key, capo and section labels — not a summary.
- If a site refuses automated fetches, skip it and use the next one.

## 3. Merge

- Align the sources line by line. For each chord and lyric line, choose by agreement between sources, then by musical plausibility (the chord fits the key and the progression the rest of the song uses).
- Keep the song's original language and spelling; fix obvious typos.
- Note every real disagreement (different chord, different word, missing line, different structure) for the summary. Do not mark them in the file.
- If the sources differ only by transposition, pick the key most sources use (or the one with a capo that the sources agree on) and transpose the rest before comparing.

## 4. Write the file

Path: `songs/<Title> - <Artist>.cho`. In the name, replace any of `<>:"/\|?*` with a space and collapse spaces; keep diacritics and the title's case. Use UTF-8 and CRLF line endings, like the other own songs.

House format (reference: `songs/Magdaléna - Jelen.cho`):

```
{artist: Jelen}
{title: Magdaléna}
{key: G}
{capo: 2}

{start_of_intro}
[G] [C] [G] [C]
{end_of_intro}

{start_of_verse}
[G]Zapal ten oheň ve mně, [C]čeho se bojíš?
{end_of_verse}

{start_of_chorus}
[Em]Hodiny se zastaví a v [D]devět třicet v pondělí
{end_of_chorus}

{chorus: 2x}
```

- Header: `{artist}` then `{title}`. Add `{key}` and `{capo}` only when the sources give them. No `{meta: ...}` lines: own songs do not record sources.
- Sections: `{start_of_X}` / `{end_of_X}` with X = verse, chorus, prechorus, bridge, intro, outro, interlude. Intro, outro and interludes go in as chord-only lines when the sources give them. No strumming grid.
- Write a chorus once. Later identical choruses become `{chorus}`, or `{chorus: 2x}` for a repeat. A chorus with different words is written out.
- Performance notes go in `{comment: ...}`, in Czech (e.g. `{comment: Vyhrávka}`).
- Chords inline in brackets just before the syllable where they change: `[G]Zapal`. A line of chords only: `[C] [G] [C]`.
- Chord names in English notation: `H` → `B`, `Hm` → `Bm`, `H7` → `B7`, also in a bass after `/`. Suffix spellings that the chord lookup understands (`bin/pdf.py` `SUFFIX_ALIASES`): prefer `m` over `mi`/`min`, `maj7` over `7maj`, drop a bare `maj`. Keep other suffixes as written (`sus4`, `add9`, `dim`, ...).

## 5. Verify

Run `uv run bin/build.py --no-scrape --no-pdf`. Check that the song is not reported as skipped and that the version count went up by one. Fix any parse problem.

## 6. Summary in chat

Keep it short:

- The file path, as a link.
- Sources used (URLs, and the scraped source labels).
- Key and capo.
- A list of disagreements and doubtful spots: the line, the options, and which one you chose and why.

End with a one-line suggestion to commit the song. Do not commit it yourself: song work is committed only when the user asks (CLAUDE.md).
