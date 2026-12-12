import { v4 as uuidv4 } from "uuid";
import { BoundingRect, DrawingContext, Point, ResizeHandle } from "./types";
import { circleIntersectsRect, rectsIntersect, type Rect } from "./geometry";

/**
 * Interface for the type of a whiteboard item.
 */
export interface WhiteboardItemType {}

/**
 * Interface for the exported whiteboard item.
 * This is used to export the whiteboard item to a JSON object.
 */
export interface ExportedWhiteboardItem<T extends WhiteboardItemType> {
  id: string;
  type: string;
  data: T;
}

/**
 * Interface for a whiteboard item.
 */
export interface WhiteboardItemInterface<T extends WhiteboardItemType> {
  getId(): string;
  setId(id: string): void;
  getType(): string;
  export(): ExportedWhiteboardItem<T>;
  partialUpdate(item: T): void;
  update(item: T): void;
  draw(context: DrawingContext): void;
  getBoundingBox(): {
    x: number;
    y: number;
    width: number;
    height: number;
  } | null;
  relativeMoveOperation(_dx: number, _dy: number): Partial<T> | null;
  isHitByEraser(_x: number, _y: number, _radius: number): boolean;
  isHitAt(_x: number, _y: number, _tolerance: number): boolean;
  isRemovableWithBackspace(): boolean;
  isResizable(): boolean;
  relativeResizeOperation(
    _dx: number,
    _dy: number,
    _name: string
  ): Partial<T> | null;
  getResizeHandles(): ResizeHandle[];
  onRemove(): void;
}

/**
 * Class for a whiteboard item.
 */
