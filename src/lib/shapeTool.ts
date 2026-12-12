import { html, TemplateResult } from "lit";
import { unsafeHTML } from "lit/directives/unsafe-html.js";
import { WhiteboardTool } from "./tool";
import type { SimpleWhiteboard } from "../simple-whiteboard";
import { getIconSvg, type IconName } from "./icons";
import type { WhiteboardItem, WhiteboardItemType } from "./item";
import type { Point, RoughCanvasOptions } from "./types";
import { validate, type Validator } from "./validate";

import "../components/colorSelect";

/** Stroke colours offered by the shape tools. */
const STROKE_COLORS = ["#000000", "#ff1a40", "#29b312", "#135aa0", "#fc8653"];

/** Fill colours offered by the shape tools that can be filled. */
const FILL_COLORS = ["transparent", "#ff8dad", "#9bff8c", "#8fddff", "#ffc7a9"];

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

  public override handleDrawingStart(x: number, y: number): void {
    const item = this.newItem(
      this.startShape(this.toWorld(x, y), { ...this.getCurrentOptions() })
    );
    this.currentItemId = item.getId();
    this.getSimpleWhiteboardInstance().addItem(item);
  }

  public override handleDrawingMove(x: number, y: number): void {
    if (!this.currentItemId) {
      return;
    }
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
    const whiteboard = this.getSimpleWhiteboardInstance();
    whiteboard.setCurrentTool(whiteboard.getDefaultToolName());
    whiteboard.setSelectedItemId(this.currentItemId);
    this.currentItemId = null;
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
      ${item
        ? html`<button
            class="button width-100-percent"
            @click=${() => whiteboard.removeItemById(item.getId(), true)}
          >
            ${i18n.t("tool-options-delete")}
          </button>`
        : null}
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
