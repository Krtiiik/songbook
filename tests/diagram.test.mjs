// Run with: node --test "tests/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";

import { diagramSvg } from "../web/js/diagram.js";

const count = (svg, text) => svg.split(text).length - 1;
const am = { frets: [-1, 0, 2, 2, 1, 0], fingers: [0, 0, 2, 3, 1, 0], position: 1 };
const cBarre = { frets: [-1, 3, 5, 5, 5, 3], fingers: [0, 1, 3, 3, 3, 1], barres: [[5, 2, 4], [3, 1, 5]], position: 3 };

test("a shape at the nut draws the nut and marks muted and open strings", () => {
    const svg = diagramSvg(am);
    assert.equal(count(svg, 'class="fret nut"'), 1);
    assert.equal(count(svg, "×"), 1);
    assert.equal(count(svg, 'class="open"'), 2);
    assert.equal(count(svg, 'class="position"'), 0);
});

test("a shape higher on the neck names its first fret instead of a nut", () => {
    const svg = diagramSvg(cBarre);
    assert.equal(count(svg, "nut"), 0);
    assert.match(svg, /class="position"[^>]*>3</);
});

test("a ukulele shape has four strings", () => {
    assert.equal(count(diagramSvg({ frets: [0, 0, 0, 3], position: 1 }), 'class="string"'), 4);
});

test("finger numbers show only when asked, and once per barre", () => {
    assert.equal(count(diagramSvg(am), 'class="finger"'), 0);
    assert.equal(count(diagramSvg(am, { fingers: true }), 'class="finger"'), 3);
    assert.equal(count(diagramSvg(cBarre, { fingers: true }), 'class="finger"'), 2);
});
