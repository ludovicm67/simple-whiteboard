import { html, TemplateResult } from "lit";
import { unsafeHTML } from "lit/directives/unsafe-html.js";
import { WhiteboardTool } from "./tool";
import type { SimpleWhiteboard } from "../simple-whiteboard";
import { getIconSvg, type IconName } from "./icons";
import type { WhiteboardItem, WhiteboardItemType } from "./item";
import type { Point, RoughCanvasOptions } from "./types";
import { validate, type Validator } from "./validate";
import { SegmentItem } from "./segmentItem";

import "../components/colorSelect";

import { FILL_COLORS, STROKE_COLORS } from "./palette";

/** An item drawn with Rough.js options, as the shape tools create. */
export type RoughShapeItem = WhiteboardItem<WhiteboardItemType> & {
  getOptions(): RoughCanvasOptions;
};

/** What sets one shape tool apart from the others. */
export interface ShapeToolConfig {
  /** The tool's name, which is also the type of the items it creates. */
  name: string;
  /** The toolbar icon. */
  icon: IconName;
  /** The shape of its items' data, checked for items from outside. */
  data: Validator;
  /** Options for new shapes, until the user changes them. */
  defaults: RoughCanvasOptions;
  /** Whether the shape can be filled (offers a fill colour). */
  fill: boolean;
}

/** How far (in pixels) the pointer may move for a press to count as a click. */
const CLICK_TOLERANCE = 4;

/**
 * Base class for the tools that draw a Rough.js shape by dragging (rectangle,
 * circle, line, arrow): press to start a shape, drag to size it, release to
 * select it. The options panel offers a stroke width, a stroke colour and,
 * for shapes that have an inside, a fill colour.
 */
export abstract class ShapeTool<
  ItemType extends RoughShapeItem,
