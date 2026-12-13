import { html, TemplateResult } from "lit";
import { unsafeHTML } from "lit/directives/unsafe-html.js";
import { WhiteboardTool } from "../../lib/tool";
import { getIconSvg } from "../../lib/icons";
import { PointerItem } from "./item";
import { WhiteboardItem, WhiteboardItemType } from "../../lib/item";
import { ResizeHandle } from "../../lib/types";
import {
  BOX_PADDING,
  EDGE_HIT_TOLERANCE,
  MIN_RESIZE_SIZE,
  RESIZE_HANDLE_HIT_SIZE,
  ROTATE_HANDLE,
  ROTATE_HANDLE_HIT_RADIUS,
  ROTATE_HANDLE_OFFSET,
  ROTATION_SNAP,
} from "../../lib/canvas";
import {
  BOX_HANDLE_PREFIX,
  boxFromPoints,
  boxHandleAt,
  boxHandleCursor,
  containsBox,
  isCorner,
  mapBox,
  padBox,
  resizeBox,
  type Box,
  type BoxHandle,
} from "../../lib/selectionBox";
import {
  groupBox,
  groupKeepsAspectRatio,
  isGroupResizable,
  scaleTurnedBox,
  showsRotateHandle,
  turnItemsWithinWorld,
} from "../../lib/group";
import { drawAngleLabel, drawMarquee } from "../../render/selection";
import {
  angleFrom,
  normalizeDegrees,
  resizeRotatedBox,
  rotatePoint,
  snapDegrees,
} from "../../lib/rotation";
import { distance } from "../../lib/geometry";
import { boxContains } from "../../lib/hitTest";
import type { DrawingContext, Point } from "../../lib/types";

export const POINTER_TOOL_NAME = "pointer";

enum PointerAction {
  SELECT = "select",
  DRAG = "drag",
  RESIZE = "resize",
  MARQUEE = "marquee",
  ROTATE = "rotate",
}

/** The outline of a turning arrow, drawn white under black to show on anything. */
const ROTATE_ICON_PATHS = "<path d='M20 12a8 8 0 1 1-2.34-5.66'/><path d='M20 4v5h-5'/>";

/** The cursor over the handle that turns the selection. */
const ROTATE_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(
  "<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none' stroke-linecap='round' stroke-linejoin='round'>" +
    `<g stroke='white' stroke-width='4'>${ROTATE_ICON_PATHS}</g>` +
    `<g stroke='black' stroke-width='2'>${ROTATE_ICON_PATHS}</g></svg>`
)}") 12 12, grab`;

/** The accent colour, when the whiteboard's token cannot be read. */
const DEFAULT_ACCENT = "#135aa0";

/**
 * The cursor to show over a resize handle, derived from where the handle sits
 * relative to the center of the item. This works for any item without having
 * to know what its handles are called.
 *
 * @param handle The hovered resize handle.
 * @param box The bounding box of the item the handle belongs to.
 * @returns The name of the CSS cursor to use.
 */
const resizeCursor = (
  handle: ResizeHandle,
  box: { x: number; y: number; width: number; height: number } | null
): string => {
  if (!box) {
    return "pointer";
  }

  const dx = handle.x - (box.x + box.width / 2);
  const dy = handle.y - (box.y + box.height / 2);

  // A handle roughly on an axis only resizes along that axis.
  if (Math.abs(dy) < Math.abs(dx) / 4) {
    return "ew-resize";
  }
  if (Math.abs(dx) < Math.abs(dy) / 4) {
    return "ns-resize";
  }
  return dx * dy > 0 ? "nwse-resize" : "nesw-resize";
};

export class PointerTool extends WhiteboardTool<PointerItem> {
  private clickedItemId: string | null = null;
  private action: PointerAction = PointerAction.SELECT;
  private coords: { x: number; y: number } | null = null;
  private resizeHandleName: string | null = null;

  // The latest pointer move not handled yet: hover is updated once per frame.
  private pendingMove: MouseEvent | null = null;

  // A resize with the selection box: the handle being dragged, and the box
  // and pointer position the drag started from.
  private boxHandle: BoxHandle | null = null;
  private resizeStart: {
    box: Box;
    x: number;
    y: number;
    rotation: number;
  } | null = null;

