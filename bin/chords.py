#!/usr/bin/env python3
"""The chord library: chord shapes for each instrument, and the lookup of a chord name to its shapes.

The shapes are kept by hand in chords/<instrument>.toml, ordered from the shape most players expect (the
default, drawn in the PDF) to less usual ones. Other spellings of chord names are in chords/aliases.toml.
`main` builds both into web/chords.json, which the website and the PDF read.

    uv run bin/chords.py          # rebuild web/chords.json
    uv run bin/chords.py check    # list shapes whose notes do not fit their chord

The lookup exists twice, here and in web/js/chords.js, because the website looks up transposed chords in the
browser. Both read their data from chords.json and must pass the cases in tests/chord_cases.json.
"""

import argparse
import json
import re
import sys
import tomllib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCES = ROOT / "chords"
OUTPUT = ROOT / "web" / "chords.json"
INSTRUMENTS = ["guitar", "ukulele"]

# Note names in chord names of the library, as transpose.js writes them
NOTE_NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "G#", "A", "Bb", "B"]
SEMITONES = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11, "H": 11}
ACCIDENTALS = {"": 0, "#": 1, "♯": 1, "b": -1, "♭": -1}
CHORD = re.compile(r"^([A-H])([#♯b♭]?)([^/]*)(?:/(.+))?$")
NOTE = re.compile(r"^([A-H])([#♯b♭]?)$")

DIAGRAM_FRETS = 4  # frets a diagram shows; a shape must fit in them
SLASH_STRINGS = 3  # a derived slash chord puts its bass on one of this many lowest strings
MIN_SOUNDING = 3  # strings that must still sound in a derived slash chord


def note_semitone(note: str) -> int | None:
    """Semitone (0-11) of a note name such as "Bb" or "H", or None."""
    match = NOTE.match(note)
    return None if not match else (SEMITONES[match[1]] + ACCIDENTALS[match[2]]) % 12


# Shapes ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
# A shape is written "x32010 032010": the fret of each string from the lowest, then the finger on each string.
# `x` is a muted string, 0 an open one. When a fret is 10 or more, frets are separated by dashes
# ("x-10-12-12-12-10"). Fingers are 1-4 (0 for none); the fingers part may be left out.


def parse_shape(text: str, strings: int) -> tuple[list[int], list[int] | None]:
    """Frets (-1 muted, 0 open, absolute fret otherwise) and fingers of a shape written as text."""
    parts = text.split()
    if not 1 <= len(parts) <= 2:
        raise ValueError(f"shape {text!r}: expected frets and optional fingers")
    cells = parts[0].split("-") if "-" in parts[0] else list(parts[0])
    frets = [-1 if cell.lower() == "x" else int(cell) for cell in cells]
    fingers = [int(cell) for cell in parts[1]] if len(parts) == 2 else None
    if len(frets) != strings or (fingers is not None and len(fingers) != strings):
        raise ValueError(f"shape {text!r}: expected {strings} strings")
    if fingers is not None and any((fret > 0) != (finger > 0) for fret, finger in zip(frets, fingers)):
        raise ValueError(f"shape {text!r}: a finger on every fretted string and on no other")
    return frets, fingers


def format_shape(frets: list[int], fingers: list[int] | None) -> str:
    """A shape as text, the reverse of parse_shape."""
    cells = ["x" if fret < 0 else str(fret) for fret in frets]
    text = "-".join(cells) if max(frets) >= 10 else "".join(cells)
    return text if fingers is None else f"{text} {''.join(map(str, fingers))}"


def position_of(frets: list[int]) -> int:
    """The fret a diagram starts at: 1 when the shape fits the first frets, else its lowest fretted fret."""
    fretted = [fret for fret in frets if fret > 0]
    return 1 if not fretted or max(fretted) <= DIAGRAM_FRETS else min(fretted)


