"""Chord notation in scraped and drafted songs: several chords in one bracket, and Czech note names.

In Czech notation H is the English B and B is B flat. Own songs and the website use English notes, so H is
always written as B. A bare B is the hard part: songbooks that write H often still write B for the same chord
(Hm and Bm in one song), but some use B for B flat (Prsa on JRadl: `[B]A proto [F]dámy [C]... [Dmi]`).
So in a song that writes H, each line decides: its bare B is B flat when the line's chords fit a key better
that way. A song without H keeps its B; b_looks_like_czech finds the doubtful ones for a human to check.
"""

import re

# Several chords in one bracket: [G D], [Am-G-F, C]; a `|...` part (Marian's chord scale) is dropped
CHORD_BRACKET = re.compile(r"\[([^\[\]\n]*?)(?:\|[^\[\]\n]*)?\]")

SEMITONES = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11, "H": 11}
ACCIDENTALS = {"#": 1, "♯": 1, "b": -1, "♭": -1}
MAJOR_SCALE = [0, 2, 4, 5, 7, 9, 11]
DIATONIC_MINOR = [False, True, True, False, False, True, None]  # the 7th degree is diminished: never matched
# A chord name (use fullmatch). Suffixes are built from these parts only, so that words ("Dej", "Bridge")
# are not taken for chords. After the slash comes a bass note or a Czech added note (Esus4/7, Hmi7/5b).
CHORD = re.compile(
    r"([A-H])([#♯b♭]?)((?:maj|min|mi|m|M|sus|add|dim|aug|alt|\d|[#b+°()])*)"
    r"(?:/([A-H][#♯b♭]?|\d+[#b+]?))?"
)
BRACKET = re.compile(r"\[([^\[\]\n]+)\]")


def split_chords(text: str) -> str:
    """Each chord in its own bracket, so that it transposes and gets a diagram."""
    def split(match: re.Match) -> str:
        chords = [chord for chord in re.split(r"[\s,\-]+", match.group(1)) if chord]
        return "".join(f"[{chord}]" for chord in chords)
    return CHORD_BRACKET.sub(split, text)


def chords_in(text: str) -> list[re.Match]:
    """The CHORD matches of the bracketed chords in the text (section labels and N.C. are left out)."""
    return [match for bracket in BRACKET.finditer(text) if (match := CHORD.fullmatch(bracket[1]))]


def is_bare_b(letter: str, accidental: str) -> bool:
    return letter == "B" and not accidental


def chord_roots(text: str, b_flat: bool = False) -> list[tuple[int, bool]]:
    """(root semitone, minor) of each bracketed chord; with `b_flat`, a bare B is read as B flat."""
    roots = []
    for chord in chords_in(text):
        root = SEMITONES[chord[1]] + ACCIDENTALS.get(chord[2], 0) - (b_flat and is_bare_b(chord[1], chord[2]))
        roots.append((root % 12, chord[3].startswith("m") and not chord[3].startswith("maj")))
    return roots


def key_fit(chords: list[tuple[int, bool]]) -> float:
    """The share of chords (root semitone, minor) that belong to the best fitting major key or its minor."""
    best = 0
    for key in range(12):
        diatonic = {((key + MAJOR_SCALE[i]) % 12, DIATONIC_MINOR[i]) for i in range(7)}
        best = max(best, sum(chord in diatonic for chord in chords))
    return best / len(chords) if chords else 0


def fits_better_as_b_flat(text: str) -> float:
    """How much better the bracketed chords fit a key when their bare B is read as B flat (negative: worse)."""
    return key_fit(chord_roots(text, b_flat=True)) - key_fit(chord_roots(text))


def english_note(note: str, b_flat: bool) -> str:
    letter, accidental = note[0], note[1:]
    if b_flat and is_bare_b(letter, accidental):
        return "Bb"
    return ("B" if letter == "H" else letter) + accidental


def english_chord(name: str, b_flat: bool) -> str:
    """The chord with H written as B, and with `b_flat`, a bare B (root or bass) as Bb; other text unchanged."""
    chord = CHORD.fullmatch(name)
    if not chord:
        return name
    bass = chord[4] or ""
    if bass[:1].isalpha():
        bass = english_note(bass, b_flat)
    return english_note(chord[1] + chord[2], b_flat) + chord[3] + ("/" + bass if chord[4] else "")


def uses_h(text: str) -> bool:
    """Whether a bracketed chord in the text has H as its root or bass."""
    return any(chord[1] == "H" or (chord[4] or "").startswith("H") for chord in chords_in(text))


def english_notes(text: str) -> str:
    """ChordPro text with English note names: H becomes B, and in a song that writes H, a bare B becomes Bb
    on each line whose chords fit a key better that way."""
    czech = uses_h(text)
    def line_in_english(line: str) -> str:
        b_flat = czech and fits_better_as_b_flat(line) > 0
        return BRACKET.sub(lambda bracket: f"[{english_chord(bracket[1], b_flat)}]", line)
    return "\n".join(line_in_english(line) for line in text.split("\n"))


def b_looks_like_czech(text: str) -> bool:
    """Whether a song without H fits a key clearly better when its bare B is read as B flat."""
    # Songs that change key or use borrowed chords gain a little either way; on the scraped songs
    # (English B) the gain stays below 0.1.
    has_bare_b = any(is_bare_b(c[1], c[2]) or (c[4] or "") == "B" for c in chords_in(text))
    return has_bare_b and fits_better_as_b_flat(text) >= 0.1
