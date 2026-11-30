# Context

<!--
Glossary for Claude: the terms and top-level concepts this project uses with a specific meaning.
- Define a term only if it means something particular here; skip ordinary words.
- One or two sentences each. Say what it is, not where it lives in the code.
- Keep the whole file short enough to read every session.
-->

## Language

**Songbook**: The whole published collection (website and PDF), titled "Krtkův Zpěvník".

**Source**: One origin of songs, configured in `songbook.toml` with an id, a label and a priority given by its position in the list.
_Avoid_: songbook (except in reader-facing UI text, where online sources are called songbooks)

**Own songs**: The source with id `own` and label *Krtek*: the maintainer's hand-written ChordPro files, which are the first source in priority.

**Scraped source**: A source whose songs a scraper downloads from an online songbook on every build, into the cache.

**Scraper**: A module that downloads one online songbook and converts its songs to ChordPro files.

**Label**: The name of a source shown to readers, as opposed to its id used in overrides and URLs.

**Song**: One piece of music as the reader sees it in the song list, which groups one or more versions of it.
_Avoid_: song group (the code name), entry

**Version**: One source's rendering of a song, parsed from one ChordPro file.
_Avoid_: variant

**Default version**: The version from the highest-priority source that has the song, which opens when the reader has no earlier pick.

**Matching**: Automatic grouping of versions into one song when their titles are equal after ignoring case, accents and punctuation.

**Override**: A manual correction to matching, either a merge or a separate.

**Merge**: An override that joins versions with different titles into one song.

**Separate**: An override that keeps a version out of automatic matching, so it never joins songs with the same title.

**Version key**: The reference `<source id>:<file name>` that names one version in overrides.

**Song id**: The slug of a song's title (with the artist added when titles clash), used in the URL hash and data file names.

**Version switcher**: The round top-bar button that shows the first letter of the current version's source label, with the other versions peeking out behind it.

**Songbook pills**: The index filter that limits the song list to songs with a version in the selected sources; an empty selection means no filter.
_Avoid_: source filter (code name), tags

**Letter section**: A run of songs with the same first letter in Czech alphabetical order, where Č, Ř, Š, Ž and Ch are letters of their own and "#" holds digits and symbols.

**Czech order**: The sort order of songs, in which č ř š ž and ch are separate letters after c r s z h and other accents only break ties.

**Chord library**: The chord shapes of each instrument (`chords/*.toml`) and the spellings that name the same chord (`chords/aliases.toml`), built into `web/chords.json`.

**Shape**: One way to finger a chord on an instrument: the fret and finger on each string. A chord in the chord library has up to four shapes, ordered from the one most players expect to less usual ones.
_Avoid_: variant, voicing, fingering (in code)

**Default shape**: The first shape of a chord, the one the PDF draws and the website shows first.

**Chord diagram**: A drawing of a shape of a chord used in a song.

**Czech notation**: Note names in which H is the English B and B is B flat. Own songs use English notes; scrapers and the chord sheet helper convert Czech notation to them.

**Transposition**: Moving every chord of a song by a number of semitones while keeping each chord's suffix verbatim and leaving non-chords (N.C., x, repeats) alone.

**Columns**: The reader's choice to flow a song into several columns on a wide screen, limited to as many as fit the window.

**Tuner**: The built-in instrument tuner that listens to the microphone and shows the distance to the nearest string or note.

**Pitch trace**: The tuner's graph of the last few seconds of readings around the target, so the reader sees the pitch drift as the string rings.

**Locked string**: A string the reader tapped in the tuner; it stays the target however far off the pitch is, until tapped again.

**Session**: Devices linked so that songs one of them sends open on the others; it lasts on each device until that device leaves it.

**Session code**: Four easy-to-say letters that name a session; people tell it aloud, type it, or scan it as a join link (a QR code of the page with `?session=<code>`).

**Leader**: A device in a session that sends the song it shows with the session button; a session can have several (co-Leaders), and each opens the songs the others send.
_Avoid_: master

**Follower**: A device in a session that opens each song a Leader sends, and can jump back to the last sent song after browsing away.
_Avoid_: listener, slave

**Reader preferences**: Settings and picks (such as the chosen version) remembered only in the reader's own browser.

## Relationships

- A **Song** has one or more **Versions**; each **Version** comes from exactly one **Source**.
- **Source** order decides the **Default version**; the reader's earlier pick wins over it while its **Source** passes the **Songbook pills**.
- **Matching** builds **Songs**; **Overrides** (**Merge**, **Separate**) correct it and name versions by **Version key**.
- The URL hash `#<song id>/<version id>` names a **Version**; the version id is the **Source** id (unconfirmed).
- The PDF holds the **Default version** of every **Song**.

## Ambiguities

- "Songbook" means the whole project, and in the UI and some code ("songbook pills", "online songbooks") also each **Source**. In code and conversation, say **Source** for the latter.
- "Key" means a **Version key** in matching and overrides, but the musical key of a song in version data (next to `capo`) (unconfirmed).
- "Version" is the domain term for a song; the different fingerings of a chord are **Shapes**, not versions or variants.
