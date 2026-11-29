"""Tests for the chord sheet helpers. Run with: uv run python -m unittest discover tests -p test_chordsheet.py"""

import html
import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "bin"))

import chordsheet


def ug_page(content: str, capo: int = 1, tonality: str = "F") -> str:
    store = {"store": {"page": {"data": {
        "tab": {"song_name": "Chci Tančit", "artist_name": "Mirai", "tonality_name": tonality},
        "tab_view": {"meta": {"capo": capo, "tonality": tonality}, "wiki_tab": {"content": content}},
    }}}}
    return f'<html><div class="js-store" data-content="{html.escape(json.dumps(store))}"></div></html>'


class NormalizeChordTest(unittest.TestCase):
    def test_czech_h_becomes_b(self):
        self.assertEqual(chordsheet.normalize_chord("H"), "B")
        self.assertEqual(chordsheet.normalize_chord("Hmi"), "Bm")
        self.assertEqual(chordsheet.normalize_chord("H7"), "B7")

    def test_czech_h_in_the_bass_becomes_b(self):
        self.assertEqual(chordsheet.normalize_chord("G/H"), "G/B")

    def test_bare_number_suffixes_become_sus_chords(self):
        self.assertEqual(chordsheet.normalize_chord("B4"), "Bsus4")
        self.assertEqual(chordsheet.normalize_chord("D2"), "Dsus2")

    def test_site_spellings_become_own_song_spellings(self):
        self.assertEqual(chordsheet.normalize_chord("Ami"), "Am")
        self.assertEqual(chordsheet.normalize_chord("Hmi7"), "Bm7")
        self.assertEqual(chordsheet.normalize_chord("Cmin6"), "Cm6")
        self.assertEqual(chordsheet.normalize_chord("Cmaj"), "Cmaj7")
        self.assertEqual(chordsheet.normalize_chord("F7maj"), "Fmaj7")
        self.assertEqual(chordsheet.normalize_chord("Gsus"), "Gsus4")
        self.assertEqual(chordsheet.normalize_chord("Cadd2"), "Cadd9")

    def test_augmented_is_written_with_a_plus(self):
        self.assertEqual(chordsheet.normalize_chord("G#aug"), "G#+")
        self.assertEqual(chordsheet.normalize_chord("Gaug7"), "G+7")
        self.assertEqual(chordsheet.normalize_chord("C+"), "C+")

    def test_diminished_stays_dim(self):
        self.assertEqual(chordsheet.normalize_chord("C#dim"), "C#dim")
        self.assertEqual(chordsheet.normalize_chord("C#°"), "C#dim")

    def test_czech_added_notes_after_a_slash_join_the_suffix(self):
        self.assertEqual(chordsheet.normalize_chord("Esus4/7"), "E7sus4")
        self.assertEqual(chordsheet.normalize_chord("Hmi7/5b"), "Bm7b5")
        self.assertEqual(chordsheet.normalize_chord("G7/9"), "G9")

    def test_czech_b_is_b_flat_when_the_sheet_uses_czech_notes(self):
        self.assertEqual(chordsheet.normalize_chord("B", czech=True), "Bb")
        self.assertEqual(chordsheet.normalize_chord("Bmaj7", czech=True), "Bbmaj7")
        self.assertEqual(chordsheet.normalize_chord("F/B", czech=True), "F/Bb")
        self.assertEqual(chordsheet.normalize_chord("H", czech=True), "B")
        self.assertEqual(chordsheet.normalize_chord("B"), "B")

    def test_other_suffixes_stay_as_written(self):
        self.assertEqual(chordsheet.normalize_chord("Cadd9"), "Cadd9")
        self.assertEqual(chordsheet.normalize_chord("F#m7"), "F#m7")

    def test_non_chords_are_unchanged(self):
        self.assertEqual(chordsheet.normalize_chord("N.C."), "N.C.")

    def test_normalized_chords_have_diagrams(self):
        for name in ["H", "Hmi", "B4", "D2", "G/H", "Ami", "Cmaj", "G#aug", "C#dim", "Esus4/7", "Hmi7/5b"]:
            self.assertTrue(chordsheet.is_known(chordsheet.normalize_chord(name)), name)


