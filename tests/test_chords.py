"""Tests for the chord library. Run with: uv run python -m unittest discover tests"""

import json
import re
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "bin"))

import chords

CASES = json.loads((Path(__file__).parent / "chord_cases.json").read_text(encoding="utf-8"))
SONGS = Path(__file__).resolve().parent.parent / "songs"


class LookupTest(unittest.TestCase):
    def test_spellings_find_the_chord_of_the_library(self):
        for spelling, name in CASES["names"]:
            self.assertEqual(chords.lookup(spelling)["name"], name, spelling)

    def test_default_shapes(self):
        for instrument, name, frets, bass in CASES["frets"]:
            found = chords.lookup(name, instrument)
            self.assertEqual((found["shapes"][0]["frets"], found["bass"]), (frets, bass), f"{instrument} {name}")

    def test_things_that_are_not_chords_have_no_shapes(self):
        for text in CASES["none"]:
            self.assertIsNone(chords.lookup(text), text)

    def test_slash_chord_puts_its_bass_lowest(self):
        tuning = chords.library()["instruments"]["guitar"]["tuning"]
        for name in ["Am7/G", "D7/F#", "Em7/D", "C/B", "Dm7/C", "A7/E"]:
            for shape in chords.lookup(name)["shapes"]:
                lowest = next(i for i, fret in enumerate(shape["frets"]) if fret >= 0)
                bass = chords.note_semitone(name.split("/")[1])
                self.assertEqual((tuning[lowest] + shape["frets"][lowest]) % 12, bass, f"{name} {shape['frets']}")

    def test_muted_strings_below_the_bass_do_not_limit_its_reach(self):
        shape = {"frets": [3, 6, 7, 7, -1, -1], "position": 6}
        self.assertEqual(chords.derive_slash(shape, 5, [4, 9, 2, 7, 11, 4])["frets"], [-1, 8, 7, 7, -1, -1])

    def test_slash_chord_on_an_instrument_without_bass_names_the_missing_bass(self):
        found = chords.lookup("Am7/G", "ukulele")
        self.assertEqual((found["name"], found["bass"]), ("Am7", "G"))


class ShapeTest(unittest.TestCase):
    def test_shape_text_round_trips(self):
        for text in ["x32010 032010", "x-10-12-12-12-10 013331", "2x0232"]:
            self.assertEqual(chords.format_shape(*chords.parse_shape(text, 6)), text)

    def test_one_finger_on_several_strings_at_one_fret_is_a_barre(self):
        self.assertEqual(chords.barres_of([1, 3, 3, 2, 1, 1], [1, 3, 4, 2, 1, 1]), [[1, 0, 5]])
        self.assertEqual(chords.barres_of([-1, 0, 2, 2, 2, 0], [0, 0, 1, 1, 1, 0]), [[2, 2, 4]])
        self.assertEqual(chords.barres_of([-1, 0, 2, 2, 1, 0], [0, 0, 2, 3, 1, 0]), [])

    def test_a_shape_high_on_the_neck_starts_at_its_lowest_fret(self):
        self.assertEqual(chords.position_of([-1, 3, 5, 5, 5, 3]), 3)
        self.assertEqual(chords.position_of([3, 2, 0, 0, 0, 3]), 1)


class LibraryTest(unittest.TestCase):
    def test_chords_json_is_built_from_the_chord_files(self):
        self.assertEqual(chords.OUTPUT.read_text(encoding="utf-8"), chords.dumps(chords.build()),
                         "run `uv run bin/chords.py` after changing chords/")

    def test_every_shape_has_only_notes_of_its_chord(self):
        for name, instrument in chords.build()["instruments"].items():
            for chord, shapes in instrument["chords"].items():
                for shape in shapes:
                    problems = chords.shape_problems(chord, shape["frets"], instrument["tuning"], instrument["slashBass"])
                    self.assertEqual(problems, [], f"{name} {chord} {chords.format_shape(shape['frets'], None)}")

    def test_every_chord_of_own_songs_has_a_shape_for_every_instrument(self):
        for song in SONGS.glob("*.cho"):
            for chord in set(re.findall(r"\[([^\]]+)\]", song.read_text(encoding="utf-8"))):
                if chords.CHORD.match(chord):
                    for instrument in chords.INSTRUMENTS:
                        self.assertIsNotNone(chords.lookup(chord, instrument), f"{song.name}: {chord} ({instrument})")

    def test_rare_chords_from_the_sources_have_ukulele_shapes(self):
        for name in ["Cm13", "Em7add11", "D9sus2", "A6sus2", "Am13"]:
            self.assertEqual(chords.lookup(name, "ukulele")["name"], name)


if __name__ == "__main__":
    unittest.main()
