"""Scrape Marian's songbook (Epický zpěvník, https://zpevnik.poljak.org) into ChordPro files.

The app is a fork of the JRadl songbook and keeps its songs in a public PocketBase collection.
Lyrics markup follows the app's renderer: [chord|scale], \\v1{voice part}, \\h{gap}, \\vspace{gap}.
"""

import argparse
import json
from pathlib import Path
import re
import shutil
import urllib.request


MARIAN_URL = "https://zpevnik.poljak.org"
API_URL = "https://pocket-zpevnik.poljak.org/api/collections/song/records"


parser = argparse.ArgumentParser(description="Scrape Marian's songbook")
parser.add_argument("--output", default=Path(".cache") / "sources" / "marian", type=Path, help="Output directory for scraped songs")


def sanitize_filename(value: str) -> str:
    value = re.sub(r'[<>:"/\\|?*]+', " ", value)
    value = re.sub(r"\s+", " ", value).strip()
    return value or "untitled"


def scrape_songs_data(url: str = API_URL) -> list[dict]:
    songs = []
    page = 1
    while True:
        # Cloudflare refuses urllib's default User-Agent
        request = urllib.request.Request(f"{url}?perPage=500&page={page}&sort=created", headers={"User-Agent": "songbook-scraper"})
        with urllib.request.urlopen(request, timeout=30) as response:
            data = json.loads(response.read().decode("utf-8"))
        songs += data["items"]
        if page >= data["totalPages"]:
            return songs
        page += 1


# Lyrics ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

CHORD_BRACKET = re.compile(r"\[([^\[\]\n]*?)(?:\|[^\[\]\n]*)?\]")


def split_chords(match: re.Match) -> str:
    """[G D] and [Am-G-F] hold several chords: give each its own bracket so they transpose. [X|0.9] drops the scale."""
    chords = [chord for chord in re.split(r"[\s,\-]+", match.group(1)) if chord]
    return "".join(f"[{chord}]" for chord in chords)


def clean_lyrics(lyrics: str) -> str:
    lyrics = lyrics.replace("\r", "")
    lyrics = re.sub(r"\\v(?:space|skip)\{.*?\}", "", lyrics)
    lyrics = re.sub(r"\\h(?:skip)?\{.*?\}", " ", lyrics)
    lyrics = re.sub(r"^\\v[1-6][ :]\s*", "", lyrics, flags=re.MULTILINE)  # a whole line sung by one voice
    lyrics = re.sub(r"\\v[1-6]\{(.*?)\}", r"\1", lyrics)  # a part sung by one voice
    lyrics = CHORD_BRACKET.sub(split_chords, lyrics)
    lines = [re.sub(r"[ \t]+", " ", line).strip() for line in lyrics.split("\n")]
    return "\n".join(lines).strip("\n")


# Sections ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

def section_kind(name: str) -> tuple[str, str]:
    """Map a section name ("1.", "R2:", "*.", "Rec:", "B:", ...) to a ChordPro section kind and its label."""
    label = name.strip()
    key = re.sub(r"\(.*\)|[\s.:,+]", "", label).lower()  # drop "(2x)" and punctuation

    if re.fullmatch(r"r\d*\*?", key):
        return "chorus", label
    if re.fullmatch(r"\**", key):
        return "interlude", ""
    if key.startswith("rec") or key == "rap":
        return "interlude", label
    if key in ("i", "intro"):
        return "intro", label
    if key in ("o", "outro"):
        return "outro", label
    if key in ("b", "bridge"):
        return "bridge", label
    if key.startswith("instr"):
        return "instrumental", label
    return "verse", label


def section_to_chordpro(name: str, lyrics: str) -> list[str]:
    kind, label = section_kind(name)
    lyrics = clean_lyrics(lyrics)
    if not lyrics.strip():
        if kind == "chorus":
            return [f"{{chorus: {label}}}"]  # repeat the chorus
        if label and not re.fullmatch(r"[\d.*:, ]*", label):
            return [f"{{comment: {label}}}"]  # repeat of another named section
        return []
    start = f"{{start_of_{kind}: {label}}}" if label else f"{{start_of_{kind}}}"
    return [start, lyrics, f"{{end_of_{kind}}}"]


# Songs ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

def song_title(song: dict) -> str:
    return re.sub(r"^\[WIP\]\s*", "", (song.get("title") or "").strip()) or "Untitled"


def marian_to_chordpro(song: dict, song_id: str) -> str:
    lines = [f"{{title: {song_title(song)}}}"]
    if song.get("author"):
        lines.append(f"{{artist: {song['author'].strip()}}}")
    if song.get("capo"):
        lines.append(f"{{capo: {song['capo']}}}")
    lines += [
        "{meta: source Marian}",
        f"{{meta: url {MARIAN_URL}/{song_id}}}",
        "",
    ]
    for verse in song.get("verses") or []:
        section = section_to_chordpro(verse.get("name") or "", verse.get("lyrics") or "")
        if section:
            lines += section + [""]
    return "\n".join(lines).strip() + "\n"


def song_versions(song: dict) -> list[dict]:
    """A song record, plus its alternative version (such as a Czech cover) if it has one."""
    versions = [song]
    if isinstance(song.get("alt_verses"), dict) and song["alt_verses"].get("verses"):
        versions.append(song["alt_verses"])
    return versions


def scrape(output: Path):
    songs = scrape_songs_data()

    if output.exists():
        shutil.rmtree(output)
    output.mkdir(parents=True, exist_ok=True)

    for song in songs:
        for version in song_versions(song):
            song_chordpro = marian_to_chordpro(version, song["id"])
            safe_title = sanitize_filename(song_title(version))
            safe_artist = sanitize_filename(version.get("author") or "")
            song_file = output / f"{safe_title} - {safe_artist}.cho"
            with open(song_file, "w", encoding="utf8") as f:
                f.write(song_chordpro)


if __name__ == "__main__":
    args = parser.parse_args([] if "__file__" not in globals() else None)
    scrape(args.output)