  // A turn of the selection with its handle: the point it turns around, the
  // direction of the pointer from it when the drag started, how much has
  // been turned so far, and (for a single item) its rotation at the start.
  private turn: {
    pivot: Point;
    startAngle: number;
    applied: number;
    ids: string[];
    startRotation: number | null;
  } | null = null;

  // Whether Shift is held: it keeps the proportions while resizing, and adds
  // to (or takes from) the selection when clicking or drawing a marquee.
  private shiftKey = false;

  // The items moved by a drag: the pressed item, or every selected item.
  private dragIds: string[] = [];

  // A resize of several selected items with the box around them: the box of
  // each item when the drag started, mapped along with the group's box.
  private groupStart: { id: string; box: Box; rotation: number }[] | null =
    null;

  // The selection rectangle being drawn: where it started and where the
  // pointer is, and what was selected before (kept when Shift is held).
  private marquee: { start: Point; end: Point; base: string[] } | null = null;

  /**
   * Get the icon of the tool.
   * Return `null` if the tool does not have an icon.
   *
   * @returns The icon of the tool.
   */
  public override getIcon(): TemplateResult | null {
    return html`${unsafeHTML(getIconSvg("MousePointer"))}`;
  }

  /**
   * Get the name of the tool.
   * It's the name that will be used to identify the tool internally.
   * It should be unique.
   * It is also the type of the items the tool draws.
   *
   * @returns The name of the tool.
   */
  public override getName(): string {
    return POINTER_TOOL_NAME;
  }

  /** The tool draws no items: one claiming to be of its type is refused. */
  public override validateData(_data: unknown): string | null {
    return "the pointer tool draws no items";
  }

  /**
   * The item under the pointer, at world coordinates (`x`, `y`).
   *
   * The topmost item whose own shape is under the pointer wins: a diagonal
   * line or a freehand stroke is only picked near the stroke, not anywhere in
   * its (mostly empty) box. Failing that, the selected item is picked anywhere
   * inside its selection box, as that box is drawn and invites grabbing it
   * (lines and arrows are outlined along their path instead: no box there).
   */
  private findItemUnderPointer(
    x: number,
    y: number
  ): WhiteboardItem<WhiteboardItemType> | null {
    const whiteboard = this.getSimpleWhiteboardInstance();
    const zoom = whiteboard.getCoordsContext().getZoom();
    const item = whiteboard.getItemAt(x, y);
    if (item) {
      return item;
    }

    const selected = whiteboard.getSelectedItem();
    if (selected && !selected.getSelectionPath()) {
      const local = selected.toLocal(x, y);
      if (
        boxContains(selected.getBoundingBox(), local.x, local.y, BOX_PADDING / zoom)
      ) {
        return selected;
      }
    }
    return null;
  }

  /**
   * The handle of the item's selection box under the pointer, if the item is
   * resized with its box. The box is drawn a little away from the item, and
   * the handles are sized in canvas pixels, so both are converted to world
   * units.
   */
  private boxHandleUnder(
    item: WhiteboardItem<WhiteboardItemType> | null,
    x: number,
    y: number
  ): BoxHandle | null {
    if (!item || !item.isResizable() || !item.resizesAsBox()) {
      return null;
    }
    const box = item.getBoundingBox();
    if (!box) {
      return null;
    }
    const zoom = this.getSimpleWhiteboardInstance().getCoordsContext().getZoom();
    // In the item's own frame: its handles turn with it.
    const local = item.toLocal(x, y);
    return boxHandleAt(
      padBox(box, BOX_PADDING / zoom),
      local.x,
      local.y,
      RESIZE_HANDLE_HIT_SIZE / zoom,
      EDGE_HIT_TOLERANCE / zoom
    );
  }