export abstract class WhiteboardItem<T extends WhiteboardItemType>
  implements WhiteboardItemInterface<T>
{
  private id: string;

  constructor(_item: WhiteboardItemType, id?: string) {
    this.id = id ?? uuidv4();
  }

  /**
   * Get the id of the item.
   *
   * @returns The id of the item.
   */
  public getId(): string {
    return this.id;
  }

  /**
   * Set the id of the item.
   *
   * @param id The id of the item.
   */
  public setId(id: string): void {
    this.id = id;
  }

  /**
   * Get the type of the item.
   *
   * @returns The type of the item.
   */
  public getType(): string {
    return this.constructor.name;
  }

  /**
   * Export the item to a JSON object.
   *
   * @returns The exported item.
   */
  public export(): ExportedWhiteboardItem<T> {
    return {
      id: this.id,
      type: this.getType(),
      data: {} as T,
    };
  }

  /**
   * Updates all properties of the item with the ones that are passed in.
   * This doesn't override other properties that are not passed in.
   *
   * @param _item item with the properties to update.
   */
  public partialUpdate(_item: Partial<T>): void {
    // To be implemented by the subclass
  }

  /**
   * Updates all properties of the item with the ones that are passed in.
   * This overrides all properties with the ones that are passed in.
   *
   * @param _item item with all the properties.
   */
  public update(_item: T): void {
    // To be implemented by the subclass
  }

  /**
   * Draw the item on the canvas.
   *
   * @param _context The drawing context.
   */
  public draw(_context: DrawingContext): void {
    // To be implemented by the subclass
  }

  /**
   * Get the bounding box of the item.
   */
  public getBoundingBox(): {
    x: number;
    y: number;
    width: number;
    height: number;
  } | null {
    // To be implemented by the subclass
    return null;
  }

  /**
   * Return the relative move operation of the item.
   * The operation is the partial update that needs to be done to move the item.
   *
   * @param _dx The amount to move in the x direction.
   * @param _dy The amount to move in the y direction.
   *
   * @returns the partial update to perform if the item can be moved, `null` otherwise.
   */
  public relativeMoveOperation(_dx: number, _dy: number): Partial<T> | null {
    // To be implemented by the subclass
    return null;
  }

  /**
   * Whether the item is touched by an eraser stroke centered at (`x`, `y`) in
   * world coordinates, with the given world-space `radius`.
   *
   * The default implementation tests the eraser circle against the item's
   * bounding box, which is what users expect for area-like shapes (rectangles,
   * text, pictures, …). Thin shapes (lines, arrows, freehand strokes) override
   * this to test their actual geometry, so you only erase what you touch.
   *
   * @param x The x-coordinate of the eraser center, in world coordinates.
   * @param y The y-coordinate of the eraser center, in world coordinates.
   * @param radius The eraser radius, in world coordinates.
   * @returns `true` if the eraser touches the item, `false` otherwise.
   */
  public isHitByEraser(x: number, y: number, radius: number): boolean {
    const box = this.getBoundingBox();
    if (!box) {
      return false;
    }
    return circleIntersectsRect(x, y, radius, box);
  }

  /**
   * Whether the pointer at (`x`, `y`), in world coordinates, is on the item:
   * what decides which item is hovered and which one a click picks.
   *
   * \`tolerance\` (in world units) widens the item a little, so a thin stroke
   * can be picked without pixel-perfect aim. By default the item is hit where
   * an eraser of that radius would touch it: anywhere in its box for area-like
   * items, only near the stroke itself for lines, arrows and freehand strokes.
   *
   * @param x The x-coordinate of the pointer, in world coordinates.
   * @param y The y-coordinate of the pointer, in world coordinates.
   * @param tolerance How far from the item still counts, in world units.
   * @returns \`true\` if the pointer is on the item, \`false\` otherwise.
   */
  public isHitAt(x: number, y: number, tolerance: number): boolean {
    return this.isHitByEraser(x, y, tolerance);
  }

  /**
   * Could the item be removed using the backspace key?
   * This is used to determine if the item should be removed when the backspace key is pressed.
   * If it is not safe to remove the item with the backspace key, the item should return false.
   */
  public isRemovableWithBackspace(): boolean {
    return true;
  }

  /**
   * Could the item be resized?
   * This is used to determine if the item should be resizable.
   */
  public isResizable(): boolean {
    return false;
  }

  /**
   * Return the relative resize operation of the item.
   * The operation is the partial update that needs to be done to resize the item.
   *
   * @param _dx The amount to move in the x direction.
   * @param _dy The amount to move in the y direction.
   * @param _name The resize handle name.
   *
   * @returns the partial update to perform if the item can be moved, `null` otherwise.
   */
  public relativeResizeOperation(
    _dx: number,
    _dy: number,
    _name: string
  ): Partial<T> | null {
    return null;
  }

  public getResizeHandles(): ResizeHandle[] {
    return [];
  }

  /**
   * Whether the item is resized with the eight handles of its selection box
   * (corners and edges), through `resizeToBox()`, rather than with its own
   * `getResizeHandles()` and `relativeResizeOperation()`.
   */
  public resizesAsBox(): boolean {
    return false;
  }

  /**
   * The update that makes the item fill a new bounding box, when it is
   * resized with the handles of its selection box. See `resizesAsBox()`.
   *
   * @param _box The new bounding box, in world coordinates.
   * @returns the partial update to perform, or `null` if the item cannot fit it.
   */
  public resizeToBox(_box: BoundingRect): Partial<T> | null {
    return null;
  }

  /**
   * Whether `resizeToBox()` can make the item fill any box. True for items
   * resized with their box, and for those that only use it when resized as
   * part of a group of selected items (a line, an arrow).
   */
  public canResizeToBox(): boolean {
    return this.resizesAsBox();
  }

  /**
   * Whether resizing the item with its selection box always keeps its
   * proportions (a circle stays round, text keeps its shape). Any item keeps
   * them while Shift is held.
   */
  public keepsAspectRatio(): boolean {
    return false;
  }

  /**
   * The points the selection is drawn along, for items better outlined by
   * their own shape than by a box (a line, an arrow). `null`, the default,
   * draws the usual box.
   */
  public getSelectionPath(): Point[] | null {
    return null;
  }

  /**
   * Resolves once the item can be drawn completely, e.g. when its picture has
   * loaded (or failed to). Exports wait for it so nothing is missing from the
   * image. Items without asynchronous resources are always ready.
   */
  public whenReady(): Promise<void> {
    return Promise.resolve();
  }

  /**
   * This is called when the item is removed from the whiteboard.
   * It can be used to perform any cleanup that is needed.
   */
  public onRemove(): void {
    // To be implemented by the subclass
  }
}

/** Items whose drawing already failed once, so the error is logged only once. */
const failedItems = new WeakSet<object>();

/**
 * Draw one item, unless it lies entirely outside `visibleRect`.
 *
 * A single broken item (malformed data from an import or a remote peer, for
 * instance) must not stop the rest of the frame from drawing: its error is
 * logged once and the item is skipped. The canvas state is saved and restored
 * around the item, so a draw that throws half-way leaves no transform, clip or
 * style behind for the items after it.
 *
 * @param item The item to draw.
 * @param context The drawing context.
 * @param visibleRect Region to cull against, in world coordinates; `null`
 * draws the item regardless of where it is.
 */
export function drawItemSafely(
  item: WhiteboardItem<WhiteboardItemType>,
  context: DrawingContext,
  visibleRect: Rect | null
): void {
  let saved = false;
  try {
    if (visibleRect) {
      const box = item.getBoundingBox();
      if (box && !rectsIntersect(box, visibleRect)) {
        return;
      }
    }
    context.canvas.save();
    saved = true;
    item.draw(context);
  } catch (error) {
    if (!failedItems.has(item)) {
      failedItems.add(item);
      console.error(
        `Could not draw item ${item.getId()} (${item.getType()}); skipping it.`,
        error
      );
    }
  } finally {
    if (saved) {
      context.canvas.restore();
    }
  }
}