def barres_of(frets: list[int], fingers: list[int] | None) -> list[list[int]]:
    """Barres as [fret, from string, to string]: one finger holding two or more strings at the same fret."""
    barres = []
    for finger in sorted(set(fingers or [])):
        if finger == 0:
            continue
        held = [i for i, f in enumerate(fingers) if f == finger]
        fret = frets[held[0]]
        if len(held) < 2 or any(frets[i] != fret for i in held):
            continue
        # Every string under the barre must be held at the barre or behind it
        if all(frets[i] >= fret for i in range(held[0], held[-1] + 1)):
            barres.append([fret, held[0], held[-1]])
    return barres


def shape_data(frets: list[int], fingers: list[int] | None) -> dict:
    """A shape as chords.json stores it: absolute frets, fingers, barres and the fret the diagram starts at."""
    position = position_of(frets)
    fretted = [fret for fret in frets if fret > 0]
    if fretted and max(fretted) - position >= DIAGRAM_FRETS:
        raise ValueError(f"shape {format_shape(frets, fingers)!r} does not fit in {DIAGRAM_FRETS} frets")
    data = {"frets": frets, "position": position}
    if fingers is not None:
        data["fingers"] = fingers
    if barres := barres_of(frets, fingers):
        data["barres"] = barres
    return data


# Building chords.json ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~


def load_instrument(path: Path) -> dict:
    data = tomllib.loads(path.read_text(encoding="utf-8"))
    tuning = [note_semitone(re.sub(r"\d", "", note)) for note in data["tuning"]]
    chords = {}
    for name, shapes in data["chords"].items():
        try:
            chords[name] = [shape_data(*parse_shape(shape, len(tuning))) for shape in shapes]
        except ValueError as error:
            raise SystemExit(f"{path.name}, {name}: {error}")
    return {"label": data["label"], "tuning": tuning, "slashBass": data["slash_bass"], "chords": chords}


def build() -> dict:
    """The content of chords.json."""
    aliases = tomllib.loads((SOURCES / "aliases.toml").read_text(encoding="utf-8"))
    return {
        "notes": NOTE_NAMES,
        # Longest prefix first, so `min` wins over `mi`
        "prefixes": sorted(aliases["prefixes"].items(), key=lambda item: -len(item[0])),
        "aliases": aliases["suffixes"],
        "instruments": {name: load_instrument(SOURCES / f"{name}.toml") for name in INSTRUMENTS},
    }


def dumps(data: dict) -> str:
    """chords.json text: compact, but one chord per line so that a change to the library shows as a small diff."""
    compact = lambda value: json.dumps(value, ensure_ascii=False, separators=(",", ":"))
    instruments = []
    for name, instrument in data["instruments"].items():
        head = compact({key: value for key, value in instrument.items() if key != "chords"})[:-1]
        chords = ",\n".join(f"{compact(chord)}:{compact(shapes)}" for chord, shapes in instrument["chords"].items())
        instruments.append(f"{compact(name)}:{head},\"chords\":{{\n{chords}\n}}}}")
    rest = compact({key: value for key, value in data.items() if key != "instruments"})[1:-1]
    return "{" + rest + ",\"instruments\":{\n" + ",\n".join(instruments) + "\n}}\n"


# Lookup ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
# Keep in step with web/js/chords.js.

_library: dict | None = None


def library() -> dict:
    """The content of chords.json, read once."""
    global _library
    if _library is None:
        _library = json.loads(OUTPUT.read_text(encoding="utf-8"))
    return _library


def canonical(db: dict, name: str) -> tuple[str, int | None] | None:
    """The library's name of the chord without its bass, and the bass semitone; None for no chord."""
    match = CHORD.match(name.strip())
    if not match:
        return None
    root = note_semitone(match[1] + match[2])
    suffix, bass = match[3], None
    if match[4] is not None:
        bass = note_semitone(match[4])
        if bass is None:  # not a bass note but a Czech added note (Esus4/7)
            suffix += "/" + match[4]
    for prefix, replacement in db["prefixes"]:
        if suffix.startswith(prefix):
            suffix = replacement + suffix[len(prefix):]
            break
    suffix = db["aliases"].get(suffix, suffix)
    return db["notes"][root] + suffix, bass