  /**
   * The point the selection turns around, when the pointer is on the handle
   * that turns it: above the middle of the selection box (of the item, in
   * its own frame, or of the group).
   */
  private rotateHandleUnder(
    items: WhiteboardItem<WhiteboardItemType>[],
    x: number,
    y: number
  ): Point | null {
    if (!showsRotateHandle(items)) {
      return null;
    }
    const single = items.length === 1 ? items[0] : null;
    const box = single ? single.getBoundingBox() : groupBox(items);
    if (!box) {
      return null;
    }
    const zoom = this.getSimpleWhiteboardInstance().getCoordsContext().getZoom();
    const local = single ? single.toLocal(x, y) : { x, y };
    const handle = {
      x: box.x + box.width / 2,
      y: box.y - (BOX_PADDING + ROTATE_HANDLE_OFFSET) / zoom,
    };
    if (distance(local, handle) > ROTATE_HANDLE_HIT_RADIUS / zoom) {
      return null;
    }
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }

  /**
   * The handle of the box around the selected items under the pointer, when
   * several items are selected and can be resized together.
   */
  private groupHandleUnder(
    items: WhiteboardItem<WhiteboardItemType>[],
    x: number,
    y: number
  ): BoxHandle | null {
    if (items.length < 2 || !isGroupResizable(items)) {
      return null;
    }
    const box = groupBox(items);
    if (!box) {
      return null;
    }
    const zoom = this.getSimpleWhiteboardInstance().getCoordsContext().getZoom();
    return boxHandleAt(
      padBox(box, BOX_PADDING / zoom),
      x,
      y,
      RESIZE_HANDLE_HIT_SIZE / zoom,
      EDGE_HIT_TOLERANCE / zoom
    );
  }

  /**
   * Whether the point is inside the box drawn around several selected items,
   * which can be grabbed anywhere to move them all.
   */
  private isInGroupBox(
    items: WhiteboardItem<WhiteboardItemType>[],
    x: number,
    y: number
  ): boolean {
    if (items.length < 2) {
      return false;
    }
    const zoom = this.getSimpleWhiteboardInstance().getCoordsContext().getZoom();
    return boxContains(groupBox(items), x, y, BOX_PADDING / zoom);
  }

  /**
   * Set the whiteboard cursor, but only when it actually changes: every change
   * triggers a re-render of the component.
   */
  private setCursor(cursor: string): void {
    const whiteboard = this.getSimpleWhiteboardInstance();
    if (whiteboard.getCursor() !== cursor) {
      whiteboard.setCursor(cursor);
    }
  }

  private updateHover(e: MouseEvent): void {
    const whiteboard = this.getSimpleWhiteboardInstance();
    const coordsContext = whiteboard.getCoordsContext();
    const { x: whiteboardX, y: whiteboardY } = coordsContext.convertFromCanvas(
      e.offsetX,
      e.offsetY
    );

    // Cancel the hover effect if the user is not selecting an item
    if (this.action !== PointerAction.SELECT) {
      const hoveredItemId = whiteboard.getHoveredItemId();
      if (hoveredItemId) {
        whiteboard.setHoveredItemId(null);
      }
      whiteboard.setHoveredResizeHandle(null);
      return;
    }

    // A resize handle of the selection wins over whatever is underneath: it
    // is what a click would grab. Highlight it and show which way it resizes,
    // so the handles feel grabbable before being pressed.
    const selectedItems = whiteboard.getSelectedItems();
    if (this.rotateHandleUnder(selectedItems, whiteboardX, whiteboardY)) {
      whiteboard.setHoveredResizeHandle(ROTATE_HANDLE);
      whiteboard.setHoveredItemId(null);
      this.setCursor(ROTATE_CURSOR);
      return;
    }

    const groupHandle = this.groupHandleUnder(
      selectedItems,
      whiteboardX,
      whiteboardY
    );
    if (groupHandle) {
      whiteboard.setHoveredResizeHandle(BOX_HANDLE_PREFIX + groupHandle);
      whiteboard.setHoveredItemId(null);
      this.setCursor(boxHandleCursor(groupHandle));
      return;
    }

    const selectedItem = whiteboard.getSelectedItem();
    const boxHandle = this.boxHandleUnder(selectedItem, whiteboardX, whiteboardY);
    if (boxHandle) {
      whiteboard.setHoveredResizeHandle(BOX_HANDLE_PREFIX + boxHandle);
      whiteboard.setHoveredItemId(null);
      this.setCursor(boxHandleCursor(boxHandle, selectedItem!.getRotation()));
      return;
    }

    const handle =
      selectedItem &&
      selectedItem.isResizable() &&
      !selectedItem.resizesAsBox()
        ? this.resizeHandleMatch(
            selectedItem.getResizeHandles(),
            selectedItem.toLocal(whiteboardX, whiteboardY)
          )
        : null;
    whiteboard.setHoveredResizeHandle(handle ? handle.name : null);

    if (handle && selectedItem) {
      whiteboard.setHoveredItemId(null);
      this.setCursor(resizeCursor(handle, selectedItem.getBoundingBox()));
      return;
    }

    const hoveredItem = this.findItemUnderPointer(whiteboardX, whiteboardY);
    const hoveredItemId = hoveredItem?.getId() || null;
    whiteboard.setHoveredItemId(hoveredItemId);
    const grabbable =
      hoveredItem !== null ||
      this.isInGroupBox(selectedItems, whiteboardX, whiteboardY);
    this.setCursor(grabbable ? "move" : "default");
  }

