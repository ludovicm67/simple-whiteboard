import {
  ExportedWhiteboardItem,
  WhiteboardItem,
  RotatableItemType,
} from "../../lib/item";
import { BoundingRect, DrawingContext, ResizeHandle } from "../../lib/types";
import { fitPointsToBox } from "../../lib/selectionBox";
import {
  isAllowedPictureSrc,
  isLoadablePicture,
  pictureSizeProblem,
  pictureSrcProblem,
} from "../../lib/pictureSrc";
import {
  optional,
  angle,
  coordinate,
  nullable,
  object,
  string,
  type Validator,
} from "../../lib/validate";

export const PICTURE_ITEM_TYPE = "picture";

/** Longest picture source accepted: about 20 MB, for `data:` URLs. */
export const MAX_PICTURE_SRC_LENGTH = 20_000_000;

/** Longest description (`alt`) accepted. */
export const MAX_PICTURE_ALT_LENGTH = 1000;

/**
 * The shape of a picture item's data, checked when an item comes from outside the
 * board (an import, a peer's change) before it is built.
 */
export const PICTURE_DATA: Validator = object({
  rotation: optional(angle),
  x1: coordinate,
  y1: coordinate,
  x2: coordinate,
  y2: coordinate,
  // A picture may be a large `data:` URL.
  src: nullable(string(MAX_PICTURE_SRC_LENGTH)),
  alt: optional(string(MAX_PICTURE_ALT_LENGTH)),
});

export const itemBuilder = (item: PictureItemType, id?: string) =>
  new PictureItem(item, id);

/**
 * Type for a picture item.
 */
export interface PictureItemType extends RotatableItemType {
  x1: number;
  x2: number;
  y1: number;
  y2: number;
  src: string | null;
  /** What the picture shows, for assistive technology (optional). */
  alt?: string;
}

/** Where the picture's image is at. */
type PictureStatus = "empty" | "loading" | "loaded" | "error";

/**
 * Class for a picture item.
 *
 * The image starts loading as soon as the item gets a source (not when it is
 * first drawn), so pictures outside the viewport are ready too, and exports can
 * wait for them through `whenReady()`.
 */
export class PictureItem extends WhiteboardItem<PictureItemType> {
  private image: HTMLImageElement | null = null;
  private status: PictureStatus = "empty";
  private ready: Promise<void> = Promise.resolve();
  /** Whether a redraw is already queued for when the current load ends. */
  private redrawQueued = false;

  private x1: number;
  private x2: number;
  private y1: number;
  private y2: number;
  private src: string | null;
  private alt: string;

  constructor(item: PictureItemType, id?: string) {
    super(item, id);

    this.x1 = item.x1;
    this.x2 = item.x2;
    this.y1 = item.y1;
    this.y2 = item.y2;
    this.src = item.src;
    this.alt = item.alt ?? "";
    this.load();
  }

  /**
   * Start loading the current source. A load that ends after the source has
   * changed again is ignored.
   */
  private load(): void {
    const src = this.src;
    this.image = null;
    this.redrawQueued = false;

    if (!src) {
      this.status = "empty";
      this.ready = Promise.resolve();
      return;
    }
    if (!isAllowedPictureSrc(src)) {
      console.warn(
        `Picture ${this.getId()}: refusing to load a source that is not an image data or blob: URL.`
      );
      this.status = "error";
      this.ready = Promise.resolve();
      return;
    }
    const problem = pictureSrcProblem(src);
    if (problem) {
      console.warn(`Picture ${this.getId()}: not loaded, as ${problem}.`);
      this.status = "error";
      this.ready = Promise.resolve();
      return;
    }

    this.status = "loading";
    const image = new Image();
    image.decoding = "async";
    this.ready = new Promise<void>((resolve) => {
      image.onload = () => {
        if (this.src === src) {
          // Known once loaded, but not drawn (so not fully decoded) yet.
          const tooLarge = pictureSizeProblem(
            image.naturalWidth,
            image.naturalHeight
          );
          if (tooLarge) {
            console.warn(`Picture ${this.getId()}: not drawn, as ${tooLarge}.`);
            this.status = "error";
          } else {
            this.image = image;
            this.status = "loaded";
          }
        }
        resolve();
      };
      image.onerror = () => {
        if (this.src === src) {
          console.warn(`Picture ${this.getId()}: the image could not be loaded.`);
          this.status = "error";
        }
        resolve();
      };
    });
    // What a `blob:` URL holds is only known once read: an SVG image there
    // would be drawn too, however long it takes. Refused, it fails to load.
    void isLoadablePicture(src).then((loadable) =>
      loadable ? (image.src = src) : image.onerror?.("")
    );
  }

  public override whenReady(): Promise<void> {
    return this.ready;
  }

  /**
   * Get the type of the item.
   *
   * @returns The type of the item.
   */
  public override getType(): string {
    return PICTURE_ITEM_TYPE;
  }

  public override canRotate(): boolean {
    return true;
  }

  /**
   * Export the picture item to a JSON object.
   *
   * @returns The exported picture item.
   */
  public override export(): ExportedWhiteboardItem<PictureItemType> {
    return {
      id: this.getId(),
      type: this.getType(),
      data: {
        ...this.rotationData(),
        x1: this.x1,
        x2: this.x2,
        y1: this.y1,
        y2: this.y2,
        src: this.src,
        // Left out (of JSON) when empty.
        alt: this.alt || undefined,
      },
    };
  }