def derive_slash(shape: dict, bass: int, tuning: list[int]) -> dict | None:
    """The shape with the bass note on one of the lowest strings and the strings below it muted, or None.

    The bass goes on the lowest string where it is in reach of the shape's other fingers; a shape at the nut
    stays there. Fingers are dropped, because the hand changes.
    """
    frets = shape["frets"]
    sounding = [i for i, fret in enumerate(frets) if fret >= 0]
    if sounding and (tuning[sounding[0]] + frets[sounding[0]]) % 12 == bass:
        return shape  # the bass already sounds lowest
    for string in range(min(SLASH_STRINGS, len(frets))):
        fret = (bass - tuning[string]) % 12
        others = [f for f in frets[string + 1:] if f > 0]  # strings below the bass are muted
        reach = others + [fret] if fret > 0 else others
        if reach and max(reach) - min(reach) >= DIAGRAM_FRETS or shape["position"] == 1 and fret > DIAGRAM_FRETS:
            continue
        new = [-1] * string + [fret] + frets[string + 1:]
        if sum(f >= 0 for f in new) < MIN_SOUNDING:
            continue
        barres = []
        for barre_fret, start, end in shape.get("barres", []):
            start = max(start, string + 1) if new[string] < barre_fret else max(start, string)
            if end > start and all(new[i] >= barre_fret for i in range(start, end + 1)):
                barres.append([barre_fret, start, end])
        data = {"frets": new, "position": position_of(new)}
        if barres:
            data["barres"] = barres
        return data
    return None


def lookup(name: str, instrument: str = "guitar", db: dict | None = None) -> dict | None:
    """The shapes of a chord, default first, as {"name", "shapes", "bass"}; None when there is none.

    A slash chord without shapes of its own gets shapes derived from its chord. When none can be derived (or
    the instrument has no bass string), it gets the chord's shapes and "bass" names the bass they leave out.
    """
    db = db or library()
    parsed = canonical(db, name)
    if parsed is None:
        return None
    chord, bass = parsed
    data = db["instruments"][instrument]
    if bass is None:
        shapes = data["chords"].get(chord)
        return {"name": chord, "shapes": shapes, "bass": None} if shapes else None

    slash = f"{chord}/{db['notes'][bass]}"
    if shapes := data["chords"].get(slash):
        return {"name": slash, "shapes": shapes, "bass": None}
    shapes = data["chords"].get(chord)
    if not shapes:
        return None
    if data["slashBass"]:
        derived = []
        for shape in shapes:
            if (new := derive_slash(shape, bass, data["tuning"])) and new["frets"] not in [d["frets"] for d in derived]:
                derived.append(new)
        if derived:
            return {"name": slash, "shapes": derived, "bass": None}
    return {"name": chord, "shapes": shapes, "bass": db["notes"][bass]}


# Checking shapes ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
# Notes of each suffix, in semitones above the root. A shape may leave notes out (the fifth, the root on
# ukulele) but must not add others.

