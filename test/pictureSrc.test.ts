import { test } from "node:test";
import assert from "node:assert/strict";
import { isAllowedPictureSrc } from "../src/lib/pictureSrc.ts";

const base = "https://example.com/board/";

test("image data URLs, blob: and http(s) URLs are allowed", () => {
  for (const src of [
    "data:image/png;base64,iVBORw0KGgo=",
    "data:image/jpeg;base64,/9j/4AAQ",
    "data:image/svg+xml,%3Csvg%3E%3C/svg%3E",
    "DATA:IMAGE/WEBP;base64,UklGRg==",
    "blob:https://example.com/0b6c-4e2f",
    "https://cdn.example.org/cat.png",
    "http://example.org/cat.png",
    "/uploads/cat.png",
    "cat.png",
  ]) {
    assert.equal(isAllowedPictureSrc(src, base), true, src);
  }
});

test("anything that is not an image URL is refused", () => {
  for (const src of [
    "javascript:alert(1)",
    " javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "data:,hello",
    "data:image,nope",
    "file:///etc/passwd",
    "ftp://example.org/cat.png",
    "vbscript:msgbox",
  ]) {
    assert.equal(isAllowedPictureSrc(src, base), false, src);
  }
});

test("a relative URL with nothing to resolve against is refused", () => {
  // Node has no `document`, so there is no base URL here.
  assert.equal(isAllowedPictureSrc("cat.png"), false);
  assert.equal(isAllowedPictureSrc("https://example.org/cat.png"), true);
});