  /**
   * Updates all properties of the item with the ones that are passed in.
   * This doesn't override other properties that are not passed in.
   *
   * @param item item with the properties to update.
   */
  public override partialUpdate(item: Partial<PictureItemType>): void {
    this.applyRotation(item, false);
    const previousSrc = this.src;

    this.x1 = item.x1 ?? this.x1;
    this.x2 = item.x2 ?? this.x2;
    this.y1 = item.y1 ?? this.y1;
    this.y2 = item.y2 ?? this.y2;
    // `null` takes the picture away; only a missing source keeps it.
    this.src = item.src === undefined ? this.src : item.src;
    this.alt = item.alt ?? this.alt;

    if (this.src !== previousSrc) {
      this.load();
    }
  }

  /**
   * Updates all properties of the item with the ones that are passed in.
   * This overrides all properties with the ones that are passed in.
   *
   * @param item item with all the properties.
   */
  public override update(item: PictureItemType): void {
    this.applyRotation(item, true);
    const previousSrc = this.src;

    this.x1 = item.x1;
    this.x2 = item.x2;
    this.y1 = item.y1;
    this.y2 = item.y2;
    this.src = item.src;
    this.alt = item.alt ?? "";

    if (this.src !== previousSrc) {
      this.load();
    }
  }

  /**
   * Draw the picture item.
   *
   * @param context The context to draw on.
   */
  public override draw(context: DrawingContext): void {
    if (this.status === "empty") {
      return;
    }

    const { x1, y1, x2, y2 } = this;
    const minX = Math.min(x1, x2);
    const minY = Math.min(y1, y2);
    const width = Math.abs(x2 - x1);
    const height = Math.abs(y2 - y1);

    // Convert the coordinates to canvas coordinates
    const { x, y } = context.coords.convertToCanvas(minX, minY);
    const zoom = context.coords.getZoom();

    if (this.status === "loaded" && this.image) {
      context.canvas.drawImage(this.image, x, y, width * zoom, height * zoom);
      return;
    }

    // Loading, or broken: a placeholder keeps the picture visible, selectable
    // and deletable.
    this.drawPlaceholder(context.canvas, x, y, width * zoom, height * zoom);
    if (this.status === "loading" && !this.redrawQueued && context.requestRedraw) {
      this.redrawQueued = true;
      const requestRedraw = context.requestRedraw;
      this.ready.then(() => requestRedraw());
    }
  }

  /**
   * Draw the stand-in shown while the picture loads, or when it cannot be.
   */
  private drawPlaceholder(
    canvas: CanvasRenderingContext2D,
    x: number,
    y: number,
    width: number,
    height: number
  ): void {
    canvas.fillStyle = "rgba(148, 163, 184, 0.18)";
    canvas.fillRect(x, y, width, height);
    if (this.status === "error") {
      canvas.strokeStyle = "#94a3b8";
      canvas.lineWidth = 1;
      canvas.setLineDash([6, 4]);
      canvas.strokeRect(x + 0.5, y + 0.5, width - 1, height - 1);
      canvas.beginPath();
      canvas.moveTo(x, y);
      canvas.lineTo(x + width, y + height);
      canvas.moveTo(x + width, y);
      canvas.lineTo(x, y + height);
      canvas.stroke();
    }
  }

  /**
   * Get the bounding box of the item.
   */
  public override getBoundingBox(): {
    x: number;
    y: number;
    width: number;
    height: number;
  } | null {
    const { x1, y1, x2, y2 } = this;
    const minX = Math.min(x1, x2);
    const minY = Math.min(y1, y2);
    const width = Math.abs(x2 - x1);
    const height = Math.abs(y2 - y1);

    return {
      x: minX,
      y: minY,
      width,
      height,
    };
  }

  /**
   * Return the relative move operation of the item.
   * The operation is the partial update that needs to be done to move the item.
   *
   * @param dx The amount to move in the x dipictureion.
   * @param dy The amount to move in the y dipictureion.
   *
   * @returns the partial update to perform if the item can be moved, `null` otherwise.
   */
  public override relativeMoveOperation(
    dx: number,
    dy: number
  ): Partial<PictureItemType> | null {
    return {
      x1: this.x1 + dx,
      x2: this.x2 + dx,
      y1: this.y1 + dy,
      y2: this.y2 + dy,
    };
  }

  /**
   * Could the item be resized?
   * This is used to determine if the item should be resizable.
   */
  public isResizable(): boolean {
    return true;
  }

  public override resizesAsBox(): boolean {
    return true;
  }

  public override keepsAspectRatioUnlessShift(): boolean {
    return true;
  }

  public override resizeToBox(box: BoundingRect): Partial<PictureItemType> {
    return fitPointsToBox(
      { x1: this.x1, y1: this.y1, x2: this.x2, y2: this.y2 },
      box
    );
  }

  public override getResizeHandles(): ResizeHandle[] {
    return [
      { x: this.x1, y: this.y1, name: "point-1" },
      { x: this.x2, y: this.y2, name: "point-2" },
    ];
  }
}
