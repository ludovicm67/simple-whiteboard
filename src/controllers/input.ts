import type { ReactiveController } from "lit";
import { clientToElement, isApple } from "../lib/dom";
import { distance, midpoint } from "../lib/geometry";
import { Point } from "../lib/types";
import type { SimpleWhiteboard } from "../simple-whiteboard";

/** How long a finger stays down for a long press, in milliseconds. */
const LONG_PRESS_DELAY = 500;
/** The most time between two taps of a double tap, in milliseconds. */
const DOUBLE_TAP_DELAY = 300;
/**
 * How far a finger may move, in pixels of the page, and still be a tap or a
 * long press; and how close the two taps of a double tap are.
 */
const TAP_SLOP = 10;

/**
 * Handles pointer input for the whiteboard: mouse drawing, middle-click panning,
 * one-finger drawing, two-finger pan + pinch-to-zoom, and wheel pan/zoom. On
 * touch, with the selection and move tools, a long press opens the context
 * menu; a double tap edits an item. They are a right-click and a
 * double-click on the canvas.
 *
 * It is a Lit {@link ReactiveController} so it can clean up an in-progress pan
 * (which listens on the window) when the host is detached. The component keeps
 * thin `handleMouse*`/`handleTouch*`/`handleWheel` methods that route the
 * export-area gesture and otherwise delegate here.
 */
export class PointerInputController implements ReactiveController {
  // Whether a press of the main button is being drawn with.
  private drawing = false;

  // Middle-click pan state.
  private panning = false;
  private panLast: Point = { x: 0, y: 0 };
  private cursorBeforePan = "default";

  // Whether a one-finger touch is being drawn with.
  private touchDrawing = false;

  // Two-finger pinch/zoom state: whether fingers are pinching (until the
  // last one is lifted; read by the board), and where they were.
  pinching = false;
  private lastDistance = 0;
  private lastOrigin: Point = { x: 0, y: 0 };

  // Where the finger went down on the page, while it may still be a tap or a
  // long press (it has not moved away, and no other finger came), and the
  // long press waiting to happen.
  private press: Point | null = null;
  private pressTimer: ReturnType<typeof setTimeout> | undefined;
  // The last tap, to tell a double tap.
  private lastTap: (Point & { time: number }) | null = null;

  // Bound window listeners for the pan gesture (kept stable so they can be
  // removed again).
  private readonly onPanMove = (e: MouseEvent) => this.panMove(e);
  private readonly onPanEnd = (e: MouseEvent) => this.panEnd(e);

  constructor(private readonly host: SimpleWhiteboard) {
    host.addController(this);
  }

  hostDisconnected(): void {
    // Make sure no pan gesture keeps window listeners alive after detaching.
    this.endPan();
    // The board ends a drawing cut short itself; touches start afresh.
    this.touchDrawing = false;
    this.pinching = false;
    this.cancelPress();
  }

  // --- Mouse -----------------------------------------------------------------

  mouseDown(e: MouseEvent): void {
    // No autoscroll on a middle-click.
    if (e.button === 1) {
      e.preventDefault();
    }
    // One gesture at a time: another button pressed during a drag or a pan
    // does nothing (its release would otherwise leave the first one stuck).
    if (this.panning || this.drawing) {
      return;
    }
    // Middle-click pans the canvas, regardless of the currently selected tool.
    if (e.button === 1) {
      this.startPan(e);
      return;
    }
    // Only the main button draws: the right one opens the context menu, and
    // so does Ctrl+click on a Mac.
    if (e.button !== 0 || (e.ctrlKey && isApple())) {
      return;
    }
    this.drawing = true;
    // Let the tool see the press itself first (e.g. whether Shift is held).
    const tool = this.host.getToolInstance(this.host.getCurrentTool());
    tool?.handleMouseDown(e);
    this.host.handleDrawingStart(e.offsetX, e.offsetY);
  }

  mouseMove(e: MouseEvent): void {
    // While panning, the gesture is driven by the window listeners.
    if (this.panning) {
      return;
    }
    // The button was released where the board could not see it (another
    // window, a dialog): the drag ends here, rather than going on.
    if (this.drawing && !(e.buttons & 1)) {
      this.endDrawing();
    }

    // Only the debug readout of the pointer position needs a re-render on every
    // move; anything else that changes (hover, selection) asks for one itself.
    if (this.host.debug) {
      this.host.requestUpdate();
    }
    // The tool sees the event itself too (used e.g. for hover highlighting).
    this.host.handleDrawingMove(e.offsetX, e.offsetY, e);
  }

