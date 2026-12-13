import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CLIPBOARD_FORMAT,
  parseClipboard,
  serializeClipboard,
} from "../src/lib/clipboardData.ts";

const rect = { id: "a", type: "rect", data: { x1: 0, y1: 0, x2: 10, y2: 10 } };

test("copied items survive a trip through the clipboard", () => {
  const text = serializeClipboard({ id: "copy-1", items: [rect] });
  assert.ok(text.includes(CLIPBOARD_FORMAT));
  assert.deepEqual(parseClipboard(text), { id: "copy-1", items: [rect] });
  // Surrounding whitespace, as some apps add, does not matter.
  assert.deepEqual(parseClipboard(`\n  ${text}\n`), {
    id: "copy-1",
    items: [rect],
  });
});

test("cut items say so", () => {
  const text = serializeClipboard({ id: "cut-1", items: [rect], cut: true });
  assert.deepEqual(parseClipboard(text), {
    id: "cut-1",
    items: [rect],
    cut: true,
  });
  assert.ok(
    !serializeClipboard({ id: "c", items: [rect], cut: false }).includes("cut")
  );
});

test("any other text is not taken for copied items", () => {
  assert.equal(parseClipboard(""), null);
  assert.equal(parseClipboard("hello"), null);
  assert.equal(parseClipboard('{"items": []}'), null);
  assert.equal(parseClipboard(`{"type": "${CLIPBOARD_FORMAT}", oops`), null);
  assert.equal(
    parseClipboard(JSON.stringify({ type: "other", id: "x", items: [rect] })),
    null
  );
  // No id, or items that are not a list.
  assert.equal(
    parseClipboard(JSON.stringify({ type: CLIPBOARD_FORMAT, items: [rect] })),
    null
  );
  assert.equal(
    parseClipboard(
      JSON.stringify({ type: CLIPBOARD_FORMAT, id: "x", items: rect })
    ),
    null
  );
});

test("malformed items are left out, and nothing left means nothing", () => {
  const text = JSON.stringify({
    type: CLIPBOARD_FORMAT,
    id: "x",
    items: [
      rect,
      null,
      "rect",
      { id: "b" },
      { id: 1, type: "rect", data: {} },
      // Data that is not an object.
      { id: "c", type: "rect", data: null },
      { id: "d", type: "rect", data: "x" },
      { id: "e", type: "rect", data: [1, 2] },
    ],
  });
  assert.deepEqual(parseClipboard(text), { id: "x", items: [rect] });
  assert.equal(
    parseClipboard(
      JSON.stringify({ type: CLIPBOARD_FORMAT, id: "x", items: [null] })
    ),
    null
  );
});