> extends WhiteboardTool<ItemType> {
  private currentItemId: string | null = null;
  private currentOptions: RoughCanvasOptions;
  // Where the press started, in the view, until the pointer moves away from
  // it: a click (no drag) gives the shape its default size.
  private pressedAt: Point | null = null;
  // Where the press started, and whether the pointer is back near it after
  // moving away: a drag that ends where it started draws nothing.
  private startedAt: Point | null = null;
  private backAtStart = false;

  /**
   * While the Curve field is being moved: the bends the line had before, to
   * bend it from (see `curveOperation()`), and the ones it was last given.
   * Bends changed some other way (a drag, an undo) start afresh.
   */
  private curveFrom: { id: string; from: Point[]; last: string } | null = null;

  constructor(
    simpleWhiteboardInstance: SimpleWhiteboard,
    itemBuilder: (item: any, id?: string) => ItemType,
    private readonly config: ShapeToolConfig
  ) {
    super(simpleWhiteboardInstance, itemBuilder);
    this.currentOptions = { ...config.defaults };
  }

  /**
   * The data of a new shape, as the pointer goes down.
   *
   * @param start Where the drag starts, in world coordinates.
   * @param options The options the shape is drawn with.
   */
  protected abstract startShape(
    start: Point,
    options: RoughCanvasOptions
  ): WhiteboardItemType;

  /**
   * How the shape being drawn changes as the pointer moves.
   *
   * @param item The shape being drawn.
   * @param point Where the pointer is, in world coordinates.
   */
  protected abstract dragShape(
    item: ItemType,
    point: Point
  ): Partial<WhiteboardItemType>;

  public override getName(): string {
    return this.config.name;
  }

  public override getIcon(): TemplateResult | null {
    return html`${unsafeHTML(getIconSvg(this.config.icon))}`;
  }

  public override validateData(data: unknown): string | null {
    return validate(data, this.config.data);
  }

  /** Where a canvas point is in the world. */
  private toWorld(x: number, y: number): Point {
    return this.getSimpleWhiteboardInstance()
      .getCoordsContext()
      .convertFromCanvas(x, y);
  }

  /** A shape of a fair size, around the middle of the view. */
  public override keyboardGesture(center: Point): [Point, Point] | null {
    return [
      { x: center.x - 80, y: center.y - 50 },
      { x: center.x + 80, y: center.y + 50 },
    ];
  }

  public override handleDrawingStart(x: number, y: number): void {
    const item = this.newItem(
      this.startShape(this.toWorld(x, y), { ...this.getCurrentOptions() })
    );
    this.currentItemId = item.getId();
    this.pressedAt = { x, y };
    this.startedAt = { x, y };
    this.backAtStart = false;
    this.getSimpleWhiteboardInstance().addItem(item);
  }

  public override handleDrawingMove(x: number, y: number): void {
    if (!this.currentItemId) {
      return;
    }
    const near =
      !!this.startedAt &&
      Math.hypot(x - this.startedAt.x, y - this.startedAt.y) <= CLICK_TOLERANCE;
    if (!near) {
      this.pressedAt = null;
    }
    this.backAtStart = near;
    const whiteboard = this.getSimpleWhiteboardInstance();
    const item = whiteboard.getItemById(this.currentItemId);
    if (!item || item.getType() !== this.config.name) {
      return;
    }
    whiteboard.partialItemUpdateById(
      this.currentItemId,
      this.dragShape(item as ItemType, this.toWorld(x, y))
    );
  }

  public override handleDrawingEnd(): void {
    if (!this.currentItemId) {
      return;
    }
    // A click, rather than a drag: the shape gets the size it gets from the
    // keyboard, from the point clicked. Drawing then needs no dragging.
    const pressedAt = this.pressedAt;
    this.pressedAt = null;
    // Dragged away, then back to where it started: no shape of no size.
    if (!pressedAt && this.backAtStart) {
      this.handleDrawingCancel();
      return;
    }
    const gesture = pressedAt ? this.keyboardGesture(pressedAt) : null;
    if (pressedAt && gesture) {
      const [from, to] = gesture;
      this.handleDrawingMove(
        pressedAt.x + to.x - from.x,
        pressedAt.y + to.y - from.y
      );
    }
    const whiteboard = this.getSimpleWhiteboardInstance();
    whiteboard.setCurrentTool(whiteboard.getDefaultToolName());
    whiteboard.setSelectedItemId(this.currentItemId);
    this.currentItemId = null;
  }

  /** A pinch, not a drawing: the shape started by the first finger goes. */
  public override handleDrawingCancel(): void {
    const id = this.currentItemId;
    this.currentItemId = null;
    this.pressedAt = null;
    if (id) {
      this.getSimpleWhiteboardInstance().removeItemById(id, true);
    }
  }

  public getCurrentOptions(): RoughCanvasOptions {
    return this.currentOptions;
  }

  public updateCurrentOptions(options: RoughCanvasOptions): void {
    this.currentOptions = {
      ...this.currentOptions,
      ...options,
    };
  }

  /**
   * The options panel: for the next shape when none is selected, or for the
   * selected one (which also remembers the choice for the next shapes).
   */
  public override renderToolOptions(item: ItemType | null) {
    const whiteboard = this.getSimpleWhiteboardInstance();
    const i18n = whiteboard.getI18nContext();
    const options = item ? item.getOptions() : this.getCurrentOptions();

    const change = (update: RoughCanvasOptions) => {
      this.updateCurrentOptions(update);
      if (item) {
        whiteboard.partialItemUpdateById(item.getId(), {
          options: { ...options, ...update },
        } as Partial<WhiteboardItemType>);
      }
    };

    return html`
      <p>${i18n.t("tool-options-stroke-width")}</p>
      <input
        class="width-100-percent"
        type="range"
        aria-label=${i18n.t("tool-options-stroke-width")}
        min="1"
        max="50"
        step="7"
        .value=${options.strokeWidth}
        @input=${(e: Event) => {
          const target = e.target as HTMLInputElement;
          change({ strokeWidth: parseInt(target.value, 10) });
        }}
      />
      ${item instanceof SegmentItem && item.getCurve() !== null
        ? html`<p>${i18n.t("tool-options-curve")}</p>
            <input
              class="width-100-percent"
              type="range"
              aria-label=${i18n.t("tool-options-curve")}
              min="-100"
              max="100"
              step="5"
              .value=${String(item.getCurve())}
              @input=${(e: Event) => {
                const id = item.getId();
                const bends = item.getBends();
                let started = this.curveFrom;
                if (
                  started?.id !== id ||
                  started.last !== JSON.stringify(bends)
                ) {
                  started = { id, from: bends, last: "" };
                }
                const update = item.curveOperation(
                  parseInt((e.target as HTMLInputElement).value, 10),
                  started.from
                );
                if (update) {
                  started.last = JSON.stringify(
                    (update as { points?: Point[] }).points ?? []
                  );
                  this.curveFrom = started;
                  whiteboard.partialItemUpdateById(id, update);
                }
              }}
              @blur=${() => (this.curveFrom = null)}
            />`
        : null}
      <p>${i18n.t("tool-options-stroke")}</p>
      ${this.renderColorSelect(
        i18n.t("tool-options-stroke"),
        STROKE_COLORS,
        options.stroke || "#000000",
        (color) => change({ stroke: color })
      )}
      ${this.config.fill
        ? html`<p>${i18n.t("tool-options-fill")}</p>
            ${this.renderColorSelect(
              i18n.t("tool-options-fill"),
              FILL_COLORS,
              options.fill || "transparent",
              (color) => change({ fill: color })
            )}`
        : null}
      ${item ? this.renderDeleteButton(item) : null}
    `;
  }

  public override onToolSelected(): void {
    super.onToolSelected();
    this.getSimpleWhiteboardInstance().setCursor("crosshair");
  }

  public override onToolUnselected(): void {
    super.onToolUnselected();
    this.getSimpleWhiteboardInstance().setCursor("default");
  }
}

/** The data every two-point shape starts and is dragged with. */
export const twoPointStart = (start: Point, options: RoughCanvasOptions) => ({
  x1: start.x,
  y1: start.y,
  x2: start.x,
  y2: start.y,
  options,
});
