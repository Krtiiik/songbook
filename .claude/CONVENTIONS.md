# Conventions

<!--
Idioms and placement rules that a linter or formatter can't enforce.
Skip anything tooling already checks. Prefer a rule plus a one-line reason over a long explanation.
-->

## Code

General:

- Start every source file with a header that says what the file is for: a module docstring in Python, a `// Title ---` line plus a short explanation in JS, a `/* Title *** */` block in CSS.
- Split longer files into sections with a divider line: `# Name ~~~~` in Python, `// Name ----` in JS, `/* Name **** */` in CSS.
- Write code, comments and identifiers in English, but text that readers see in Czech (`"Zavřít"`, `"Píseň se nepodařilo načíst."`).
- Comments explain why or give the meaning of a value; put units and meanings next to constants (`// px per ms`).
- When a value or piece of logic exists in two places (Python and JS, JS and CSS), add a `keep in step with <file>` comment at each copy. Nothing checks that the copies agree.
- Indent with 4 spaces in Python and JS, 2 spaces in CSS. Use double quotes for strings in Python and JS.

Python (`bin/`):

- Use `pathlib.Path` for paths, built from `ROOT = Path(__file__).resolve().parent.parent`, and always pass an explicit UTF-8 encoding when you read or write files. Song text is Czech, and the default encoding on Windows is not UTF-8.
- Use `@dataclass` for data models and modern type hints (`str | None`, `list[str]`).
- Scripts define a module-level `argparse` `parser`, a `main(args)` (or `scrape(output)`) function, and an `if __name__ == "__main__":` guard.
- A song or source that the build cannot read is skipped with a `print()` that says why. The build continues. Stop the build only with `raise SystemExit("...")` when nothing useful can be built.
- A failed scrape must not stop the build: catch the error, print `::warning::...` and keep the previous songs. Use the `::warning::` / `::error::` prefixes because they become GitHub Actions annotations.
- A scraper module exposes `scrape(output: Path)`. It writes one `<title> - <artist>.cho` file per song (names go through `sanitize_filename`) and adds `{meta: source ...}` and `{meta: url ...}` to each song.
- Pin Python dependencies to exact versions (`==`) in `pyproject.toml` and manage them with `uv`.

JavaScript (`web/js/`):

- Use plain ES modules with named exports only. There is no bundler or build step. Import with relative paths that include `.js`.
- Put decision logic in DOM-free modules (`filter.js`, `swipe.js`, `theme.js`, `versions.js`) and keep the DOM and event code in the view or `setup...` modules that call them. Tests import only the DOM-free modules.
- A module that connects to the page exports a `setupX()` function that `main.js` calls. Look up elements with `document.getElementById` in module-level `const`s.
- Show and hide elements by toggling the `.hidden` class, not with `style.display`.
- Read and write `localStorage` only through `settings.js`. It adds the `songbook:` prefix and catches the errors that blocked storage causes.
- Give each exported function a one-line `/** ... */` doc comment that says what it returns or does.

CSS (`web/css/`):

- Define all colors, fonts and sizes as custom properties in `theme.css` (light theme on `:root`, dark theme overrides). In `base.css` and `song.css`, use only `var(--...)` and no literal colors.

## Where things go

- A new online songbook: a scraper module in `bin/scraping/<id>.py` and a `[[sources]]` entry with `scraper = "<id>"` in `songbook.toml`. Scraped output goes to `.cache/sources/<id>`, which is not committed.
- Manual song matching fixes go in `songs/.overrides.toml`, not in code.
- Website files go in `web/`, which is copied to `dist/` as it is. Generated data (`index.json`, `songs/<id>.json`) is written only by `bin/build.py`.
- Third-party browser libraries go in `web/vendor/` as committed files, not through npm.
- New icons go in the SVG sprite in `web/index.html` and are used with `<svg class="icon"><use href="#i-name"/></svg>`.
- PDF layout decisions (columns, page breaks) go in `pdf/songbook.typ`; `bin/pdf.py` only prepares the data. Fonts for the PDF go in `pdf/fonts/`.

## Testing

- Python tests start with a docstring `"""Tests for <thing>. Run with: ..."""`, add `bin/` to `sys.path`, and import the module under test by name (`import library`, `from scraping import marian`).
- Group Python tests in `<Thing>Test(unittest.TestCase)` classes. Name methods as a sentence that states the behaviour (`test_same_title_from_different_sources_is_one_song`). End the file with `if __name__ == "__main__": unittest.main()`.
- JS tests use top-level `test("<behaviour as a sentence>", ...)` calls with `assert` from `node:assert/strict`, without `describe` blocks. They import from `../web/js/<module>.js`.
- Build test data inline with small helpers (for example a `version(source, title, artist)` function) instead of fixture files.
