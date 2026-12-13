import { test } from "node:test";
import assert from "node:assert/strict";
import { wrapText } from "../src/lib/wrapText.ts";

/** Every character is one unit wide. */
const measure = (text: string) => text.length;

test("wraps words to the width, keeping line breaks", () => {
  assert.deepEqual(wrapText(measure, "aa bb cc\n\ndd", 5, 10), [
    "aa bb",
    "cc",
    "",
    "dd",
  ]);
});

test("breaks a word wider than a line, on a line of its own", () => {
  assert.deepEqual(wrapText(measure, "a abcdefgh b", 5, 10), [
    "a",
    "abcde",
    "fgh b",
  ]);
});

test("breaks CJK text between its characters", () => {
  assert.deepEqual(wrapText(measure, "日本語のテキスト", 3, 10), [
    "日本語",
    "のテキ",
    "スト",
  ]);
  assert.deepEqual(wrapText(measure, "ab 中文字", 4, 10), ["ab 中", "文字"]);
});

test("keeps the spaces a paragraph starts with, not those it wraps at", () => {
  assert.deepEqual(wrapText(measure, "  indented\n    more", 20, 10), [
    "  indented",
    "    more",
  ]);
  assert.deepEqual(wrapText(measure, "aa   bb", 3, 10), ["aa", "bb"]);
});

test("stops after the lines that can show", () => {
  assert.deepEqual(wrapText(measure, "a b c d e f", 1, 3), ["a", "b", "c"]);
  assert.deepEqual(wrapText(measure, "a\nb\nc\nd", 100, 2), ["a", "b"]);
});

test("measures each distinct word once, however long the paragraph", () => {
  let measured = 0;
  const counting = (text: string) => {
    measured += text.length;
    return text.length;
  };
  const words = 50_000;
  const lines = wrapText(counting, "a ".repeat(words), 1e9, 100);
  assert.equal(lines.length, 1);
  // Measuring the growing line instead would add up to about words² / 2.
  assert.ok(measured < 10, `measured ${measured} characters`);
});
