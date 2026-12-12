import { test } from "node:test";
import assert from "node:assert/strict";
import { isAllowedPictureSrc } from "../src/lib/pictureSrc.ts";

test("image data URLs and blob: URLs are allowed", () => {
  for (const src of [
    "data:image/png;base64,iVBORw0KGgo=",
    "data:image/jpeg;base64,/9j/4AAQ",
    "data:image/svg+xml,%3Csvg%3E%3C/svg%3E",
    "DATA:IMAGE/WEBP;base64,UklGRg==",
    "  data:image/gif;base64,R0lGOD==",
    "blob:https://example.com/0b6c-4e2f",
  ]) {
    assert.equal(isAllowedPictureSrc(src), true, src);
  }
});

test("remote and relative URLs are refused", () => {
  for (const src of [
    "https://cdn.example.org/cat.png",
    "http://example.org/cat.png",
    "//example.org/cat.png",
    "/uploads/cat.png",
    "cat.png",
    "/api/items/42/delete",
  ]) {
    assert.equal(isAllowedPictureSrc(src), false, src);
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
    assert.equal(isAllowedPictureSrc(src), false, src);
  }
});