  mouseUp(e: MouseEvent): void {
    if (e.button === 0) {
      this.endDrawing();
    }
  }

  /** End the drag of the main button, if there is one. */
  private endDrawing(): void {
    if (this.drawing) {
      this.drawing = false;
      this.host.handleDrawingEnd();
    }
  }

  // --- Middle-click pan ------------------------------------------------------

  /**
   * Start a middle-click pan gesture. The move/end of the gesture is tracked on
   * the window so it keeps working (and ends reliably) even if the pointer
   * leaves the canvas.
   */
  private startPan(e: MouseEvent): void {
    this.panning = true;
    this.panLast = { x: e.clientX, y: e.clientY };
    this.cursorBeforePan = this.host.getCursor();
    this.host.setCursor("grabbing");

    window.addEventListener("mousemove", this.onPanMove);
    window.addEventListener("mouseup", this.onPanEnd);
  }

  /**
   * Translate the canvas by however much the pointer moved during a pan.
   */
  private panMove(e: MouseEvent): void {
    if (!this.panning) {
      return;
    }

    // Safety net: if the middle button is no longer pressed, stop panning.
    if ((e.buttons & 4) === 0) {
      this.endPan();
      return;
    }

    const dx = e.clientX - this.panLast.x;
    const dy = e.clientY - this.panLast.y;
    this.panLast = { x: e.clientX, y: e.clientY };

    const coords = this.host.getCoordsContext();
    const { x, y } = coords.getCoords();
    coords.setCoords(x + dx, y + dy);
    this.host.draw();
  }

  /**
   * End the pan when the middle button is released.
   */
  private panEnd(e: MouseEvent): void {
    if (e.button === 1) {
      this.endPan();
    }
  }

  /**
   * Stop the pan gesture and restore the previous cursor.
   */
  private endPan(): void {
    if (!this.panning) {
      return;
    }
    this.panning = false;
    window.removeEventListener("mousemove", this.onPanMove);
    window.removeEventListener("mouseup", this.onPanEnd);
    this.host.setCursor(this.cursorBeforePan);
  }

  // --- Touch -----------------------------------------------------------------
  //
  // Only the fingers on the canvas count (`targetTouches`): one resting on the
  // toolbar or the page is neither a pinch nor still drawing.

  touchStart(e: TouchEvent): void {
    const touches = e.targetTouches;
    if (touches.length < 1) {
      return;
    }

    // Prevent the default action to prevent scrolling. That also keeps the
    // canvas from taking the focus, as a click gives it: it is given here.
    e.preventDefault();
    (e.currentTarget as HTMLElement).focus({ preventScroll: true });

    // Two fingers or more: a pinch to pan and zoom, not a drawing. What the
    // first finger started is taken back, and the extra fingers draw nothing.
    if (touches.length >= 2) {
      this.cancelPress();
      this.rememberPinch(touches);
      this.touchDrawing = false;
      this.host.handleDrawingCancel();
      this.pinching = true;
      return;
    }
    if (this.pinching) {
      return;
    }

    const touch = touches[0];
    const point = this.touchPoint(touch);
    this.touchDrawing = true;
    this.press = { x: touch.clientX, y: touch.clientY };
    // A long press only opens the menu with the tools that draw nothing on a
    // press (selecting, moving the view): with the others, a finger resting
    // before a stroke goes on drawing. No tool says so itself: by name.
    if (/^(pointer|move)$/.test(this.host.getCurrentTool())) {
      this.pressTimer = setTimeout(() => this.longPress(), LONG_PRESS_DELAY);
    }
    this.host.handleDrawingStart(point.x, point.y);
  }

