"""Helpers for the /new-song skill: read web chord sheets and write their chords the way own songs do.

Chord sites put chords on their own line above the lyrics and spell chords in many ways (Czech H, mi, B4).
Own songs use inline ChordPro chords in the spellings that the chord lookup (bin/chords.py, chord-library.js)
knows, so that every chord gets a diagram. These helpers do the mechanical part; the skill does the merge.

    uv run bin/chordsheet.py ug URL        # an Ultimate Guitar sheet as plain text, with key and capo
    uv run bin/chordsheet.py inline FILE   # chords-above-lyrics text -> inline chords, normalized
    uv run bin/chordsheet.py check FILE    # chords in a .cho file that the chord lookup does not know
"""

import argparse
import html
import json
import re
import sys
import urllib.request
from pathlib import Path

import notation
import chords

# Chord names ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

# Suffix spellings from chord sites, written the way own songs spell them: English with `m` for minor
# (Czech `mi`/`min` become `m` first), `+` for augmented, `dim` (the lookup draws it as dim7), `maj7` in full.
SUFFIX_SPELLINGS = {
    "4": "sus4", "2": "sus2", "sus": "sus4", "add2": "add9", "°": "dim",
    "maj": "maj7", "7maj": "maj7", "7+": "maj7", "m7maj": "mmaj7", "m7+": "mmaj7", "aug": "+", "aug7": "+7",
    # Czech added notes after a slash
    "sus4/7": "7sus4", "7/9": "9", "m7/5b": "m7b5", "7/5b": "7b5", "7/5+": "+7",
}
MINOR = re.compile(r"^min?")
ACCIDENTAL_SPELLING = {"♯": "#", "♭": "b"}


def normalize_note(letter: str, accidental: str) -> str:
    """The note in English notation: H becomes B, ♯ and ♭ become # and b."""
    return ("B" if letter == "H" else letter) + ACCIDENTAL_SPELLING.get(accidental, accidental)


def normalize_chord(name: str) -> str:
    """The chord in the spelling own songs use (Hmi -> Bm, B4 -> Bsus4, D/H -> D/B); other text unchanged.

    A Czech B (B flat) must already be Bb: notation.english_notes decides that for the whole sheet.
    """
    match = notation.CHORD.fullmatch(name)
    if not match:
        return name
    suffix, bass = match[3], ""
    if match[4] and match[4][0].isdigit():
        suffix += "/" + match[4]
    elif match[4]:
        bass = "/" + normalize_note(match[4][0], match[4][1:])
    suffix = MINOR.sub("m", suffix)
    suffix = SUFFIX_SPELLINGS.get(suffix, suffix)
    return normalize_note(match[1], match[2]) + suffix + bass


def is_known(name: str) -> bool:
    """Whether the chord library has a guitar shape for the chord."""
    return chords.lookup(name) is not None


def is_chord_line(line: str) -> bool:
    """Whether a line holds only chord names (and bar lines), so it belongs above a lyric line."""
    tokens = [token for token in line.split() if token != "|"]
    return bool(tokens) and all(notation.CHORD.fullmatch(token) for token in tokens)


# Chords above lyrics -> inline ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~


def place_chords(chord_line: str, lyric: str) -> str:
    """The lyric with each chord put in brackets at the column where it stood above the lyric."""
    chords = [(m.start(), m.group()) for m in re.finditer(r"\S+", chord_line) if m.group() != "|"]
    text = lyric.ljust(max([len(lyric)] + [column for column, _ in chords]))
    for column, chord in reversed(chords):
        text = text[:column] + f"[{chord}]" + text[column:]
    return " ".join(text.split())  # the padding for chords past the lyric's end, and column spacing


def inline_chords(text: str) -> str:
    """Chords-above-lyrics text as inline ChordPro chords; blank lines between chords and lyric are skipped."""
    lines = [line.rstrip() for line in text.replace("\r", "").split("\n")]
    out = []
    i = 0
    while i < len(lines):
        line = lines[i]
        if not is_chord_line(line):
            out.append(line)
            i += 1
            continue
        j = i + 1
        while j < len(lines) and not lines[j].strip():
            j += 1
        if j < len(lines) and not is_chord_line(lines[j]) and not lines[j].lstrip().startswith(("[", "{")):
            out.append(place_chords(line, lines[j]))
            i = j + 1
        else:
            out.append(place_chords(line, ""))
            i += 1
    text = notation.english_notes(re.sub(r"\n{3,}", "\n\n", "\n".join(out)).strip() + "\n")
    return notation.BRACKET.sub(lambda bracket: f"[{normalize_chord(bracket[1])}]", text)


# Ultimate Guitar ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

# The page builds the sheet with JavaScript from JSON in this element, so a plain fetch of the text sees nothing.
UG_STORE = re.compile(r'class="js-store" data-content="([^"]*)"')


def ultimate_guitar_sheet(page: str) -> str:
    """The chord sheet in an Ultimate Guitar page, as plain chords-above-lyrics text with a header of facts."""
    match = UG_STORE.search(page)
    if not match:
        raise ValueError("no js-store data in the page")
    data = json.loads(html.unescape(match[1]))["store"]["page"]["data"]
    meta = data["tab_view"].get("meta") or {}
    tab = data.get("tab", {})
    header = [
        f"title: {tab.get('song_name', '')}",
        f"artist: {tab.get('artist_name', '')}",
        f"key: {meta.get('tonality') or tab.get('tonality_name') or ''}",
        f"capo: {meta.get('capo') or ''}",
    ]
    content = data["tab_view"]["wiki_tab"]["content"]
    content = re.sub(r"\[/?(tab|ch)\]", "", content).replace("\r", "")
    return "\n".join(header) + "\n\n" + content.strip() + "\n"


def fetch(url: str) -> str:
    request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (songbook new-song helper)"})
    with urllib.request.urlopen(request, timeout=30) as response:
        return response.read().decode("utf-8")


# Command line ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
commands = parser.add_subparsers(dest="command", required=True)
commands.add_parser("ug", help="print an Ultimate Guitar sheet as text").add_argument("url")
commands.add_parser("inline", help="convert chords-above-lyrics text to inline chords").add_argument("file", type=Path)
commands.add_parser("check", help="list chords that the chord lookup does not know").add_argument("file", type=Path)


def unknown_chords(text: str) -> list[str]:
    """The distinct bracketed chords in the text that the chord lookup has no diagram for, in order of use."""
    chords = dict.fromkeys(re.findall(r"\[([^\]]+)\]", text))
    return [chord for chord in chords if notation.CHORD.fullmatch(chord) and not is_known(chord)]


def main(args):
    sys.stdout.reconfigure(encoding="utf-8")  # Czech text; the Windows console default is not UTF-8
    if args.command == "ug":
        print(ultimate_guitar_sheet(fetch(args.url)), end="")
        return
    text = args.file.read_text(encoding="utf-8")
    writes_h = any(notation.uses_h(f"[{token}]") for token in re.findall(r"[^\s\[\]]+", text))
    if args.command == "inline":
        if writes_h:
            print("The sheet writes H (Czech notes): H written as B, B as Bb where the line fits a key so", file=sys.stderr)
        text = inline_chords(text)
        print(text, end="")
    if not writes_h and notation.b_looks_like_czech(text):
        print("B may be a Czech B flat: the chords fit a key better with Bb; check by ear", file=sys.stderr)
    unknown = unknown_chords(text)
    if unknown:
        print(f"Unknown chords (no diagram): {', '.join(unknown)}", file=sys.stderr)
        if args.command == "check":
            raise SystemExit(1)


if __name__ == "__main__":
    main(parser.parse_args())
