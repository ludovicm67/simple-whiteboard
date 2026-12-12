/**
 * Whether a picture item may load `src`.
 *
 * Accepted: image data URLs (`data:image/…`, which is what the picture tool
 * itself stores), `blob:` URLs, and `http(s)` URLs, relative ones included.
 * Everything else (`javascript:`, `data:text/html`, `file:`, …) is refused, so
 * a picture item coming from an import or a remote peer can only ever point at
 * an image.
 *
 * @param src The picture source.
 * @param base The URL relative sources resolve against (the page by default).
 * @returns `true` when the source may be loaded.
 */
export const isAllowedPictureSrc = (src: string, base?: string): boolean => {
  let url: URL;
  try {
    url = new URL(src.trim(), base ?? globalThis.document?.baseURI);
  } catch {
    return false;
  }
  switch (url.protocol) {
    case "http:":
    case "https:":
    case "blob:":
      return true;
    case "data:":
      return /^image\/[a-z0-9.+-]+[;,]/i.test(url.pathname);
    default:
      return false;
  }
};