  public override handleMouseDown(e: MouseEvent): void {
    this.shiftKey = e.shiftKey;
  }

  public override handleMouseMove(e: MouseEvent): void {
    this.shiftKey = e.shiftKey;
    const scheduled = this.pendingMove !== null;
    this.pendingMove = e;
    if (scheduled) {
      return;
    }
    requestAnimationFrame(() => {
      const move = this.pendingMove;
      this.pendingMove = null;
      if (move) {
        this.updateHover(move);
      }
    });
  }

  public override handleDrawingMove(x: number, y: number): void {
    const whiteboard = this.getSimpleWhiteboardInstance();
    const coordsContext = whiteboard.getCoordsContext();
    const { x: whiteboardX, y: whiteboardY } = coordsContext.convertFromCanvas(
      x,
      y
    );

    if (this.action === PointerAction.ROTATE && this.turn) {
      this.coords = { x: whiteboardX, y: whiteboardY };
      this.turnTo(this.coords);
      return;
    }

    if (this.action === PointerAction.MARQUEE && this.marquee) {
      this.marquee.end = { x: whiteboardX, y: whiteboardY };
      this.selectInMarquee();
      return;
    }

    if (this.action === PointerAction.DRAG && this.coords) {
      const deltaX = whiteboardX - this.coords.x;
      const deltaY = whiteboardY - this.coords.y;
      this.coords = { x: whiteboardX, y: whiteboardY };

      // In one pass, however many items move.
      whiteboard.moveItems(
        this.dragIds.flatMap((itemId) => {
          const updates = whiteboard
            .getItemById(itemId)
            ?.relativeMoveOperation(deltaX, deltaY);
          return updates ? [{ itemId, updates }] : [];
        })
      );
      return;
    }

    if (
      this.action === PointerAction.RESIZE &&
      this.groupStart &&
      this.boxHandle &&
      this.resizeStart
    ) {
      // Every item fills its own share of the group's new box, computed from
      // where the drag started so nothing drifts.
      const { box, x: startX, y: startY } = this.resizeStart;
      const items = this.groupStart
        .map(({ id, box: itemBox, rotation }) => ({
          item: whiteboard.getItemById(id),
          itemBox,
          rotation,
        }))
        .filter(({ item }) => item !== null);
      const newBox = resizeBox(
        box,
        this.boxHandle,
        whiteboardX - startX,
        whiteboardY - startY,
        {
          keepAspect:
            groupKeepsAspectRatio(items.map(({ item }) => item!)) ||
            this.shiftKey,
          minSize: MIN_RESIZE_SIZE / coordsContext.getZoom(),
        }
      );
      items.forEach(({ item, itemBox, rotation }) => {
        const partialUpdate = item!.resizeToBox(
          rotation === 0
            ? mapBox(itemBox, box, newBox)
            : scaleTurnedBox(itemBox, box, newBox)
        );
        if (partialUpdate !== null) {
          whiteboard.partialItemUpdateById(item!.getId(), partialUpdate);
        }
      });
      return;
    }

    if (
      this.action === PointerAction.RESIZE &&
      this.clickedItemId &&
      this.boxHandle &&
      this.resizeStart
    ) {
      const item = whiteboard.getItemById(this.clickedItemId);
      if (!item) {
        return;
      }
      // From where the drag started, so the box never drifts from the pointer.
      // A turned item is resized in its own frame, so the pointer's move is
      // turned back into it, and the resized box is put back in place.
      const { box, x: startX, y: startY, rotation } = this.resizeStart;
      const delta = rotatePoint(
        { x: whiteboardX - startX, y: whiteboardY - startY },
        { x: 0, y: 0 },
        -rotation
      );
      const newBox = resizeBox(box, this.boxHandle, delta.x, delta.y, {
        keepAspect:
          item.keepsAspectRatio() ||
          this.shiftKey !==
            (item.keepsAspectRatioUnlessShift() && isCorner(this.boxHandle)),
        minSize: MIN_RESIZE_SIZE / coordsContext.getZoom(),
      });
      const partialUpdate = item.resizeToBox(
        rotation === 0 ? newBox : resizeRotatedBox(box, newBox, rotation)
      );
      if (partialUpdate !== null) {
        whiteboard.partialItemUpdateById(this.clickedItemId, partialUpdate);
      }
      return;
    }

    if (
      this.action === PointerAction.RESIZE &&
      this.coords &&
      this.clickedItemId &&
      this.resizeHandleName
    ) {
      const item = whiteboard.getItemById(this.clickedItemId);
      if (!item) {
        return;
      }
      // The handles of a turned item are in its own frame: so is the move.
      const delta = rotatePoint(
        { x: whiteboardX - this.coords.x, y: whiteboardY - this.coords.y },
        { x: 0, y: 0 },
        -item.getRotation()
      );
      this.coords = { x: whiteboardX, y: whiteboardY };
      const partialUpdate = item.relativeResizeOperation(
        delta.x,
        delta.y,
        this.resizeHandleName
      );
      if (partialUpdate === null) {
        return;
      }
      whiteboard.partialItemUpdateById(this.clickedItemId, partialUpdate);
    }
  }

