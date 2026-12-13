/**
 * Options for exporting a canvas as a PNG image.
 */
export interface CanvasPngExportOptions {
  /** The file name of the downloaded image. */
  fileName?: string;
  /** The background color painted behind the canvas content. */
  backgroundColor?: string;
}

/**
 * Trigger the download of a canvas as a PNG image.
 *
 * The source canvas is composited on top of a solid background color (canvases
 * are transparent by default) using a temporary off-screen canvas, so the
 * original canvas is never mutated. The image is encoded off the main thread
 * (`toBlob`).
 *
 * @param canvas The canvas to export.
 * @param options Options for the export.
 * @returns A promise settled once the download has started (or failed).
 */
export const downloadCanvasAsPng = async (
  canvas: HTMLCanvasElement,
  options: CanvasPngExportOptions = {}
): Promise<void> => {
  // Create a temporary canvas so we can paint a background without altering the
  // original one.
  const tempCanvas = document.createElement("canvas");
  tempCanvas.width = canvas.width;
  tempCanvas.height = canvas.height;

  const tempContext = tempCanvas.getContext("2d");
  if (!tempContext) {
    return;
  }

  // Draw the background (white when the colour given cannot be read), then
  // the whiteboard content on top.
  tempContext.fillStyle = "#ffffff";
  tempContext.fillStyle = options.backgroundColor ?? "#ffffff";
  tempContext.fillRect(0, 0, tempCanvas.width, tempCanvas.height);
  tempContext.drawImage(canvas, 0, 0);

  let blob: Blob | null;
  try {
    blob = await new Promise<Blob | null>((resolve) =>
      tempCanvas.toBlob(resolve, "image/png")
    );
  } catch (error) {
    // A picture from another origin that sends no CORS headers "taints" the
    // canvas, and the browser then refuses to export it.
    console.error(
      "The whiteboard could not be exported: it shows a picture from another origin that does not allow it (no CORS headers).",
      error
    );
    return;
  }
  if (!blob) {
    return;
  }

  // Create a link and trigger the download. The URL is released once the
  // download has surely started.
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.download = options.fileName ?? "whiteboard.png";
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 40_000);
};
