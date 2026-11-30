#!/usr/bin/env python3
"""One-time import of chords-db into the chord library (chords/<instrument>.toml).

chords-db (https://github.com/tombatossals/chords-db, MIT licence, by David Rubert) lists up to four positions
of each chord. The import keeps its order and at most four different shapes per chord. After the import the
TOML files are curated by hand and are the source of truth; this script is kept to show where the shapes came
from, not to run again over curated files.

    uv run bin/import_chords_db.py lib/guitar.json lib/ukulele.json
"""

import argparse
import json
from pathlib import Path

import chords

ROOT = Path(__file__).resolve().parent.parent
MAX_SHAPES = 4
COMMIT = "df06fa7b425cf5fd29485ff6591236b3557e3fac"  # chords-db commit the import was made from

INSTRUMENTS = {
    "guitar": {"label": "Kytara", "slash_bass": True},
    "ukulele": {"label": "Ukulele", "slash_bass": False},  # re-entrant tuning: no bass string
}
# chords-db suffixes in the library's spelling. "sus" is left out, it repeats sus4. A suffix starting with
# "b" would read as a flat root (E + b13b9 = Eb13b9).
SUFFIXES = {"major": "", "minor": "m", "sus": None, "b13b9": "7b9b13", "b13#9": "7#9b13"}

parser = argparse.ArgumentParser(description="Import chords-db into chords/<instrument>.toml.")
parser.add_argument("files", nargs="+", type=Path, help="chords-db lib/<instrument>.json files")


def note_name(note: str) -> str:
    return chords.NOTE_NAMES[chords.note_semitone(note)]


def suffix_name(suffix: str) -> str | None:
    if suffix in SUFFIXES:
        return SUFFIXES[suffix]
    if "/" in suffix:  # a bass note, spelled like other notes of the library
        quality, bass = suffix.split("/")
        return f"{quality}/{note_name(bass)}"
    return suffix


def shapes_of(positions: list[dict]) -> list[str]:
    shapes = []
    for position in positions:
        base = position["baseFret"]
        frets = [fret if fret <= 0 else fret + base - 1 for fret in position["frets"]]
        fingers = [max(finger, 0) for finger in position["fingers"]]
        if any((fret > 0) != (finger > 0) for fret, finger in zip(frets, fingers)):
            fingers = None  # chords-db fingers that do not match the frets
        if frets not in [chords.parse_shape(shape, len(frets))[0] for shape in shapes]:
            shapes.append(chords.format_shape(frets, fingers))
    return shapes[:MAX_SHAPES]


def toml_text(instrument: str, db: dict) -> str:
    info = INSTRUMENTS[instrument]
    tuning = ", ".join(f'"{note}"' for note in db["tunings"]["standard"])
    lines = [
        f"# {info['label']} chord shapes. Imported from chords-db (https://github.com/tombatossals/chords-db,",
        f"# commit {COMMIT[:7]}, MIT licence, see chords/LICENSE-chords-db), then curated by hand.",
        "#",
        "# Each chord lists its shapes from the one most players expect (the default, drawn in the PDF) to less",
        "# usual ones. A shape is the fret of each string from the lowest (x muted, 0 open; dashes between frets",
        "# when one is 10 or more), then the finger on each string (0 for none). Reorder shapes to change the",
        "# default, then run `uv run bin/chords.py` to rebuild web/chords.json.",
        "",
        f'label = "{info["label"]}"',
        f"tuning = [{tuning}]",
        f"slash_bass = {'true' if info['slash_bass'] else 'false'}  # derive slash chords by putting the bass lowest",
        "",
        "[chords]",
    ]
    by_root: dict[int, list[tuple[str, list[str]]]] = {}
    for group in db["chords"].values():
        for chord in group:
            suffix = suffix_name(chord["suffix"])
            if suffix is None:
                continue
            root = chords.note_semitone(chord["key"])
            name = chords.NOTE_NAMES[root] + suffix
            if name not in [known for known, _ in by_root.get(root, [])]:  # chords-db lists a few chords twice
                by_root.setdefault(root, []).append((name, shapes_of(chord["positions"])))
    for root in sorted(by_root):
        lines += ["", f"# {chords.NOTE_NAMES[root]}"]
        for name, shapes in by_root[root]:
            lines.append(f'"{name}" = [{", ".join(f"{chr(34)}{shape}{chr(34)}" for shape in shapes)}]')
    return "\n".join(lines) + "\n"


def main(args):
    for file in args.files:
        db = json.loads(file.read_text(encoding="utf-8"))
        instrument = db["main"]["name"]
        (chords.SOURCES / f"{instrument}.toml").write_text(toml_text(instrument, db), encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main(parser.parse_args())
