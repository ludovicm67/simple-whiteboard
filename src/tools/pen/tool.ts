import { html, TemplateResult } from "lit";
import { unsafeHTML } from "lit/directives/unsafe-html.js";
import { WhiteboardTool } from "../../lib/tool";
import { getIconSvg } from "../../lib/icons";
import { PenItem, PenItemOptions, PEN_DATA } from "./item";

import "../../components/colorSelect";
import { STROKE_COLORS } from "../../lib/palette";
import { MAX_COORDINATE, strokePath, validate } from "../../lib/validate";
import { clamp } from "../../lib/geometry";
import type { Point } from "../../lib/types";

export const PEN_TOOL_NAME = "pen";

export class PenTool extends WhiteboardTool<PenItem> {
  public override validateData(data: unknown): string | null {
    return validate(data, PEN_DATA);
  }

  private currentItemId: string | null = null;
  /** The points of the stroke being drawn, as they come. */
  private path: Point[] = [];
  /** How many of them the item holds. */
  private sent = 0;
  /** The frame that gives the item the points that came since. */
  private frame = 0;
  private currentOptions: PenItemOptions = {
    size: 6,
    smoothing: 0.5,
    thinning: 0.5,
    streamline: 0.5,
    color: "#000000",
  };

  /**
   * Get the icon of the tool.
   * Return `null` if the tool does not have an icon.
   *
   * @returns The icon of the tool.
   */
  public override getIcon(): TemplateResult | null {
    return html`${unsafeHTML(getIconSvg("Edit2"))}`;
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
    return PEN_TOOL_NAME;
  }

  /** A point of the canvas in world coordinates, within the world's limits. */
  private toWorld(x: number, y: number): Point {
    const point = this.getSimpleWhiteboardInstance()
      .getCoordsContext()
      .convertFromCanvas(x, y);
    return {
      x: clamp(point.x, -MAX_COORDINATE, MAX_COORDINATE),
      y: clamp(point.y, -MAX_COORDINATE, MAX_COORDINATE),
    };
  }

  /** Add a stroke made of these points, and go on drawing it. */
  private startStroke(path: Point[]): void {
    const item = this.newItem({
      path,
      options: {
        ...this.getCurrentOptions(),
      },
    });
    this.currentItemId = item.getId();
    this.path = path;
    this.sent = path.length;
    this.getSimpleWhiteboardInstance().addItem(item);
  }

  public override handleDrawingStart(x: number, y: number): void {
    this.startStroke([this.toWorld(x, y)]);
  }

  public override handleDrawingMove(x: number, y: number): void {
    if (!this.currentItemId) {
      return;
    }
    // Each change carries the whole stroke, to every peer: once a frame at
    // most, which is as often as it is drawn anyway (and every few dozen
    // points, so that a stroke never takes too many at once to split it).
    if (this.path.push(this.toWorld(x, y)) - this.sent >= 64) {
      this.flush();
    } else {
      this.frame ||= requestAnimationFrame(() => this.flush());
    }
  }

  /**
   * Give the stroke the points that came since the last time. Peers refuse a
   * stroke with too many points, or that zigzags too much (see
   * `strokePath`): rather than break those limits, the stroke ends, and a new
   * one goes on from its last point.
   */
  private flush(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    const id = this.currentItemId;
    const path = this.path;
    if (!id || path.length === this.sent) {
      return;
    }
    if (strokePath(path, "path")) {
      this.startStroke(path.slice(this.sent - 1));
      return;
    }
    this.sent = path.length;
    this.getSimpleWhiteboardInstance().partialItemUpdateById(id, {
      path: path.slice(),
    });
  }

  public override handleDrawingEnd(): void {
    this.flush();
    this.currentItemId = null;
  }

  /** A pinch, not a drawing: the stroke started by the first finger goes. */
  public override handleDrawingCancel(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    const id = this.currentItemId;
    this.currentItemId = null;
    if (id) {
      this.getSimpleWhiteboardInstance().removeItemById(id, true);
    }
  }

  public getCurrentOptions(): PenItemOptions {
    return this.currentOptions;
  }

  public updateCurrentOptions(options: Partial<PenItemOptions>): void {
    this.currentOptions = {
      ...this.currentOptions,
      ...options,
    };
  }

  public override renderToolOptions(item: PenItem | null) {
    const whiteboard = this.getSimpleWhiteboardInstance();
    const i18n = whiteboard.getI18nContext();

    // Case: no item selected = new item
    if (!item) {
      const currentOptions = this.getCurrentOptions();
      return html`
        <p>${i18n.t("tool-options-size")}</p>
        <input
          class="width-100-percent"
          type="range"
          aria-label=${i18n.t("tool-options-size")}
          min="1"
          max="50"
          step="7"
          .value=${currentOptions.size}
          @input=${(e: Event) => {
            const target = e.target as HTMLInputElement;
            this.updateCurrentOptions({
              size: parseInt(target.value, 10),
            });
          }}
        />
        <p>${i18n.t("tool-options-color")}</p>
        ${this.renderColorSelect(
          i18n.t("tool-options-color"),
          STROKE_COLORS,
          currentOptions.color || "#000000",
          (color) => {
            this.updateCurrentOptions({
              color: color,
            });
          }
        )}
      `;
    }

    // Case: item selected
    const currentOptions = item.getOptions();
    const itemId = item.getId();
    return html`
      <p>${i18n.t("tool-options-size")}</p>
      <input
        class="width-100-percent"
        type="range"
        aria-label=${i18n.t("tool-options-size")}
        min="1"
        max="50"
        step="7"
        .value=${currentOptions.size}
        @input=${(e: Event) => {
          const target = e.target as HTMLInputElement;
          const value = parseInt(target.value, 10);

          this.updateCurrentOptions({
            size: value,
          });

          whiteboard.partialItemUpdateById(itemId, {
            options: { ...currentOptions, size: value },
          });
        }}
      />
      <p>${i18n.t("tool-options-color")}</p>
      ${this.renderColorSelect(
        i18n.t("tool-options-color"),
        STROKE_COLORS,
        currentOptions.color || "#000000",
        (color) => {
          this.updateCurrentOptions({
            color: color,
          });

          whiteboard.partialItemUpdateById(itemId, {
            options: { ...currentOptions, color: color },
          });
        }
      )}
      ${this.renderDeleteButton(item)}
    `;
  }

  public override onToolSelected(): void {
    super.onToolSelected();
    const whiteboard = this.getSimpleWhiteboardInstance();
    whiteboard.setCursor("crosshair");
  }

  public override onToolUnselected(): void {
    super.onToolUnselected();
    const whiteboard = this.getSimpleWhiteboardInstance();
    whiteboard.setCursor("default");
  }
}
