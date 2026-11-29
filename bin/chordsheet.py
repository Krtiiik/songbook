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

# Suffix spellings from chord sites, written the way own songs spell them: English with `m` for minor
# (Czech `mi`/`min` become `m` first), `+` for augmented, `dim` (the lookup draws it as dim7), `maj7` in full.
SUFFIX_SPELLINGS = {
    "4": "sus4", "2": "sus2", "sus": "sus4", "add2": "add9", "°": "dim",
    "maj": "maj7", "7maj": "maj7", "m7maj": "mmaj7", "aug": "+", "aug7": "+7",
    # Czech added notes after a slash
    "sus4/7": "7sus4", "7/9": "9", "m7/5b": "m7b5", "7/5b": "7b5", "7/5+": "+7",
}
MINOR = re.compile(r"^min?")
# Suffixes are built from these parts only, so that lyric words ("Dej", "Bez") are not taken for chords.
# After the slash comes a bass note or a Czech added note (Esus4/7, Hmi7/5b).
CHORD = re.compile(
    r"^([A-H])([#♯b♭]?)((?:maj|min|mi|m|M|sus|add|dim|aug|alt|\d|[#b+°()])*)"
    r"(?:/([A-H][#♯b♭]?|\d+[#b+]?))?$"
)
ACCIDENTAL_SPELLING = {"♯": "#", "♭": "b"}


def normalize_note(letter: str, accidental: str, czech: bool = False) -> str:
    """The note in English notation: H becomes B, ♯ and ♭ become # and b. In Czech notation B is B flat."""
    accidental = ACCIDENTAL_SPELLING.get(accidental, accidental)
    if letter == "B" and czech and not accidental:
        return "Bb"
    return ("B" if letter == "H" else letter) + accidental


def normalize_chord(name: str, czech: bool = False) -> str:
    """The chord in the spelling own songs use (Hmi -> Bm, B4 -> Bsus4, D/H -> D/B); other text unchanged.

    With `czech`, the sheet uses Czech note names, so B is B flat (see uses_czech_notes).
    """
    match = CHORD.match(name)
    if not match:
        return name
    suffix, bass = match[3], ""
    if match[4] and match[4][0].isdigit():
        suffix += "/" + match[4]
    elif match[4]:
        bass = "/" + normalize_note(match[4][0], match[4][1:], czech)
    suffix = MINOR.sub("m", suffix)
    suffix = SUFFIX_SPELLINGS.get(suffix, suffix)
    return normalize_note(match[1], match[2], czech) + suffix + bass


# Czech note names ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
# In Czech notation H is the English B and B is B flat. A sheet that writes H anywhere uses Czech names.
# A sheet without H is read as English, but its B can still be a Czech B flat (a song in F with no H):
# b_looks_like_czech finds those for a human to check.

MAJOR_SCALE = [0, 2, 4, 5, 7, 9, 11]
DIATONIC_MINOR = [False, True, True, False, False, True, None]  # the 7th degree is diminished: never matched
SEMITONES = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11, "H": 11}
CHORD_ROOT = re.compile(r"\[([A-H])([#b]?)(mi?(?!a))?")


def uses_czech_notes(text: str) -> bool:
    """Whether the chord lines (or bracketed chords) of a sheet write H, so its B means B flat."""
    tokens = [token for line in text.split("\n") if is_chord_line(line) for token in line.split()]
    tokens += re.findall(r"\[([^\]]+)\]", text)
    return any(CHORD.match(token) and (token[0] == "H" or "/H" in token) for token in tokens)


def key_fit(chords: list[tuple[int, bool]]) -> float:
    """The share of chords (root semitone, minor) that belong to the best fitting major key or its minor."""
    best = 0
    for key in range(12):
        diatonic = {((key + MAJOR_SCALE[i]) % 12, DIATONIC_MINOR[i]) for i in range(7)}
        best = max(best, sum(chord in diatonic for chord in chords))
    return best / len(chords) if chords else 0


def b_looks_like_czech(text: str) -> bool:
    """Whether the bracketed chords fit a key clearly better when their bare B is read as B flat."""
    english, czech = [], []
    for letter, accidental, minor in CHORD_ROOT.findall(text):
        root = (SEMITONES[letter] + {"#": 1, "b": -1}.get(accidental, 0)) % 12
        english.append((root, bool(minor)))
        czech.append(((root - 1) % 12 if letter == "B" and not accidental else root, bool(minor)))
    # Songs that change key or use borrowed chords gain a little either way; on the scraped songs
    # (all English B) the gain stays below 0.1.
    return english != czech and key_fit(czech) - key_fit(english) >= 0.1


def is_known(name: str) -> bool:
    """Whether the chord lookup has a diagram for the chord."""
    return pdf.chord_diagram(name) is not None


def is_chord_line(line: str) -> bool:
    """Whether a line holds only chord names (and bar lines), so it belongs above a lyric line."""
    tokens = [token for token in line.split() if token != "|"]
    return bool(tokens) and all(CHORD.match(token) for token in tokens)


# Chords above lyrics -> inline ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~


def place_chords(chord_line: str, lyric: str, czech: bool = False) -> str:
    """The lyric with each chord put in brackets at the column where it stood above the lyric."""
    chords = [(m.start(), normalize_chord(m.group(), czech)) for m in re.finditer(r"\S+", chord_line) if m.group() != "|"]
    text = lyric.ljust(max([len(lyric)] + [column for column, _ in chords]))
    for column, chord in reversed(chords):
        text = text[:column] + f"[{chord}]" + text[column:]
    return " ".join(text.split())  # the padding for chords past the lyric's end, and column spacing


def inline_chords(text: str) -> str:
    """Chords-above-lyrics text as inline ChordPro chords; blank lines between chords and lyric are skipped."""
    lines = [line.rstrip() for line in text.replace("\r", "").split("\n")]
    czech = uses_czech_notes(text)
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
            out.append(place_chords(line, lines[j], czech))
            i = j + 1
        else:
            out.append(place_chords(line, "", czech))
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
        if uses_czech_notes(text):
            print("Czech note names (the sheet writes H): H written as B, B as Bb", file=sys.stderr)
        text = inline_chords(text)
        print(text, end="")
    if b_looks_like_czech(text):
        print("B may be a Czech B flat: the chords fit a key better with Bb; check by ear", file=sys.stderr)
    unknown = unknown_chords(text)
    if unknown:
        print(f"Unknown chords (no diagram): {', '.join(unknown)}", file=sys.stderr)
        if args.command == "check":
            raise SystemExit(1)


if __name__ == "__main__":
    main(parser.parse_args())
