import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_PICTURE_SIDE,
  imageSize,
  isAllowedPictureSrc,
  pictureSizeProblem,
  pictureSrcProblem,
} from "../src/lib/pictureSrc.ts";

test("image data URLs and blob: URLs are allowed", () => {
  for (const src of [
    "data:image/png;base64,iVBORw0KGgo=",
    "data:image/jpeg;base64,/9j/4AAQ",
    "data:image/svg+xml,%3Csvg%3E%3C/svg%3E",
    "DATA:IMAGE/WEBP;base64,UklGRg==",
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

test("a source behind a space is refused, as the browser reads it as relative", () => {
  for (const src of [
    "  data:image/gif;base64,R0lGOD==",
    " blob:/../../api/account/delete",
    "\uFEFFblob:/../../api/account/delete",
    "\u3000blob:/../api/x",
    "\u2028data:image/png;base64,iVBORw0KGgo=",
    "\ufeffdata:image/png;base64,iVBORw0KGgo=",
  ]) {
    assert.equal(isAllowedPictureSrc(src), false, JSON.stringify(src));
  }
  // As the browser reads it: a URL on the page's own site.
  assert.equal(
    new URL("\uFEFFblob:/../../api/x", "https://app.example/team/42/board")
      .origin,
    "https://app.example"
  );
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

// --- Size, read from the file's first bytes --------------------------------

const be32 = (n: number) => [
  n >>> 24,
  (n >>> 16) & 255,
  (n >>> 8) & 255,
  n & 255,
];
const le16 = (n: number) => [n & 255, n >> 8];
const le24 = (n: number) => [n & 255, (n >> 8) & 255, n >> 16];
const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0));

const png = (width: number, height: number) =>
  Uint8Array.from([
    0x89,
    ...ascii("PNG"),
    0x0d,
    0x0a,
    0x1a,
    0x0a,
    ...be32(13),
    ...ascii("IHDR"),
    ...be32(width),
    ...be32(height),
    8,
    6,
    0,
    0,
    0,
  ]);
const dataUrl = (type: string, bytes: Uint8Array, wrap = false) => {
  const base64 = Buffer.from(bytes).toString("base64");
  return `data:image/${type};base64,${
    wrap ? base64.replace(/(.{20})/g, "$1\r\n") : base64
  }`;
};

test("reads the size of PNG, GIF, WebP and JPEG images", () => {
  assert.deepEqual(imageSize(png(640, 480)), { width: 640, height: 480 });
  assert.deepEqual(
    imageSize(
      Uint8Array.from([...ascii("GIF89a"), ...le16(32), ...le16(16), 0, 0])
    ),
    { width: 32, height: 16 }
  );
  const riff = (chunk: string, body: number[]) =>
    Uint8Array.from([
      ...ascii("RIFF"),
      0,
      0,
      0,
      0,
      ...ascii("WEBP"),
      ...ascii(chunk),
      0,
      0,
      0,
      0,
      ...body,
    ]);
  // Lossy: a frame tag and start code, then 14-bit sizes.
  assert.deepEqual(
    imageSize(
      riff("VP8 ", [0, 0, 0, 0x9d, 0x01, 0x2a, ...le16(300), ...le16(200)])
    ),
    { width: 300, height: 200 }
  );
  // Lossless: a signature byte, then sizes minus one on 14 bits each.
  const w = 99,
    h = 49; // stored minus one: 100 × 50
  assert.deepEqual(
    imageSize(
      riff("VP8L", [
        0x2f,
        w & 255,
        ((w >> 8) & 0x3f) | ((h & 3) << 6),
        (h >> 2) & 255,
        (h >> 10) & 15,
      ])
    ),
    { width: 100, height: 50 }
  );
  // Extended: canvas size minus one, on 24 bits each.
  assert.deepEqual(
    imageSize(riff("VP8X", [0, 0, 0, 0, ...le24(1919), ...le24(1079)])),
    { width: 1920, height: 1080 }
  );
  // JPEG: an APP0 segment, then the frame header.
  const jpeg = Uint8Array.from([
    0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0x02, 0x58, 0x03,
    0x20, 3, 0, 0, 0,
  ]);
  assert.deepEqual(imageSize(jpeg), { width: 800, height: 600 });
  assert.equal(imageSize(Uint8Array.from(ascii("not an image"))), null);
});

test("only reasonable PNG, JPEG, GIF and WebP data URLs are loaded", () => {
  assert.equal(pictureSrcProblem(dataUrl("png", png(640, 480))), null);
  assert.equal(pictureSrcProblem("blob:https://example.com/0b6c"), null);
  // Large enough to take the page down while decoding.
  assert.match(
    pictureSrcProblem(dataUrl("png", png(30_000, 30_000)))!,
    /too large/
  );
  assert.match(
    pictureSrcProblem(dataUrl("png", png(20_000, 10)))!,
    /too large/
  );
  assert.match(
    pictureSrcProblem("data:image/svg+xml,%3Csvg%3E%3C/svg%3E")!,
    /only PNG/
  );
  assert.match(
    pictureSrcProblem("data:image/png;base64,iVBORw0KGgo=")!,
    /cannot be read/
  );
  assert.match(
    pictureSrcProblem("data:image/png;base64,****")!,
    /not valid base64/
  );
  // Line-wrapped base64, `image/jpg` and parameters, as other apps write them.
  const wrapped = dataUrl("png", png(640, 480), true);
  assert.equal(pictureSrcProblem(wrapped), null);
  const named = dataUrl("png", png(64, 48)).replace(
    "image/png",
    "image/png;name=a.png"
  );
  assert.equal(pictureSrcProblem(named), null);
  assert.equal(pictureSrcProblem(dataUrl("jpg", png(64, 48))), null);
  // Still refused when too large, wrapped or not.
  assert.match(
    pictureSrcProblem(dataUrl("png", png(30_000, 30_000), true))!,
    /too large/
  );
  assert.equal(pictureSizeProblem(7000, 7000), null);
  assert.notEqual(pictureSizeProblem(MAX_PICTURE_SIDE + 1, 1), null);
});
