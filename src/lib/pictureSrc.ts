/**
 * Whether a picture item may load `src`.
 *
 * Only image data URLs (`data:image/…`, which is what the picture tool itself
 * stores) and `blob:` URLs are accepted. Anything else is refused: remote
 * URLs, so that an item coming from an import, a paste or a remote peer
 * cannot make every viewer's browser send requests (leaking who views the
 * board, or reaching the host site with the viewer's cookies), and
 * `javascript:`, `data:text/html`, `file:`, … so it can only ever be an image.
 *
 * @param src The picture source.
 * @returns `true` when the source may be loaded.
 */
export const isAllowedPictureSrc = (src: string): boolean =>
  // Checked as it is, never trimmed: the browser would read a source behind
  // a space it does not strip (U+FEFF, U+3000, …) as a URL relative to the
  // page, such as " blob:/../api/delete" on the host site.
  /^data:image\/[a-z0-9.+-]+[;,]/i.test(src) || /^blob:/i.test(src);

/** The most pixels a picture may have (about 7,000 × 7,000). */
export const MAX_PICTURE_PIXELS = 50_000_000;

/** The longest side a picture may have. */
export const MAX_PICTURE_SIDE = 16_384;

/** How much of a data URL is decoded to find the picture's size. */
const HEADER_CHARS = 262_144;

/**
 * The size of a PNG, JPEG, GIF or WebP image, read from its first bytes, or
 * `null` when it cannot be read.
 *
 * @param bytes The start of the file.
 */
export const imageSize = (
  bytes: Uint8Array
): { width: number; height: number } | null => {
  const at = (i: number) => bytes[i] ?? 0;
  const be16 = (i: number) => (at(i) << 8) | at(i + 1);
  const be32 = (i: number) => be16(i) * 65536 + be16(i + 2);
  const le16 = (i: number) => at(i) | (at(i + 1) << 8);
  const le24 = (i: number) => le16(i) | (at(i + 2) << 16);
  const ascii = (i: number, length: number) =>
    String.fromCharCode(...bytes.subarray(i, i + length));

  // PNG: the IHDR chunk comes first.
  if (ascii(1, 3) === "PNG" && ascii(12, 4) === "IHDR") {
    return { width: be32(16), height: be32(20) };
  }
  // GIF: the logical screen size.
  if (ascii(0, 4) === "GIF8") {
    return { width: le16(6), height: le16(8) };
  }
  // WebP: lossy, lossless or extended.
  if (ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP") {
    const chunk = ascii(12, 4);
    if (chunk === "VP8 ") {
      return { width: le16(26) & 0x3fff, height: le16(28) & 0x3fff };
    }
    if (chunk === "VP8L") {
      return {
        width: 1 + (at(21) | ((at(22) & 0x3f) << 8)),
        height: 1 + ((at(22) >> 6) | (at(23) << 2) | ((at(24) & 0x0f) << 10)),
      };
    }
    if (chunk === "VP8X") {
      return { width: 1 + le24(24), height: 1 + le24(27) };
    }
    return null;
  }
  // JPEG: walk the segments up to the frame header.
  if (at(0) === 0xff && at(1) === 0xd8) {
    let i = 2;
    while (i + 9 < bytes.length) {
      if (at(i) !== 0xff) {
        return null;
      }
      const marker = at(i + 1);
      if (marker === 0xff) {
        // Fill byte.
        i++;
        continue;
      }
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) {
        // Markers without a length.
        i += 2;
        continue;
      }
      const isFrame =
        marker >= 0xc0 &&
        marker <= 0xcf &&
        marker !== 0xc4 &&
        marker !== 0xc8 &&
        marker !== 0xcc;
      if (isFrame) {
        return { width: be16(i + 7), height: be16(i + 5) };
      }
      i += 2 + be16(i + 2);
    }
  }
  return null;
};

/**
 * Why a picture item must not load `src`, or `null` when it may. Only checks
 * what can be told before loading it: for a data URL, that it is a PNG, JPEG,
 * GIF or WebP image (what the picture tool stores is PNG or JPEG) no larger
 * than `MAX_PICTURE_PIXELS`. A larger one could take the page down while
 * being decoded, and an SVG image can take very long to draw.
 *
 * @param src A source `isAllowedPictureSrc` accepts.
 */
export const pictureSrcProblem = (src: string): string | null => {
  // As loaded: see `isAllowedPictureSrc()`.
  if (!/^data:/i.test(src)) {
    // A `blob:` URL: its size is checked once loaded, before it is drawn.
    return null;
  }
  // Parameters (`;name=photo.png`) may come before `;base64`.
  const match =
    /^data:image\/(png|jpe?g|gif|webp)(;[^;,=]+=[^;,]*)*;base64,/i.exec(src);
  if (!match) {
    return "only PNG, JPEG, GIF and WebP base64 data URLs are loaded";
  }
  let bytes: Uint8Array;
  try {
    // Line breaks in the base64 (allowed, and skipped by the browser) would
    // throw off the length to decode.
    const head = src
      .slice(match[0].length, match[0].length + HEADER_CHARS)
      .replace(/[\t\n\f\r ]/g, "");
    const binary = atob(head.slice(0, head.length - (head.length % 4)));
    bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  } catch {
    return "the data URL is not valid base64";
  }
  const size = imageSize(bytes);
  if (!size) {
    return "its size cannot be read";
  }
  return pictureSizeProblem(size.width, size.height);
};

/**
 * Why a picture item must not load a `blob:` URL, or `null` when it may (or
 * when `src` is not one): as for a data URL (see `pictureSrcProblem`), it must
 * hold a PNG, JPEG, GIF or WebP image (never an SVG one) no larger than
 * `MAX_PICTURE_PIXELS`.
 *
 * @param src A source `isAllowedPictureSrc` accepts.
 */
export const blobPictureProblem = async (
  src: string
): Promise<string | null> => {
  if (!/^blob:/i.test(src)) {
    return null;
  }
  try {
    const blob = await (await fetch(src)).blob();
    const head = await blob.slice(0, HEADER_CHARS).arrayBuffer();
    const size = imageSize(new Uint8Array(head));
    return size
      ? pictureSizeProblem(size.width, size.height)
      : "only PNG, JPEG, GIF and WebP pictures are loaded";
  } catch {
    return "it cannot be read";
  }
};

/**
 * Why a picture of this size must not be drawn, or `null` when it may.
 *
 * @param width Its width, in pixels.
 * @param height Its height, in pixels.
 */
export const pictureSizeProblem = (
  width: number,
  height: number
): string | null =>
  width > MAX_PICTURE_SIDE ||
  height > MAX_PICTURE_SIDE ||
  width * height > MAX_PICTURE_PIXELS
    ? `it is too large (${width} × ${height} pixels)`
    : null;
