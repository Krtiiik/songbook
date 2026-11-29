"""Tests for chord notation helpers. Run with: uv run python -m unittest discover tests -p test_notation.py"""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "bin"))

import notation


class SplitChordsTest(unittest.TestCase):
    def test_several_chords_in_one_bracket_are_split(self):
        self.assertEqual(notation.split_chords("in[Asus4 Am]side"), "in[Asus4][Am]side")
        self.assertEqual(notation.split_chords("[Em - Edim B7]tvá"), "[Em][Edim][B7]tvá")
        self.assertEqual(notation.split_chords("[Am-G-F, C|0.7]"), "[Am][G][F][C]")

    def test_a_single_chord_is_unchanged(self):
        self.assertEqual(notation.split_chords("[C/G]a [N.C.]b"), "[C/G]a [N.C.]b")


class EnglishNotesTest(unittest.TestCase):
    def test_h_is_written_as_b(self):
        self.assertEqual(notation.english_notes("[Em]la [H7]la\n[G/H]la"), "[Em]la [B7]la\n[G/B]la")

    def test_without_h_b_stays_b(self):
        text = "[F]la [B]la [C]la [Dm]la"
        self.assertEqual(notation.english_notes(text), text)

    def test_in_a_song_with_h_b_is_b_flat_where_the_chords_around_it_fit_that_key(self):
        # Prsa (Michal Horák) on JRadl: B7 written H7, B flat written B
        text = "[G]vhod [D]nad [H7]nima\n\n[B]A proto [F]dámy [C]myslet [Dmi]samy\njsou [B]citlivé [F]ve [C]jiní"
        self.assertEqual(notation.english_notes(text),
                         "[G]vhod [D]nad [B7]nima\n\n[Bb]A proto [F]dámy [C]myslet [Dmi]samy\njsou [Bb]citlivé [F]ve [C]jiní")

    def test_in_a_song_with_h_b_stays_b_where_it_fits_as_b(self):
        # Island (Wabi Ryvola) on JRadl: H7 and Bm are both on B
        text = "[G]tam [Em]Island [Bm]den [C]knot [H7]vic"
        self.assertEqual(notation.english_notes(text), "[G]tam [Em]Island [Bm]den [C]knot [B7]vic")

    def test_b_flat_and_other_chords_are_unchanged(self):
        self.assertEqual(notation.english_notes("[H]a [Bb]b [Bbm]c [N.C.]d"), "[B]a [Bb]b [Bbm]c [N.C.]d")

    def test_section_labels_are_not_chords(self):
        self.assertEqual(notation.english_notes("[Bridge]\n[Hook]\n[F]a [H]b"), "[Bridge]\n[Hook]\n[F]a [B]b")


class DoubtfulBTest(unittest.TestCase):
    def test_b_that_fits_the_key_only_as_b_flat_is_doubtful(self):
        self.assertTrue(notation.b_looks_like_czech("[F]la [Dm]la [Gm]la [B]la [C]la [F]"))
        self.assertFalse(notation.b_looks_like_czech("[E]la [A]la [B]la [C#m]la [E]"))
        self.assertFalse(notation.b_looks_like_czech("[F]la [Dm]la [Bb]la [C]la"))


if __name__ == "__main__":
    unittest.main()
