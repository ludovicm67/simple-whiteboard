import type { ReactiveController, ReactiveControllerHost } from "lit";
import type { CoordsContext } from "../lib/coords";

/**
 * The slice of the whiteboard that the viewport controller needs.
 */
export interface ViewportHost {
  /** The drawing surface, once rendered. */
  getCanvas(): HTMLCanvasElement | undefined;
  getCoordsContext(): CoordsContext;
  /**
   * Called after each resize. `cleared` is true when the canvas backing store
   * was resized, which wipes its pixels: it has to be redrawn right away.
   */
  resized(cleared: boolean): void;
}

/**
 * Keeps the canvas matched to its displayed size and to the screen's pixel
 * ratio.
 *
 * Everything is drawn in CSS pixels; the canvas backing store holds
 * `width * ratio` device pixels so it stays sharp on HiDPI screens. The size is
 * followed with a `ResizeObserver` (window resizes, but also a container that
 * grows or shrinks, or a board that starts hidden), and the pixel ratio with a
 * media query (the window moved to another screen, or the page was zoomed).
 */
export class ViewportController implements ReactiveController {
  /** Size of the drawing surface, in CSS pixels. */
  width = 0;
  height = 0;
  /** How many device pixels the canvas has per CSS pixel. */
  ratio = 1;

  private resizeObserver?: ResizeObserver;
  private pixelRatioQuery?: MediaQueryList;

  // Bound listeners, kept as stable references so they can be removed again.
  private readonly onResize = () => this.resize();
  private readonly onPixelRatioChange = () => {
    this.resize();
    this.watchPixelRatio();
  };

  constructor(
    host: ReactiveControllerHost,
    private readonly view: ViewportHost,
  ) {
    host.addController(this);
  }

  hostConnected(): void {
    // Re-attached after being moved in the page: follow the size again.
    this.observe();
  }

  hostDisconnected(): void {
    this.unobserve();
  }

  /**
   * Match the canvas backing store to its displayed size and the screen's
   * pixel ratio, and keep the view centred.
   */
  resize(): void {
    const canvas = this.view.getCanvas();
    if (!canvas) {
      return;
    }

    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const ratio = window.devicePixelRatio || 1;
    const pixelWidth = Math.max(1, Math.round(width * ratio));
    const pixelHeight = Math.max(1, Math.round(height * ratio));
    // Assigning a size clears the canvas, so only do it when it changes.
    const resized = canvas.width !== pixelWidth || canvas.height !== pixelHeight;
    if (resized) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    this.width = width;
    this.height = height;
    this.ratio = ratio;

    this.view.getCoordsContext().setOffset(width / 2, height / 2);
    this.view.resized(resized);
  }

  /**
   * Start following the canvas size and the screen's pixel ratio.
   */
  observe(): void {
    const canvas = this.view.getCanvas();
    if (!canvas) {
      return;
    }
    if (!this.resizeObserver && typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver(this.onResize);
    }
    this.resizeObserver?.observe(canvas);
    this.watchPixelRatio();
  }

  /**
   * Stop following the canvas size and the screen's pixel ratio.
   */
  private unobserve(): void {
    this.resizeObserver?.disconnect();
    this.pixelRatioQuery?.removeEventListener("change", this.onPixelRatioChange);
    this.pixelRatioQuery = undefined;
  }

  /**
   * Listen for the next change of the screen's pixel ratio. A media query only
   * matches one ratio, so it is renewed after each change.
   */
  private watchPixelRatio(): void {
    this.pixelRatioQuery?.removeEventListener("change", this.onPixelRatioChange);
    this.pixelRatioQuery = window.matchMedia?.(
      `(resolution: ${window.devicePixelRatio || 1}dppx)`,
    );
    this.pixelRatioQuery?.addEventListener("change", this.onPixelRatioChange);
  }
}
