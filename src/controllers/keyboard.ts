import type { ReactiveController } from "lit";
import type { WhiteboardItem, WhiteboardItemType } from "../lib/item";
import { MIN_RESIZE_SIZE } from "../lib/canvas";
import {
  groupBox,
  groupKeepsAspectRatio,
  isGroupResizable,
  moveItemsWithinWorld,
  scaleTurnedBox,
  selectionStretchesAlong,
} from "../lib/group";
import { resizeRotatedBox } from "../lib/rotation";
import {
  clipToWorld,
  mapBox,
  resizeBox,
  type BoxHandle,
} from "../lib/selectionBox";
import type { SimpleWhiteboard } from "../simple-whiteboard";
import type { BoundingRect, DrawingContext, Point } from "../lib/types";
import { themeColor } from "../lib/canvas";

/**
 * The private parts of the whiteboard that the keyboard controller needs, on
 * top of its public API.
 */
export interface KeyboardBridge {
  /** Whether a confirmation dialog is open (it then owns the keyboard). */
  isConfirmOpen(): boolean;
  /** Whether an "export selected area" gesture is in progress. */
  isSelectingArea(): boolean;
  cancelAreaExport(): void;
  /** Export the selection (or the view, without one) as the area. */
  exportAreaFromKeyboard(): void;
  /** Open the context menu next to the selection. */
  openContextMenu(): void;
  /** A copy, cut or paste shortcut was pressed: its browser event follows. */
  expectClipboardEvent(kind: "copy" | "cut" | "paste"): void;
}

/** Arrow keys and the direction they nudge (or pan) in. */
const NUDGE: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/**
 * How far (in CSS pixels) a step of a stroke drawn with the arrow keys goes,
 * then with Shift, and how far apart the points it adds are: as close as
 * those of a slow drag, for the stroke to look drawn by hand.
 */
const STROKE_STEP = 6;
const STROKE_LONG_STEP = 30;
const STROKE_SPACING = 2;
/** How close to the edges of the view the tip may come before it pans. */
const STROKE_MARGIN = 32;

/**
 * With Alt, the arrow keys resize the selection from its bottom-right side:
 * the handle that moves, and which way.
 */
const RESIZE: Record<string, ["e" | "s", number, number]> = {
  ArrowLeft: ["e", -1, 0],
  ArrowRight: ["e", 1, 0],
  ArrowUp: ["s", 0, -1],
  ArrowDown: ["s", 0, 1],
};

/**
 * The handle and offsets that move one side of a box, keeping its top-left
 * corner in place: a box that keeps its proportions grows from the bottom
 * right corner, where its edge handle would grow around the middle.
 */
function fromTopLeft(
  box: { width: number; height: number },
  handle: "e" | "s",
  dx: number,
  dy: number,
  keepAspect: boolean,
): [BoxHandle, number, number] {
  if (!keepAspect || box.width <= 0 || box.height <= 0) {
    return [handle, dx, dy];
  }
  return handle === "e"
    ? ["se", dx, (dx * box.height) / box.width]
    : ["se", (dy * box.width) / box.height, dy];
}

/**
 * Keyboard shortcuts, and the live region that says what they did.
 *
 * Shortcuts only apply while focus is inside the board: listening on the host
 * (keydown is composed, so it crosses the shadow boundary) keeps them from
 * hijacking the host page's own undo/Delete, and keeps several boards on one
 * page independent.
 */
export class KeyboardController implements ReactiveController {
  // Text announced to assistive technology after a keyboard action (selecting,
  // deleting, …). The canvas itself is opaque to screen readers, so what
  // happens on it has to be said out loud.
  private statusText = "";

  // A message waiting for a key to stop repeating (see `announceLater()`).
  private pendingAnnouncement: ReturnType<typeof setTimeout> | undefined;

  private readonly onKeyDown = (e: KeyboardEvent) => this.handleKeyDown(e);

  // The tip of a stroke drawn with the arrow keys (see `keyboardStroke()`),
  // in CSS pixels of the canvas, and the arrow keys held down while it is.
  private tip: Point | null = null;
  private readonly held = new Set<string>();

  private readonly onKeyUp = (e: KeyboardEvent) => this.held.delete(e.key);

  // A press of the pointer, or the focus leaving the board, ends the stroke.
  private readonly endStroke = () => {
    if (this.drawingStroke()) {
      this.finishStroke();
    }
  };

  constructor(
    private readonly board: SimpleWhiteboard,
    private readonly bridge: KeyboardBridge,
  ) {
    board.addController(this);
  }

