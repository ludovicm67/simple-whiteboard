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
export const isAllowedPictureSrc = (src: string): boolean => {
  const trimmed = src.trim();
  return (
    /^data:image\/[a-z0-9.+-]+[;,]/i.test(trimmed) || /^blob:/i.test(trimmed)
  );
};
