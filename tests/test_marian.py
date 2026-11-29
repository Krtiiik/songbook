"""Tests for the Marian songbook scraper. Run with: uv run python -m unittest discover tests"""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "bin"))

from scraping import marian


class CleanLyricsTest(unittest.TestCase):
    def test_chord_scale_is_dropped(self):
        self.assertEqual(marian.clean_lyrics("se [Bbmaj7|0.9]dneška"), "se [Bbmaj7]dneška")

    def test_several_chords_in_one_bracket_are_split(self):
        self.assertEqual(marian.clean_lyrics("in[Asus4 Am]side"), "in[Asus4][Am]side")
        self.assertEqual(marian.clean_lyrics("[Am-G-F, C|0.7]"), "[Am][G][F][C]")

    def test_voice_and_spacing_markup(self):
        self.assertEqual(marian.clean_lyrics("impossible} \\v1{([C]I"), "impossible} \\v1{([C]I")  # unclosed: left alone
        self.assertEqual(marian.clean_lyrics("\\v1{svítím} \\v3{ti [A]já}"), "svítím ti [A]já")
        self.assertEqual(marian.clean_lyrics("\\v2: whole line\r\n[G]a\\h{2}b"), "whole line\n[G]a b")


class SectionTest(unittest.TestCase):
    def test_kinds(self):
        self.assertEqual(marian.section_kind("1."), ("verse", "1."))
        self.assertEqual(marian.section_kind("R2:"), ("chorus", "R2:"))
        self.assertEqual(marian.section_kind("R: (2x)"), ("chorus", "R: (2x)"))
        self.assertEqual(marian.section_kind("R:+"), ("chorus", "R:+"))
        self.assertEqual(marian.section_kind("*."), ("interlude", ""))
        self.assertEqual(marian.section_kind("Rec:"), ("interlude", "Rec:"))
        self.assertEqual(marian.section_kind("O:"), ("outro", "O:"))
        self.assertEqual(marian.section_kind("B:"), ("bridge", "B:"))

    def test_empty_sections(self):
        self.assertEqual(marian.section_to_chordpro("R:", ""), ["{chorus: R:}"])
        self.assertEqual(marian.section_to_chordpro("PC1:", ""), ["{comment: PC1:}"])
        self.assertEqual(marian.section_to_chordpro("*.", ""), [])


class SongTest(unittest.TestCase):
    def test_song_with_alternative_version(self):
        song = {
            "id": "abc", "title": "[WIP] Biene Maja", "author": "Karel Gott", "capo": 2,
            "verses": [{"name": "1.", "lyrics": "[E]La"}],
            "alt_verses": {"title": "Včelka Mája", "author": "Karel Gott", "capo": 0, "verses": [{"name": "R:", "lyrics": "[A]Lo"}]},
        }
        versions = marian.song_versions(song)
        self.assertEqual([marian.song_title(v) for v in versions], ["Biene Maja", "Včelka Mája"])
        self.assertEqual(
            marian.marian_to_chordpro(versions[0], "abc"),
            "{title: Biene Maja}\n{artist: Karel Gott}\n{capo: 2}\n{meta: source Marian}\n"
            "{meta: url https://zpevnik.poljak.org/abc}\n\n{start_of_verse: 1.}\n[E]La\n{end_of_verse}\n",
        )

    def test_h_is_written_as_b(self):
        song = {"title": "Burlaci", "verses": [{"name": "1.", "lyrics": "[E]La [H]la"}]}
        self.assertIn("[E]La [B]la", marian.marian_to_chordpro(song, "abc"))


if __name__ == "__main__":
    unittest.main()