  touchMove(e: TouchEvent): void {
    const touches = e.targetTouches;
    if (touches.length < 1) {
      return;
    }

    // Prevent the default action to prevent scrolling.
    e.preventDefault();

    // Two fingers: pan by the pinch-center movement and zoom by the spread.
    if (touches.length >= 2) {
      const touchA = this.touchPoint(touches[0]);
      const touchB = this.touchPoint(touches[1]);
      const origin = midpoint(touchA, touchB);

      const coords = this.host.getCoordsContext();
      const { x, y } = coords.getCoords();
      coords.setCoords(
        x + origin.x - this.lastOrigin.x,
        y + origin.y - this.lastOrigin.y
      );

      // Zoom anchored on the pinch center so the content scales around
      // fingers. Fingers that were (or are) on the same point give no
      // spread to compare: a zoom infinite or not a number (0 made one),
      // which `setZoomAtPoint()` ignores, and only the pan applies.
      const spread = distance(touchA, touchB);
      const zoom = (coords.getZoom() * spread) / this.lastDistance;
      this.lastOrigin = origin;
      this.lastDistance = spread;
      this.host.draw();
      this.host.setZoomAtPoint(zoom || NaN, origin.x, origin.y);
      return;
    }

    // The finger left from a pinch (or a third one) draws nothing.
    if (this.pinching || !this.touchDrawing) {
      return;
    }

    const touch = touches[0];
    // Moved away: neither a tap nor a long press.
    if (
      this.press &&
      distance({ x: touch.clientX, y: touch.clientY }, this.press) > TAP_SLOP
    ) {
      this.cancelPress();
    }
    const point = this.touchPoint(touch);
    this.host.handleDrawingMove(point.x, point.y);
  }

  /**
   * A finger leaves the board (`touchend`), or is taken from it
   * (`touchcancel`): the gesture ends with the last one. A cancelled touch (a
   * system gesture, palm rejection, …) still ends it: otherwise the board
   * would stay "interacting", and later changes would be merged into its
   * undo step.
   */
  touchEnd(e: TouchEvent): void {
    const touches = e.targetTouches;
    if (touches.length >= 2) {
      // Back to two fingers: the pinch goes on from where they are now.
      this.rememberPinch(touches);
    }
    if (touches.length > 0) {
      return;
    }
    this.pinching = false;
    const press = this.press;
    this.cancelPress();
    if (!this.touchDrawing) {
      return;
    }
    this.touchDrawing = false;
    this.host.handleDrawingEnd();
    if (press) {
      this.tap(press);
    }
  }

  /**
   * The finger stayed down without moving: what it started is taken back,
   * and the context menu opens under it, as with a right-click.
   */
  private longPress(): void {
    // Still set: lifting or moving the finger would have cancelled this.
    const press = this.press!;
    this.press = null;
    this.touchDrawing = false;
    this.host.handleDrawingCancel();
    this.click("contextmenu", press);
  }

  /** A tap: the second one, close in time and place, is a double tap. */
  private tap(point: Point): void {
    const time = Date.now();
    const last = this.lastTap;
    if (
      last &&
      time - last.time <= DOUBLE_TAP_DELAY &&
      distance(last, point) <= TAP_SLOP
    ) {
      this.lastTap = null;
      this.click("dblclick", point);
      return;
    }
    this.lastTap = { ...point, time };
  }

  /** Click on the canvas, where the finger is, as with the mouse. */
  private click(type: string, { x, y }: Point): void {
    this.host
      .getCanvasElement()!
      .dispatchEvent(new MouseEvent(type, { clientX: x, clientY: y }));
  }

  /** The finger is no longer a tap or a long press. */
  private cancelPress(): void {
    clearTimeout(this.pressTimer);
    this.press = null;
  }

  /** Where a finger is, in canvas CSS pixels (the canvas got its touch). */
  private touchPoint(touch: Touch): Point {
    return clientToElement(
      this.host.getCanvasElement()!,
      touch.clientX,
      touch.clientY
    );
  }

  /** The pinch center and finger spacing, to follow a two-finger gesture. */
  private rememberPinch(touches: TouchList): void {
    const touchA = this.touchPoint(touches[0]);
    const touchB = this.touchPoint(touches[1]);
    this.lastOrigin = midpoint(touchA, touchB);
    this.lastDistance = distance(touchA, touchB);
  }

  // --- Wheel -----------------------------------------------------------------

  wheel(e: WheelEvent): void {
    e.preventDefault();

    const isTrackpad = Math.abs(e.deltaY) < 50; // Detect trackpad VS mouse wheel.
    const scaleFactor = isTrackpad ? 0.02 : 0.1; // Slower on trackpads.

    const coords = this.host.getCoordsContext();

    // Ctrl/Cmd + wheel zooms, anchored on the cursor position. A sideways
    // scroll (no vertical delta) does not zoom either way.
    if (e.ctrlKey || e.metaKey) {
      const zoomFactor = 1 - Math.sign(e.deltaY) * scaleFactor;
      this.host.setZoomAtPoint(coords.getZoom() * zoomFactor, e.offsetX, e.offsetY);
      return;
    }

    // Otherwise, pan the canvas.
    const { x, y } = coords.getCoords();
    coords.setCoords(x - e.deltaX, y - e.deltaY);
    this.host.draw();
  }
}
