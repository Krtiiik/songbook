---
name: new-song
description: Draft a new own song (songs/*.cho) from online chord sheets - search Czech chord sites and the scrape cache, compare 2-3 versions, write one clean ChordPro file and list the doubtful spots. Use when the user wants to add, write or transcribe a new song, gives a title and artist, or pastes a chord-site URL.
---

# New own song

Input: a title and artist, or a source URL (optionally with extra notes from the user). The result is one new file in `songs/` and a short summary in chat. The user reviews and edits the file afterwards, so write it directly; do not ask for approval of the draft first.

Helper: `bin/chordsheet.py` does the mechanical steps (getting an Ultimate Guitar sheet, changing chords above lyrics to inline chords, normalizing chord names, finding chords without a diagram). Use it instead of hand-made scripts. Keep source text in the scratchpad, one folder per source.

## 1. Check what exists

Matching is by title only, ignoring case, accents and punctuation (see CONTEXT.md).

- Grep `{title:` lines, case-insensitive, in `songs/*.cho` and in `.cache/sources/**/*.cho` in one call. Search for the main word(s) of the title with and without diacritics, e.g. `\{title:.*(tančit|tancit)`.
  - If an own song already has this title, **stop**: tell the user the file path and ask whether to continue (a different song with the same title, or a replacement).
  - A scraped version in the cache is one of the sources to compare in step 3. If the cache is missing, skip this.
- Run `uv run bin/build.py --no-scrape --no-pdf` once now and note the "N versions of M songs" line. Step 5 compares with it.

## 2. Find web sources

- With a URL: read that page; then find 1-2 more versions as below to compare.
- With title + artist: WebSearch (standard mode) with `allowed_domains` set to one site per search, sent in parallel. A search without a domain filter usually finds only ultimate-guitar.com. Czech sites first:
  1. pisnicky-akordy.cz: song pages are `https://pisnicky-akordy.cz/<artist-slug>/<title-slug>`.
  2. supermusic.cz: the artist page loads its song list with a script, so use the song URL from the search result.
  3. velkyzpevnik.cz: do not guess URLs; use the search result.
  4. ultimate-guitar.com: for English songs, or when the Czech sites have nothing.
- Aim for 2-3 sources in total, scraped versions included. More is not better.
- **Ultimate Guitar:** run `uv run bin/chordsheet.py ug <URL> > <scratchpad>/ug/sheet.txt`. The page builds the sheet with a script, so the fetch tool sees only the title. The output starts with title, artist, key and capo lines.
- **Other sites:** read pages with your fetch tool, or through the `web-fetch` agent when you have no WebFetch tool. Fetch the sources in parallel. Ask for the **verbatim** lyrics with chords and the exact chord positions in each line (chords above lyrics or inline), plus key, capo and section labels, not a summary.
- If a site gives 403 or another refusal, or the fetch returns no sheet text, skip it and use the next one. Do not try again with other headers, user agents or tools.
- If only one source is left, continue with it. Say so in the summary and recommend a check against the recording.

## 3. Merge

- Change each chords-above-lyrics sheet to inline chords first: save it as text, then run `uv run bin/chordsheet.py inline <file>`. The output has normalized chord names (step 4) and lists chords without a diagram on stderr. Compare and edit this output; do not place chords by hand.
- Align the sources line by line. For each chord and lyric line, choose by agreement between sources, then by musical plausibility (the chord fits the key and the progression the rest of the song uses).
- Keep the song's original language and spelling; fix obvious typos.
- Note every real disagreement (different chord, different word, missing line, different structure) for the summary. Do not mark them in the file.
- If the sources differ only by transposition, pick the key most sources use (or the one with a capo that the sources agree on) and transpose the rest before comparing.
- Choose section types from the content, not from the source's labels. Sites often call a sung verse "Intro" or split one verse into "Verse 1" and "Verse 2".
- In one source, the same line can have its chord one syllable apart in different repeats. Make the repeats the same, and say so in the summary.

## 4. Write the file

Path: `songs/<Title> - <Artist>.cho`. In the name, replace any of `<>:"/\|?*` with a space and collapse spaces; keep diacritics and the title's case. Use UTF-8 and CRLF line endings, like the other own songs. The Write tool writes LF, so convert after you write: `sed -i 's/\r\?$/\r/' "<file>"`, then check with `file "<file>"`.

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
- `{key}` is the key of the chords as written (the chord shapes), not the key you hear with the capo. Example: E shapes with capo 1 sound in F, and the file has `{key: E}` and `{capo: 1}`. Sites often give the key you hear; convert it.
- Sections: `{start_of_X}` / `{end_of_X}` with X = verse, chorus, prechorus, bridge, intro, outro, interlude. Intro, outro and interludes go in as chord-only lines when the sources give them. No strumming grid.
- A sung interlude without words (`Óóó`, `Ááá`) goes in the interlude with its chords: `[A]Óóóó[E]óó [B] [C#m]`.
- Write a chorus once. Later identical choruses become `{chorus}`, or `{chorus: 2x}` for a repeat. A chorus with different words or different chords is written out.
- A shortened chorus at the end of the song goes in `{start_of_outro}` with its lyrics.
- Performance notes go in `{comment: ...}`, in Czech (e.g. `{comment: Vyhrávka}`).
- Chords inline in brackets just before the syllable where they change: `[G]Zapal`. A line of chords only: `[C] [G] [C]`.
- Chord names must be ones the chord lookup knows, so that each chord gets a diagram. `bin/chordsheet.py` normalizes them: English notation (`H` → `B`, `Hmi` → `Bm`, also in a bass after `/`), `m` over `mi`/`min`, `maj7` over `7maj` and bare `maj` (Czech `maj` is maj7), `+` over `aug` (`G#+`, `G+7`), `X4` → `Xsus4`, `X2` → `Xsus2`, Czech added notes after `/` into the suffix (`Esus4/7` → `E7sus4`, `Hmi7/5b` → `Bm7b5`). It keeps other suffixes as written (`add9`, `dim`, ...).
- **B and H.** In Czech notation `H` is the English B and `B` is B flat. When a sheet writes `H` anywhere, `inline` says so on stderr, writes `H` as `B`, and writes a bare `B` as `Bb` on each line whose chords fit a key better that way. A sheet without `H` keeps `B`; when its chords fit a key better with `Bb`, `inline` and `check` warn. Decide by the key and the other sources, and name every such decision in the summary. If a chord is still unknown, find the nearest known spelling of the same chord in `chords/guitar.toml` (other spellings are in `chords/aliases.toml`). Name it in the summary if none exists; do not add shapes to the library while drafting a song.

## 5. Verify

- Run `uv run bin/chordsheet.py check "<file>"`. It must print nothing. It lists chords that have no diagram.
- Run `uv run bin/build.py --no-scrape --no-pdf`. Check that the song is not reported as skipped, that the version count is one more than in step 1, and that `dist/songs/<song id>.json` exists. Fix any parse problem.

## 6. Summary in chat

Keep it short:

- The file path, as a link.
- Sources used (URLs, and the scraped source labels), and each source you skipped with the reason (403, no sheet text, not found).
- Key and capo, and any conversion between the key you hear and the key of the chord shapes.
- A list of disagreements and doubtful spots: the line, the options, and which one you chose and why. Also list chord names you changed (e.g. `B4` → `Bsus4`).

End with a one-line suggestion to commit the song. Do not commit it yourself: song work is committed only when the user asks (CLAUDE.md).