  /**
   * The resize handle at the given world coordinates, if any.
   *
   * Handles are drawn at a fixed on-screen size, so their grab area is sized in
   * canvas pixels too and converted back to world units: otherwise it would
   * shrink to nothing when zoomed out and cover half the item when zoomed in.
   */
  private resizeHandleMatch(
    resizeHandles: ResizeHandle[],
    { x, y }: Point
  ): ResizeHandle | null {
    const whiteboard = this.getSimpleWhiteboardInstance();
    const zoom = whiteboard.getCoordsContext().getZoom();
    // Handles close together (a short line) leave room between them to move
    // the item by.
    let closest = Infinity;
    resizeHandles.forEach((a, i) =>
      resizeHandles
        .slice(i + 1)
        .forEach((b) => (closest = Math.min(closest, distance(a, b))))
    );
    const halfHandleSize = Math.min(
      RESIZE_HANDLE_HIT_SIZE / 2 / zoom,
      closest / 3
    );

    for (const handle of resizeHandles) {
      const { x: handleX, y: handleY } = handle;
      if (
        x >= handleX - halfHandleSize &&
        x <= handleX + halfHandleSize &&
        y >= handleY - halfHandleSize &&
        y <= handleY + halfHandleSize
      ) {
        return handle;
      }
    }
    return null;
  }

