"""Tests for the JRadl songbook scraper. Run with: uv run python -m unittest discover tests -p test_jradl.py"""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "bin"))

from scraping import jradl


def song(lyrics: str) -> dict:
    return {"id": 1, "title": "Píseň", "verses": [{"name": "1", "lyrics": lyrics}]}


class ChordsTest(unittest.TestCase):
    def test_several_chords_in_one_bracket_are_split(self):
        chordpro = jradl.jradl_to_chordpro(song("[H7]říkalas: [Em - Edim B7]tvá"))
        self.assertIn("[B7]říkalas: [Em][Edim][B7]tvá", chordpro)

    def test_czech_b_flat_becomes_bb_and_h_becomes_b(self):
        # Prsa (Michal Horák): B7 written H7, B flat written B
        chordpro = jradl.jradl_to_chordpro(song("nad [H7]nima\n[B]A proto [F]dámy [C]myslet [Dmi]samy"))
        self.assertIn("nad [B7]nima\n[Bb]A proto [F]dámy [C]myslet [Dmi]samy", chordpro)


if __name__ == "__main__":
    unittest.main()
