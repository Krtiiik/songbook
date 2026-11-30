// Chord diagram drawing --------------------------------------------------------
// One shape as SVG markup, in the same layout as the PDF (`diagram` in pdf/songbook.typ):
// strings upright from the lowest on the left, a thick nut at the first fret, × and ○ above
// muted and open strings, the fret number beside the first fret when the shape is higher up the neck.
// Colors come from CSS (.chord-diagram in base.css), so the drawing follows the theme.

const STRING_GAP = 16; // px between strings
const FRET_GAP = 22; // px between frets
const DOT = 13; // px, diameter of a fingered note
const TOP = 22; // px above the nut for × and ○
// px on each side of the grid; the right one holds the fret number. Equal sides keep the grid in the
// middle of the drawing, so the chord name centred below it sits under the grid.
const SIDE = 26;
const MIN_FRETS = 4; // frets a diagram shows at least

/** SVG markup of a shape (frets absolute, -1 muted, 0 open); finger numbers only when asked. */
export function diagramSvg(shape, { fingers = false } = {}) {
    const strings = shape.frets.length;
    const relative = (fret) => (fret <= 0 ? fret : fret - shape.position + 1);
    const rows = Math.max(MIN_FRETS, ...shape.frets.map(relative));
    const width = 2 * SIDE + (strings - 1) * STRING_GAP;
    const height = TOP + rows * FRET_GAP + 4;
    const x = (string) => SIDE + string * STRING_GAP;
    const y = (fret) => TOP + (fret - 0.5) * FRET_GAP; // middle of a fret
    const parts = [];

    for (let i = 0; i < strings; i++) {
        parts.push(`<line class="string" x1="${x(i)}" y1="${TOP}" x2="${x(i)}" y2="${TOP + rows * FRET_GAP}"/>`);
    }
    for (let j = 0; j <= rows; j++) {
        const nut = j === 0 && shape.position === 1 ? " nut" : "";
        parts.push(`<line class="fret${nut}" x1="${x(0)}" y1="${TOP + j * FRET_GAP}" x2="${x(strings - 1)}" y2="${TOP + j * FRET_GAP}"/>`);
    }
    if (shape.position > 1) {
        // Past the end of a barre on the first fret
        parts.push(`<text class="position" x="${x(strings - 1) + DOT / 2 + 4}" y="${y(1) + 4}">${shape.position}</text>`);
    }
    for (const [fret, from, to] of shape.barres ?? []) {
        parts.push(`<rect class="dot" x="${x(from) - DOT / 2}" y="${y(relative(fret)) - DOT / 2}" width="${x(to) - x(from) + DOT}" height="${DOT}" rx="${DOT / 2}"/>`);
    }
    shape.frets.forEach((fret, i) => {
        if (fret < 0) {
            parts.push(`<text class="mark" x="${x(i)}" y="${TOP - 7}">×</text>`);
        } else if (fret === 0) {
            parts.push(`<circle class="open" cx="${x(i)}" cy="${TOP - 11}" r="4"/>`);
        } else {
            parts.push(`<circle class="dot" cx="${x(i)}" cy="${y(relative(fret))}" r="${DOT / 2}"/>`);
            const finger = shape.fingers?.[i];
            // A barre shows its finger once, on its lowest string
            const underBarre = (shape.barres ?? []).some(([at, from, to]) => at === fret && i > from && i <= to);
            if (fingers && finger && !underBarre) parts.push(`<text class="finger" x="${x(i)}" y="${y(relative(fret)) + 4}">${finger}</text>`);
        }
    });

    return `<svg class="diagram" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" aria-hidden="true">${parts.join("")}</svg>`;
}