class ChordLineTest(unittest.TestCase):
    def test_a_line_of_chords_is_a_chord_line(self):
        self.assertTrue(chordsheet.is_chord_line("A   E   B   C#m | B"))

    def test_lyric_words_that_start_with_a_note_are_not_chords(self):
        self.assertFalse(chordsheet.is_chord_line("Dej si klidně"))
        self.assertFalse(chordsheet.is_chord_line("Bez"))


class InlineChordsTest(unittest.TestCase):
    def test_chords_go_before_the_syllable_below_them(self):
        text = "     A              E\nChci tančit zimou i létem,\n"
        self.assertEqual(chordsheet.inline_chords(text), "Chci [A]tančit zimou i [E]létem,\n")

    def test_chord_past_the_end_of_the_lyric_is_appended(self):
        text = "B          B4     B\nProjít bez světem\n"
        self.assertEqual(chordsheet.inline_chords(text), "[B]Projít bez [Bsus4]světem [B]\n")

    def test_blank_lines_and_carriage_returns_between_chords_and_lyric_are_skipped(self):
        text = "E\r\n\r\nŽivot plyne dál\r\n"
        self.assertEqual(chordsheet.inline_chords(text), "[E]Život plyne dál\n")

    def test_chord_line_without_a_lyric_stays_a_chord_line(self):
        text = "[Interlude]\nA   E   H\n\n[Verse]\n"
        self.assertEqual(chordsheet.inline_chords(text), "[Interlude]\n[A] [E] [B]\n\n[Verse]\n")


class CzechNotationTest(unittest.TestCase):
    def test_a_sheet_with_h_uses_czech_notes(self):
        sheet = "G  H\nLa la\nC  B\nLa la\n"
        self.assertTrue(chordsheet.uses_czech_notes(sheet))
        self.assertEqual(chordsheet.inline_chords(sheet), "[G]La [B]la\n[C]La [Bb]la\n")

    def test_h_in_the_bass_counts(self):
        self.assertTrue(chordsheet.uses_czech_notes("D/H\nLa\n"))

    def test_a_sheet_without_h_keeps_b(self):
        sheet = "E  B\nLa la\n"
        self.assertFalse(chordsheet.uses_czech_notes(sheet))
        self.assertEqual(chordsheet.inline_chords(sheet), "[E]La [B]la\n")

    def test_b_that_fits_the_key_only_as_b_flat_is_doubtful(self):
        self.assertTrue(chordsheet.b_looks_like_czech("[F]la [Dm]la [Gm]la [B]la [C]la [F]"))
        self.assertFalse(chordsheet.b_looks_like_czech("[E]la [A]la [B]la [C#m]la [E]"))
        self.assertFalse(chordsheet.b_looks_like_czech("[F]la [Dm]la [Bb]la [C]la"))


class UltimateGuitarTest(unittest.TestCase):
    def test_sheet_text_comes_from_the_page_data(self):
        page = ug_page("[Chorus]\r\n[tab]     [ch]A[/ch]\r\nChci tančit[/tab]")
        sheet = chordsheet.ultimate_guitar_sheet(page)
        self.assertIn("key: F\ncapo: 1\n", sheet)
        self.assertTrue(sheet.endswith("[Chorus]\n     A\nChci tančit\n"))

    def test_page_without_data_is_an_error(self):
        with self.assertRaises(ValueError):
            chordsheet.ultimate_guitar_sheet("<html></html>")


class UnknownChordsTest(unittest.TestCase):
    def test_only_chords_without_a_diagram_are_listed(self):
        self.assertEqual(chordsheet.unknown_chords("[Am]la [Bsus4]la [Xyz]la [Am]"), [])
        self.assertEqual(chordsheet.unknown_chords("[Am]la [B4]la [C7b9#11]la [B4]"), ["B4", "C7b9#11"])


if __name__ == "__main__":
    unittest.main()