SUFFIX_NOTES = {
    "": {0, 4, 7}, "m": {0, 3, 7}, "5": {0, 7}, "6": {0, 4, 7, 9}, "69": {0, 2, 4, 7, 9},
    "7": {0, 4, 7, 10}, "7#9": {0, 3, 4, 7, 10}, "7b5": {0, 4, 6, 10}, "7b9": {0, 1, 4, 7, 10},
    "7sus4": {0, 5, 7, 10}, "9": {0, 2, 4, 7, 10}, "9#11": {0, 2, 4, 6, 7, 10}, "9b5": {0, 2, 4, 6, 10},
    "11": {0, 2, 4, 5, 7, 10}, "13": {0, 2, 4, 5, 7, 9, 10}, "add9": {0, 2, 4, 7}, "add11": {0, 4, 5, 7},
    "alt": {0, 1, 3, 4, 6, 8, 10}, "aug": {0, 4, 8}, "aug7": {0, 4, 8, 10}, "aug9": {0, 2, 4, 8, 10},
    "dim": {0, 3, 6}, "dim7": {0, 3, 6, 9}, "m6": {0, 3, 7, 9}, "m69": {0, 2, 3, 7, 9}, "m7": {0, 3, 7, 10},
    "m7b5": {0, 3, 6, 10}, "m9": {0, 2, 3, 7, 10}, "m9b5": {0, 2, 3, 6, 10}, "m11": {0, 2, 3, 5, 7, 10},
    "m13": {0, 2, 3, 5, 7, 9, 10}, "m7add11": {0, 3, 5, 7, 10}, "madd9": {0, 2, 3, 7},
    "maj7": {0, 4, 7, 11}, "maj7#5": {0, 4, 8, 11}, "maj7b5": {0, 4, 6, 11}, "maj7sus2": {0, 2, 7, 11},
    "maj9": {0, 2, 4, 7, 11}, "maj11": {0, 2, 4, 5, 7, 11}, "maj13": {0, 2, 4, 5, 7, 9, 11},
    "mmaj7": {0, 3, 7, 11}, "mmaj7b5": {0, 3, 6, 11}, "mmaj9": {0, 2, 3, 7, 11}, "mmaj11": {0, 2, 3, 5, 7, 11},
    "sus2": {0, 2, 7}, "sus4": {0, 5, 7}, "sus2sus4": {0, 2, 5, 7}, "6sus2": {0, 2, 7, 9},
    "9sus2": {0, 2, 7, 10}, "7b9#5": {0, 1, 4, 8, 10}, "13b9": {0, 1, 4, 7, 9, 10},
    "13b5b9": {0, 1, 4, 6, 9, 10}, "7b9b13": {0, 1, 4, 7, 8, 10}, "7#9b13": {0, 3, 4, 7, 8, 10},
}
NAME = re.compile(r"^([A-G][#b]?)([^/]*)(?:/([A-G][#b]?))?$")


def shape_problems(name: str, frets: list[int], tuning: list[int], bass_string: bool) -> list[str]:
    """What is wrong with a shape of a chord: notes outside the chord, a missing root or the wrong bass."""
    match = NAME.match(name)
    root, suffix, bass = note_semitone(match[1]), match[2], match[3]
    if suffix not in SUFFIX_NOTES:
        return [f"unknown suffix {suffix!r}"]
    notes = [(tuning[i] + fret) % 12 for i, fret in enumerate(frets) if fret >= 0]
    allowed = {(root + n) % 12 for n in SUFFIX_NOTES[suffix]}
    if bass:
        allowed.add(note_semitone(bass))
    problems = []
    if extra := {NOTE_NAMES[n] for n in notes if n not in allowed}:
        problems.append("notes outside the chord: " + ", ".join(sorted(extra)))
    if root not in notes and bass_string:
        problems.append("no root")
    if bass and bass_string and notes and notes[0] != note_semitone(bass):
        problems.append(f"lowest note is not {bass}")
    return problems


# Command line ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

parser = argparse.ArgumentParser(description="Build or check the chord library.")
parser.add_argument("command", nargs="?", default="build", choices=["build", "check"])


def main(args):
    data = build()
    if args.command == "build":
        OUTPUT.write_text(dumps(data), encoding="utf-8", newline="\n")
        return
    count = 0
    for name, instrument in data["instruments"].items():
        for chord, shapes in instrument["chords"].items():
            for index, shape in enumerate(shapes):
                for problem in shape_problems(chord, shape["frets"], instrument["tuning"], instrument["slashBass"]):
                    print(f"{name} {chord} #{index + 1} {format_shape(shape['frets'], None)}: {problem}")
                    count += 1
    sys.exit(1 if count else 0)


if __name__ == "__main__":
    main(parser.parse_args())