  hostConnected(): void {
    const board = this.board;
    board.addEventListener("keydown", this.onKeyDown);
    board.addEventListener("keyup", this.onKeyUp);
    board.addEventListener("pointerdown", this.endStroke, true);
    board.addEventListener("focusout", this.endStroke);
  }

  hostDisconnected(): void {
    const board = this.board;
    board.removeEventListener("keydown", this.onKeyDown);
    board.removeEventListener("keyup", this.onKeyUp);
    board.removeEventListener("pointerdown", this.endStroke, true);
    board.removeEventListener("focusout", this.endStroke);
    clearTimeout(this.pendingAnnouncement);
  }

  /** The text of the live region. */
  get status(): string {
    return this.statusText;
  }

  handleKeyDown(e: KeyboardEvent): void {
    // While a confirmation is open it owns the keyboard: the dialog handles
    // Escape itself, and the board's own shortcuts have to stay out of it.
    if (this.bridge.isConfirmOpen()) {
      return;
    }

    const board = this.board;
    const isModifier = e.metaKey || e.ctrlKey;
    // On a layout that types no Latin letter there (Cyrillic, Greek, …), the
    // key at the place of the letter: Ctrl+Z still undoes. Not with Alt,
    // which types characters of its own (AltGr).
    const key = (
      !e.altKey && e.key > "~" && /^Key/.test(e.code) ? e.code[3] : e.key
    ).toLowerCase();

    // Escape cancels an in-progress "export selected area" gesture, and
    // Enter picks the area without dragging: the selection, or the view.
    if (this.bridge.isSelectingArea()) {
      if (e.key === "Escape") {
        e.preventDefault();
        this.bridge.cancelAreaExport();
        this.announce(board.getI18nContext().t("whiteboard-area-cancelled"));
        return;
      }
      if (e.key === "Enter" && this.isCanvasFocused(e)) {
        e.preventDefault();
        this.bridge.exportAreaFromKeyboard();
        return;
      }
    }

    // Escape during a drag (a stroke, a move) takes it back.
    if (e.key === "Escape" && board.isInteracting()) {
      e.preventDefault();
      board.handleDrawingCancel();
      return;
    }

    // Undo / redo shortcuts (Cmd/Ctrl+Z, Cmd/Ctrl+Shift+Z, Ctrl+Y).
    // Skipped while typing in a text field so the field's own undo keeps working.
    if (isModifier && (key === "z" || key === "y")) {
      if (isEditableTarget(e)) {
        return;
      }
      e.preventDefault();
      const i18n = board.getI18nContext();
      if (key === "y" || e.shiftKey) {
        if (board.canRedo()) {
          board.redo();
          this.announce(i18n.t("whiteboard-redone"));
        }
      } else if (board.canUndo()) {
        board.undo();
        this.announce(i18n.t("whiteboard-undone"));
      }
      return;
    }

    // Clipboard and stacking-order shortcuts, on the selection. Text fields
    // keep their own. Alt is allowed for the brackets, typed with AltGr (or
    // Option) on many layouts.
    if (
      isModifier &&
      (!e.altKey || "[]{}".includes(key)) &&
      !isEditableTarget(e)
    ) {
      if (this.handleSelectionShortcut(e, key)) {
        return;
      }
    }

    // Cmd/Ctrl+A selects every item (text fields keep their own select-all).
    if (isModifier && key === "a" && !e.shiftKey && !e.altKey) {
      if (isEditableTarget(e)) {
        return;
      }
      e.preventDefault();
      this.selectAll();
      return;
    }

    // Backspace (or Delete) removes the selected items: on the board, or
    // in the options panel that shows them, not from the menus or toolbar.
    if (
      (e.key === "Backspace" || e.key === "Delete") &&
      (this.isCanvasFocused(e) || this.isInOptionsPanel(e))
    ) {
      const removable = board
        .getSelectedItems()
        .filter((item) => item.isRemovableWithBackspace());
      if (removable.length > 0 && !isEditableTarget(e)) {
        // Without this, WebKit treats Backspace as "go back" and leaves the page.
        e.preventDefault();
        this.removeItems(removable);
        return;
      }
    }

    // Everything else only applies while the drawing surface itself has focus.
    if (!isEditableTarget(e) && this.isCanvasFocused(e)) {
      this.handleCanvasKeyDown(e);
    }
  }

