"""Helpers for the /new-song skill: read web chord sheets and write their chords the way own songs do.

Chord sites put chords on their own line above the lyrics and spell chords in many ways (Czech H, mi, B4).
Own songs use inline ChordPro chords in the spellings that the chord lookup (bin/pdf.py, web/js/chords.js)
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

import pdf

# Chord names ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

# Suffix spellings from chord sites, written as the chord database names them. The lookup's own aliases
# (pdf.SUFFIX_ALIASES) come first; these are the extra ones that only appear when a song is drafted.
EXTRA_SUFFIX_ALIASES = {"4": "sus4", "2": "sus2", "°": "dim", "mi9": "m9", "mi6": "m6", "min7": "m7", "m7maj": "mmaj7"}
SUFFIX_ALIASES = pdf.SUFFIX_ALIASES | EXTRA_SUFFIX_ALIASES
# Suffixes are built from these parts only, so that lyric words ("Dej", "Bez") are not taken for chords.
CHORD = re.compile(r"^([A-H])([#♯b♭]?)((?:maj|min|mi|m|M|sus|add|dim|aug|alt|\d|[#b+°()])*)(?:/([A-H][#♯b♭]?))?$")
ACCIDENTAL_SPELLING = {"♯": "#", "♭": "b"}


def normalize_note(letter: str, accidental: str) -> str:
    """The note in English notation: Czech H becomes B, ♯ and ♭ become # and b."""
    return ("B" if letter == "H" else letter) + ACCIDENTAL_SPELLING.get(accidental, accidental)


def normalize_chord(name: str) -> str:
    """The chord in the spelling own songs use (Hmi -> Bm, B4 -> Bsus4, D/H -> D/B); other text unchanged."""
    match = CHORD.match(name)
    if not match:
        return name
    suffix = SUFFIX_ALIASES.get(match[3], match[3])
    bass = "/" + normalize_note(match[4][0], match[4][1:]) if match[4] else ""
    return normalize_note(match[1], match[2]) + suffix + bass


def is_known(name: str) -> bool:
    """Whether the chord lookup has a diagram for the chord."""
    return pdf.chord_diagram(name) is not None


def is_chord_line(line: str) -> bool:
    """Whether a line holds only chord names (and bar lines), so it belongs above a lyric line."""
    tokens = [token for token in line.split() if token != "|"]
    return bool(tokens) and all(CHORD.match(token) for token in tokens)


# Chords above lyrics -> inline ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~


def place_chords(chord_line: str, lyric: str) -> str:
    """The lyric with each chord put in brackets at the column where it stood above the lyric."""
    chords = [(m.start(), normalize_chord(m.group())) for m in re.finditer(r"\S+", chord_line) if m.group() != "|"]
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
    return re.sub(r"\n{3,}", "\n\n", "\n".join(out)).strip() + "\n"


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
    return [chord for chord in chords if CHORD.match(chord) and not is_known(chord)]


def main(args):
    sys.stdout.reconfigure(encoding="utf-8")  # Czech text; the Windows console default is not UTF-8
    if args.command == "ug":
        print(ultimate_guitar_sheet(fetch(args.url)), end="")
        return
    text = args.file.read_text(encoding="utf-8")
    if args.command == "inline":
        text = inline_chords(text)
        print(text, end="")
    unknown = unknown_chords(text)
    if unknown:
        print(f"Unknown chords (no diagram): {', '.join(unknown)}", file=sys.stderr)
        if args.command == "check":
            raise SystemExit(1)


if __name__ == "__main__":
    main(parser.parse_args())