  public override handleDrawingStart(x: number, y: number): void {
    const whiteboard = this.getSimpleWhiteboardInstance();
    const coordsContext = whiteboard.getCoordsContext();
    const { x: whiteboardX, y: whiteboardY } = coordsContext.convertFromCanvas(
      x,
      y
    );
    const point = { x: whiteboardX, y: whiteboardY };

    this.action = PointerAction.SELECT;

    // The handle above the selection turns it.
    const selectedItems = whiteboard.getSelectedItems();
    const pivot = this.rotateHandleUnder(selectedItems, whiteboardX, whiteboardY);
    if (pivot) {
      this.action = PointerAction.ROTATE;
      this.coords = point;
      this.turn = {
        pivot,
        startAngle: angleFrom(pivot, point),
        applied: 0,
        ids: selectedItems.map((item) => item.getId()),
        startRotation:
          selectedItems.length === 1 ? selectedItems[0].getRotation() : null,
      };
      return;
    }

    // A handle of the box around several selected items resizes them all.
    const groupHandle = this.groupHandleUnder(
      selectedItems,
      whiteboardX,
      whiteboardY
    );
    const startGroupBox = groupBox(selectedItems);
    if (groupHandle && startGroupBox) {
      this.action = PointerAction.RESIZE;
      this.boxHandle = groupHandle;
      this.resizeStart = { box: startGroupBox, ...point, rotation: 0 };
      this.groupStart = selectedItems.flatMap((item) => {
        const box = item.getBoundingBox();
        return box
          ? [{ id: item.getId(), box, rotation: item.getRotation() }]
          : [];
      });
      return;
    }

    const currentSelectedItem = whiteboard.getSelectedItem();

    const boxHandle = this.boxHandleUnder(
      currentSelectedItem,
      whiteboardX,
      whiteboardY
    );
    const startBox = currentSelectedItem?.getBoundingBox();
    if (currentSelectedItem && boxHandle && startBox) {
      this.action = PointerAction.RESIZE;
      this.clickedItemId = currentSelectedItem.getId();
      this.boxHandle = boxHandle;
      this.resizeStart = {
        box: startBox,
        ...point,
        rotation: currentSelectedItem.getRotation(),
      };
      return;
    }

    if (
      currentSelectedItem &&
      currentSelectedItem.isResizable() &&
      !currentSelectedItem.resizesAsBox()
    ) {
      const resizeHandles = currentSelectedItem.getResizeHandles();
      const resizeHandle = this.resizeHandleMatch(
        resizeHandles,
        currentSelectedItem.toLocal(whiteboardX, whiteboardY)
      );
      if (resizeHandle) {
        this.action = PointerAction.RESIZE;
        this.clickedItemId = currentSelectedItem.getId();
        this.coords = point;
        this.resizeHandleName = resizeHandle.name;
        return;
      }
    }

    const selectedIds = whiteboard.getSelectedItemIds();
    const potentialItem = this.findItemUnderPointer(whiteboardX, whiteboardY);
    const itemId = potentialItem ? potentialItem.getId() : null;

    // Shift adds the item to the selection, or takes it out again. Pressing
    // the empty canvas draws a marquee that adds to the selection.
    if (this.shiftKey) {
      if (itemId === null) {
        this.startMarquee(point, selectedIds);
      } else if (selectedIds.includes(itemId)) {
        whiteboard.setSelectedItemIds(selectedIds.filter((id) => id !== itemId));
      } else {
        whiteboard.setSelectedItemIds([...selectedIds, itemId]);
        this.startDrag(whiteboard.getSelectedItemIds(), point);
      }
      return;
    }

    // Pressing one of several selected items, or the box around them, moves
    // them all.
    if (
      selectedIds.length > 1 &&
      ((itemId !== null && selectedIds.includes(itemId)) ||
        (itemId === null &&
          this.isInGroupBox(selectedItems, whiteboardX, whiteboardY)))
    ) {
      this.startDrag(selectedIds, point);
      return;
    }

    if (itemId === null) {
      whiteboard.setSelectedItemId(null);
      this.startMarquee(point, []);
      return;
    }

    const currentSelectedItemId = currentSelectedItem?.getId() || null;
    const hoveredItemId = whiteboard.getHoveredItemId();
    whiteboard.setSelectedItemId(itemId);
    if (currentSelectedItemId === itemId || hoveredItemId === itemId) {
      this.clickedItemId = itemId;
      this.startDrag([itemId], point);
    }
  }

  /**
   * Turn the selection so that the pointer keeps the direction it had from
   * the pivot when the drag started. With Shift, a single item snaps to round
   * angles, and a group turns by round angles.
   */
  private turnTo(point: Point): void {
    const turn = this.turn;
    if (!turn) {
      return;
    }
    const whiteboard = this.getSimpleWhiteboardInstance();
    let total = angleFrom(turn.pivot, point) - turn.startAngle;
    if (this.shiftKey) {
      total =
        turn.startRotation === null
          ? snapDegrees(total, ROTATION_SNAP)
          : snapDegrees(turn.startRotation + total, ROTATION_SNAP) -
            turn.startRotation;
    }
    const delta = total - turn.applied;
    const items = turn.ids
      .map((id) => whiteboard.getItemById(id))
      .filter((item) => item !== null);
    // Peers refuse an item past the world's limits: never make one.
    if (delta === 0 || !turnItemsWithinWorld(items, turn.pivot)) {
      return;
    }
    turn.applied = total;
    items.forEach((item) => {
      const update = item.rotateOperation(delta, turn.pivot);
      if (update) {
        whiteboard.partialItemUpdateById(item.getId(), update);
      }
    });
  }

