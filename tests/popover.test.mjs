// Run with: node --test "tests/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";

// popover.js listens on the document when it loads; a stand-in records the listeners
const listeners = {};
globalThis.document = { addEventListener: (type, listener) => { listeners[type] = listener; } };
const { popover } = await import("../web/js/popover.js");

function element(children = []) {
    const classes = new Set();
    return {
        children,
        classList: {
            contains: (name) => classes.has(name),
            add: (...names) => names.forEach((name) => classes.add(name)),
            remove: (...names) => names.forEach((name) => classes.delete(name)),
        },
        setAttribute() {},
        addEventListener() {},
        contains(node) {
            return node === this || this.children.some((child) => child === node || child.contains?.(node));
        },
    };
}

const click = (target, path) => listeners.click({ target, composedPath: () => path });

test("a click inside the box keeps it open, even when the clicked element is redrawn", () => {
    const drawing = element();
    const box = element([drawing]);
    const instance = popover(element(), box);
    instance.open();

    box.children = []; // the click handler of the drawing replaced it
    click(drawing, [drawing, box]);
    assert.equal(instance.isOpen(), true);
});

test("a click outside the box closes it", () => {
    const box = element();
    const instance = popover(element(), box);
    instance.open();

    const elsewhere = element();
    click(elsewhere, [elsewhere]);
    assert.equal(instance.isOpen(), false);
});