  /**
   * Keyboard shortcuts available while the canvas has focus. Drawing itself is
   * a pointer gesture, but everything around it — picking an item, moving it,
   * deleting it — has to work from the keyboard too.
   */
  private handleCanvasKeyDown(e: KeyboardEvent): boolean {
    const board = this.board;

    // The context menu key, or Shift+F10, opens the menu of the selection.
    if (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) {
      e.preventDefault();
      this.bridge.openContextMenu();
      return true;
    }

    // A stroke drawn with the keyboard: the arrow keys trace it, Enter or
    // Space ends it (Escape, above, takes it back).
    if (this.drawingStroke()) {
      if (e.key in NUDGE) {
        e.preventDefault();
        this.held.add(e.key);
        this.stepStroke(e.key, e.shiftKey);
        return true;
      }
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        this.finishStroke();
        return true;
      }
    }

    // With a drawing tool, Enter draws its shape in the middle of the view.
    if (e.key === "Enter" && !e.shiftKey && this.drawWithKeyboard()) {
      e.preventDefault();
      return true;
    }

    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      this.selectAdjacentItem(e.shiftKey ? -1 : 1);
      return true;
    }

    if (e.key === "Escape" && board.getSelectedItemIds().length > 0) {
      e.preventDefault();
      board.setSelectedItemId(null);
      board.draw();
      this.announce(board.getI18nContext().t("whiteboard-selection-cleared"));
      return true;
    }

    // Alt and the arrow keys resize the selection (and pan without one).
    // Handled even when it cannot be resized: Alt+Left would otherwise send
    // the browser back to the previous page.
    if (
      e.altKey &&
      e.key in RESIZE &&
      board.getSelectedItemIds().length > 0
    ) {
      e.preventDefault();
      const [handle, dx, dy] = RESIZE[e.key];
      const step =
        (e.shiftKey ? 50 : 10) / board.getCoordsContext().getZoom();
      if (this.resizeSelection(handle, dx * step, dy * step)) {
        this.announceLater(this.resizedMessage());
      }
      return true;
    }

    if (e.key in NUDGE) {
      const coords = board.getCoordsContext();
      const [dx, dy] = NUDGE[e.key];
      const step = (e.shiftKey ? 10 : 1) / coords.getZoom();
      if (this.moveSelectedItem(dx * step, dy * step)) {
        e.preventDefault();
        this.revealSelection();
        this.announceLater(board.getI18nContext().t("whiteboard-moved"));
        return true;
      }
      // Nothing selected: pan the view instead, so the board stays explorable.
      e.preventDefault();
      const { x, y } = coords.getCoords();
      const panStep = e.shiftKey ? 100 : 20;
      coords.setCoords(x - dx * panStep, y - dy * panStep);
      board.draw();
      return true;
    }

    return false;
  }

  /**
   * Move the selection to the next (or previous) item and announce it.
   * Clicking is not the only way to reach an item: this makes selecting one
   * possible from the keyboard alone.
   */
  private selectAdjacentItem(direction: number): void {
    const board = this.board;
    const i18n = board.getI18nContext();
    const items = board.getItems();
    if (items.length === 0) {
      this.announce(i18n.t("whiteboard-empty"));
      return;
    }

    const currentId = board.getSelectedItemId();
    const current = items.findIndex((item) => item.getId() === currentId);
    const next =
      current < 0
        ? direction > 0
          ? 0
          : items.length - 1
        : (current + direction + items.length) % items.length;

    const item = items[next];
    board.setSelectedItemId(item.getId());
    board.draw();
    this.revealSelection();
    this.announce(
      i18n.t("whiteboard-selected", {
        name: this.itemLabel(item),
        index: next + 1,
        total: items.length,
      }),
    );
  }

  /**
   * Cmd/Ctrl + C, X, V and D copy, cut, paste and duplicate; Cmd/Ctrl + ]
   * and [ bring the selection forward and send it backward, all the way with
   * Shift.
   *
   * @returns Whether the shortcut was handled.
   */
  private handleSelectionShortcut(e: KeyboardEvent, key: string): boolean {
    const board = this.board;
    const ids = board.getSelectedItemIds();
    const hasSelection = ids.length > 0;

    // Copy, cut and paste are left to the browser, whose clipboard events
    // reach the system clipboard: the clipboard controller handles them.
    if (key === "c" && hasSelection && !e.shiftKey) {
      this.bridge.expectClipboardEvent("copy");
      return true;
    }
    if (key === "x" && hasSelection && !e.shiftKey) {
      this.bridge.expectClipboardEvent("cut");
      return true;
    }
    if (key === "v" && !e.shiftKey) {
      this.bridge.expectClipboardEvent("paste");
      return true;
    }
    if (key === "d" && hasSelection && !e.shiftKey) {
      // Without this, the browser bookmarks the page.
      e.preventDefault();
      this.duplicateSelection();
      return true;
    }

    // With Shift, the key may come as a brace on some layouts.
    const forward = key === "]" || key === "}";
    const backward = key === "[" || key === "{";
    if ((forward || backward) && hasSelection) {
      e.preventDefault();
      const placement = forward
        ? e.shiftKey
          ? "front"
          : "forward"
        : e.shiftKey
          ? "back"
          : "backward";
      const order = () => board.getItems().map((item) => item.getId()).join();
      const before = order();
      board.arrangeItems(ids, placement, true);
      if (order() !== before) {
        this.announce(board.getI18nContext().t("whiteboard-arranged"));
      }
      return true;
    }
    return false;
  }

  /** Duplicate the selected items, and announce how many copies there are. */
  duplicateSelection(): void {
    const copies = this.board.duplicateSelection();
    this.revealSelection();
    this.announce(
      this.board
        .getI18nContext()
        .t("whiteboard-duplicated", { count: copies.length }),
    );
  }

  /** Remove items (as one undo step), and announce what was removed. */
  removeItems(items: WhiteboardItem<WhiteboardItemType>[]): void {
    const i18n = this.board.getI18nContext();
    const message =
      items.length === 1
        ? i18n.t("whiteboard-removed", { name: this.itemLabel(items[0]) })
        : i18n.t("whiteboard-removed-many", { count: items.length });
    this.board.removeItemsByIds(
      items.map((item) => item.getId()),
      true,
    );
    this.announce(message);
  }

  /** Select every item, and announce how many there are. */
  selectAll(): void {
    const board = this.board;
    const i18n = board.getI18nContext();
    const items = board.getItems();
    if (items.length === 0) {
      this.announce(i18n.t("whiteboard-empty"));
      return;
    }
    board.setSelectedItemIds(items.map((item) => item.getId()));
    board.draw();
    this.revealSelection();
    this.announce(
      items.length === 1
        ? i18n.t("whiteboard-selected", {
            name: this.itemLabel(items[0]),
            index: 1,
            total: 1,
          })
        : i18n.t("whiteboard-selected-many", { count: items.length }),
    );
  }

  /**
   * Draw with the current tool from the keyboard, replaying the drag it
   * describes (see `keyboardGesture()`): the item is made, selected (or
   * opened for editing) and recorded just as with a pointer. It goes in the
   * middle of the part of the view the panels leave uncovered.
   *
   * @returns Whether the tool draws that way.
   */
  drawWithKeyboard(): boolean {
    const board = this.board;
    const tool = board.getToolInstance(board.getCurrentTool());
    const area = board.getClearViewRect();
    const center = {
      x: (area.left + area.right) / 2,
      y: (area.top + area.bottom) / 2,
    };
    if (tool?.keyboardStroke?.()) {
      if (!board.isInteracting()) {
        this.held.clear();
        board.handleDrawingStart(center.x, center.y);
        this.tip = center;
        board.draw();
        this.announce(board.getI18nContext().t("whiteboard-stroke-started"));
      }
      return true;
    }
    const gesture = tool?.keyboardGesture?.(center);
    if (!gesture) {
      return false;
    }
    const [press, release] = gesture;
    board.handleDrawingStart(press.x, press.y);
    board.handleDrawingMove(release.x, release.y);
    board.handleDrawingEnd();
    const item = board.getSelectedItem();
    if (item) {
      this.announce(
        board.getI18nContext().t("whiteboard-added", {
          name: this.itemLabel(item),
        }),
      );
    }
    return true;
  }

  /**
   * Whether a stroke is being drawn with the keyboard. It is over once the
   * gesture is, however it ended (Escape, another tool picked).
   */
  private drawingStroke(): boolean {
    if (!this.board.isInteracting()) {
      this.tip = null;
    }
    return this.tip !== null;
  }

  /**
   * Move the tip of the stroke one step, along every arrow key held (two
   * make a diagonal), adding points along the way. Near the edges of the
   * view, the view pans instead, so the tip stays in sight.
   */
  private stepStroke(key: string, long: boolean): void {
    const board = this.board;
    const coords = board.getCoordsContext();
    const tip = this.tip!;
    const step = long ? STROKE_LONG_STEP : STROKE_STEP;
    let [dx, dy] = [0, 0];
    for (const held of this.held) {
      dx += NUDGE[held][0];
      dy += NUDGE[held][1];
    }
    if (dx === 0 && dy === 0) {
      [dx, dy] = NUDGE[key];
    }
    const length = Math.hypot(dx, dy);
    dx = (dx / length) * step;
    dy = (dy / length) * step;

    const from = coords.convertFromCanvas(tip.x, tip.y);
    const area = board.getClearViewRect();
    const within = (value: number, min: number, max: number) =>
      Math.min(Math.max(value, min + STROKE_MARGIN), max - STROKE_MARGIN);
    const next = {
      x: within(tip.x + dx, area.left, area.right),
      y: within(tip.y + dy, area.top, area.bottom),
    };
    if (next.x !== tip.x + dx || next.y !== tip.y + dy) {
      const view = coords.getCoords();
      coords.setCoords(
        view.x - (tip.x + dx - next.x),
        view.y - (tip.y + dy - next.y),
      );
    }
    this.tip = next;

    // The points between, where they are now that the view may have moved.
    const to = coords.convertFromCanvas(next.x, next.y);
    const count = Math.max(1, Math.round(step / STROKE_SPACING));
    for (let i = 1; i <= count; i++) {
      const point = coords.convertToCanvas(
        from.x + ((to.x - from.x) * i) / count,
        from.y + ((to.y - from.y) * i) / count,
      );
      board.handleDrawingMove(point.x, point.y);
    }
  }

  /** End the stroke drawn with the keyboard, and say it was added. */
  private finishStroke(): void {
    const board = this.board;
    this.tip = null;
    this.held.clear();
    board.handleDrawingEnd();
    const item = board.getItems().at(-1);
    if (item) {
      this.announce(
        board.getI18nContext().t("whiteboard-added", {
          name: this.itemLabel(item),
        }),
      );
    }
  }

  /**
   * The tip of a stroke drawn with the keyboard: a ring with a dot, where
   * the next step starts. Called by the board on every render.
   */
  drawStrokeTip(context: DrawingContext): void {
    if (!this.drawingStroke()) {
      return;
    }
    const { x, y } = this.tip!;
    const ctx = context.canvas;
    ctx.save();
    ctx.strokeStyle = ctx.fillStyle = themeColor(context, "#135aa0");
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, y, 9, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /**
   * The size of the selection as it resizes: a single item's own box (before
   * it is turned), or the box around several. `null` when it cannot resize.
   */
  selectionSize(): BoundingRect | null {
    const items = this.board.getSelectedItems();
    const [single] = items;
    if (items.length === 1 && single.isResizable() && single.resizesAsBox()) {
      return single.getBoundingBox();
    }
    return isGroupResizable(items) ? groupBox(items) : null;
  }

  /**
   * Resize the selection by moving one side of its box, as one undo step: a
   * single item in its own frame (like dragging its handle), several
   * together like the box around them. Used by Alt and the arrow keys, and
   * by the size fields of the options panel.
   *
   * @param handle The side that moves: the right (`"e"`) or bottom (`"s"`).
   * @param dx How far it moves across, in world units.
   * @param dy How far it moves down, in world units.
   * @returns Whether something was resized.
   */
  resizeSelection(handle: "e" | "s", dx: number, dy: number): boolean {
    const board = this.board;
    const items = board.getSelectedItems();
    if (items.length === 0) {
      return false;
    }
    // Nothing grows along this axis (a horizontal line has no height): a
    // resize would only move the selection.
    const axis = handle === "e" ? "x" : "y";
    if (!selectionStretchesAlong(items, axis)) {
      return false;
    }
    const zoom = board.getCoordsContext().getZoom();
    const minSize = MIN_RESIZE_SIZE / zoom;
    const updates: {
      id: string;
      update: Partial<WhiteboardItemType>;
    }[] = [];
    const [single] = items;
    if (items.length === 1 && single.isResizable() && single.resizesAsBox()) {
      const box = single.getBoundingBox();
      if (!box) {
        return false;
      }
      const rotation = single.getRotation();
      const keepAspect = single.keepsAspectRatio();
      // Peers refuse an item past the world's limits: never make one.
      const resized = clipToWorld(
        resizeBox(box, ...fromTopLeft(box, handle, dx, dy, keepAspect), {
          keepAspect,
          minSize,
        }),
      );
      const update = single.resizeToBox(
        rotation === 0 ? resized : resizeRotatedBox(box, resized, rotation),
      );
      if (update) {
        updates.push({ id: single.getId(), update });
      }
    } else if (isGroupResizable(items)) {
      const from = groupBox(items);
      if (!from) {
        return false;
      }
      const keepAspect = groupKeepsAspectRatio(items);
      const to = clipToWorld(
        resizeBox(from, ...fromTopLeft(from, handle, dx, dy, keepAspect), {
          keepAspect,
          minSize,
        }),
      );
      for (const item of items) {
        const box = item.getBoundingBox();
        const update = box
          ? item.resizeToBox(
              item.getRotation() === 0
                ? mapBox(box, from, to)
                : scaleTurnedBox(box, from, to),
            )
          : null;
        if (update) {
          updates.push({ id: item.getId(), update });
        }
      }
    }
    if (updates.length === 0) {
      return false;
    }
    board.batch(() => {
      updates.forEach(({ id, update }) =>
        board.partialItemUpdateById(id, update, true),
      );
    });
    this.revealSelection();
    return true;
  }

  /** What to announce once the selection is resized: its new size. */
  resizedMessage(): string {
    const size = this.selectionSize() ?? { width: 0, height: 0 };
    return this.board.getI18nContext().t("whiteboard-resized", {
      width: Math.round(size.width),
      height: Math.round(size.height),
    });
  }

  /** Show the selection clear of the panels (see `scrollItemsIntoView()`). */
  private revealSelection(): void {
    void this.board.scrollItemsIntoView(this.board.getSelectedItemIds());
  }

  /** Nudge the selected items with the arrow keys, as one undo step. */
  private moveSelectedItem(dx: number, dy: number): boolean {
    const board = this.board;
    const items = board.getSelectedItems();
    // Peers refuse an item past the world's limits: it stops there.
    [dx, dy] = moveItemsWithinWorld(items, dx, dy);
    const moves = items
      .map((item) => ({
        id: item.getId(),
        update: item.relativeMoveOperation(dx, dy),
      }))
      .filter((move) => move.update !== null);
    if (moves.length === 0) {
      return false;
    }
    board.batch(() => {
      moves.forEach(({ id, update }) =>
        board.partialItemUpdateById(id, update!, true),
      );
    });
    return true;
  }

  /**
   * Say something to assistive technology, through the live region. The text
   * is re-set even when it does not change (with a zero-width space) so
   * repeated actions are still spoken.
   */
  announce(message: string): void {
    // Whatever was waiting is out of date now.
    clearTimeout(this.pendingAnnouncement);
    this.statusText =
      this.statusText === message ? `${message}\u200b` : message;
    this.board.requestUpdate();
  }

  /**
   * Announce once a key stops repeating: holding an arrow key would otherwise
   * queue one message per repeat, spoken long after the key is released.
   * Only the last message is said.
   */
  announceLater(message: string): void {
    clearTimeout(this.pendingAnnouncement);
    this.pendingAnnouncement = setTimeout(() => this.announce(message), 500);
  }

  /** An item as announced, e.g. "Rectangle" or "Text: Shopping list". */
  private itemLabel(item: WhiteboardItem<WhiteboardItemType>): string {
    return this.board.getI18nContext().itemDescription(item);
  }

  /** Whether the keyboard event happened in the tool options panel. */
  private isInOptionsPanel(e: Event): boolean {
    const path = (e.composedPath && e.composedPath()) || [];
    return path.some(
      (el) => el instanceof HTMLElement && el.classList.contains("tools-options"),
    );
  }

  /** Whether the keyboard event happened while the canvas had focus. */
  private isCanvasFocused(e: Event): boolean {
    const canvas = this.board.getCanvasElement();
    const path = (e.composedPath && e.composedPath()) || [];
    return !!canvas && path.includes(canvas);
  }
}

/**
 * Whether the event originates from a text input, so we can let the browser
 * handle shortcuts (like undo) natively instead of hijacking them. A slider
 * or a colour picker has no text, and no such shortcuts.
 */
function isEditableTarget(e: Event): boolean {
  const path = (e.composedPath && e.composedPath()) || [];
  const el = (path[0] as HTMLInputElement) || (e.target as HTMLInputElement);
  if (!el || !el.tagName) {
    return false;
  }
  const tag = el.tagName;
  return (
    tag === "TEXTAREA" ||
    (tag === "INPUT" && !/^(range|color)$/.test(el.type)) ||
    el.isContentEditable
  );
}