  /** The angle shown next to the pointer while turning, e.g. "45°". */
  private turnLabel(): string | null {
    const turn = this.turn;
    if (!turn) {
      return null;
    }
    const degrees =
      turn.startRotation === null
        ? turn.applied
        : normalizeDegrees(turn.startRotation + turn.applied);
    // Show a turn of a group the short way round, e.g. -30° rather than 330°.
    const shown =
      turn.startRotation === null
        ? ((((degrees + 180) % 360) + 360) % 360) - 180
        : degrees;
    // `|| 0` turns a rounded -0 into 0.
    return `${Math.round(shown) || 0}°`;
  }

  private startDrag(ids: string[], point: Point): void {
    this.action = PointerAction.DRAG;
    this.dragIds = ids;
    this.coords = point;
  }

  private startMarquee(start: Point, base: string[]): void {
    this.action = PointerAction.MARQUEE;
    this.marquee = { start, end: start, base };
  }

  /**
   * Select the items lying entirely inside the marquee, on top of what was
   * selected before when Shift was held.
   */
  private selectInMarquee(): void {
    if (!this.marquee) {
      return;
    }
    const whiteboard = this.getSimpleWhiteboardInstance();
    const area = boxFromPoints(this.marquee.start, this.marquee.end);
    const inside = whiteboard
      .getItems()
      .filter((item) => {
        // As drawn: a turned item by its turned shape.
        const box = item.getBounds();
        return box !== null && containsBox(area, box);
      })
      .map((item) => item.getId());
    whiteboard.setSelectedItemIds([...this.marquee.base, ...inside]);
  }

  public override handleDrawingEnd(): void {
    const hadMarquee = this.marquee !== null;
    this.clickedItemId = null;
    this.dragIds = [];
    this.groupStart = null;
    this.turn = null;
    this.marquee = null;
    this.boxHandle = null;
    this.resizeStart = null;
    this.action = PointerAction.SELECT;
    this.coords = null;
    this.resizeHandleName = null;
    if (hadMarquee) {
      this.getSimpleWhiteboardInstance().draw();
    }
  }

  public override drawOverlay(context: DrawingContext): void {
    const label = this.turnLabel();
    if (label && this.coords) {
      const style = getComputedStyle(context.canvas.canvas);
      const at = context.coords.convertToCanvas(this.coords.x, this.coords.y);
      drawAngleLabel(context.canvas, label, at, {
        background: style.getPropertyValue("--sw-tooltip").trim() || "#1f2937",
        text: style.getPropertyValue("--sw-tooltip-text").trim() || "#ffffff",
      });
      return;
    }
    if (!this.marquee) {
      return;
    }
    const { coords } = context;
    const start = coords.convertToCanvas(
      this.marquee.start.x,
      this.marquee.start.y
    );
    const end = coords.convertToCanvas(this.marquee.end.x, this.marquee.end.y);
    const accent =
      getComputedStyle(context.canvas.canvas)
        .getPropertyValue("--sw-accent")
        .trim() || DEFAULT_ACCENT;
    drawMarquee(context.canvas, boxFromPoints(start, end), accent);
  }

  public override renderToolOptions(
    _item: PointerItem | null
  ): TemplateResult | null {
    const whiteboard = this.getSimpleWhiteboardInstance();
    const i18n = whiteboard.getI18nContext();

    if (!this.clickedItemId) {
      return html` <p>${i18n.t("tool-pointer-no-item-selected")}</p> `;
    }

    return null;
  }

  public override onToolUnselected(): void {
    super.onToolUnselected();
    // Leave no hover state behind for the next tool.
    this.pendingMove = null;
    this.marquee = null;
    const whiteboard = this.getSimpleWhiteboardInstance();
    whiteboard.setHoveredResizeHandle(null);
    whiteboard.setCursor("default");
  }
}
