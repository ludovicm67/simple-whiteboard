import { html, TemplateResult } from "lit";
import type { Point } from "../../lib/types";
import { unsafeHTML } from "lit/directives/unsafe-html.js";
import { WhiteboardTool } from "../../lib/tool";
import { getIconSvg } from "../../lib/icons";
import {
  StickyItem,
  STICKY_DATA,
  DEFAULT_BACKGROUND_COLOR,
  DEFAULT_TEXT_COLOR,
} from "./item";

import "../../components/colorSelect";
import { validate } from "../../lib/validate";
import { NOTE_COLORS } from "../../lib/palette";

export const STICKY_TOOL_NAME = "sticky";

// Default size of a freshly created note, in world units.
const DEFAULT_SIZE = 180;


interface StickyToolOptions {
  backgroundColor: string;
  color: string;
  fontSize: number;
}

export class StickyTool extends WhiteboardTool<StickyItem> {
  public override validateData(data: unknown): string | null {
    return validate(data, STICKY_DATA);
  }

  private lastSelectedItemId: string | null = null;

  private currentOptions: StickyToolOptions = {
    backgroundColor: DEFAULT_BACKGROUND_COLOR,
    color: DEFAULT_TEXT_COLOR,
    fontSize: 16,
  };

  /**
   * Get the icon of the tool.
   *
   * @returns The icon of the tool.
   */
  public override getIcon(): TemplateResult | null {
    return html`${unsafeHTML(getIconSvg("StickyNote"))}`;
  }

  /**
   * Get the (unique, internal) name of the tool.
   *
   * @returns The name of the tool.
   */
  public override getName(): string {
    return STICKY_TOOL_NAME;
  }

  /** A note in the middle of the view, opened for editing. */
  public override keyboardGesture(center: Point): [Point, Point] {
    return [center, center];
  }

  public override handleDrawingStart(x: number, y: number): void {
    const whiteboard = this.getSimpleWhiteboardInstance();
    const { x: whiteboardX, y: whiteboardY } = whiteboard
      .getCoordsContext()
      .convertFromCanvas(x, y);

    const half = DEFAULT_SIZE / 2;
    const options = this.getCurrentOptions();
    const item = this.newItem({
      x1: whiteboardX - half,
      y1: whiteboardY - half,
      x2: whiteboardX + half,
      y2: whiteboardY + half,
      content: "",
      backgroundColor: options.backgroundColor,
      color: options.color,
      fontSize: options.fontSize,
    });

    whiteboard.addItem(item);
    // Switch back to the default tool and select the new note. The ordering
    // matters: `lastSelectedItemId`/editing are set after switching so the
    // tool's own `onToolUnselected` does not immediately cancel the editing.
    whiteboard.setCurrentTool(whiteboard.getDefaultToolName());
    whiteboard.setSelectedItemId(item.getId());

    this.lastSelectedItemId = item.getId();
    item.setEditing(true, whiteboard);
    // Shown clear of the options panel, which may cover it on a narrow board.
    void whiteboard.scrollItemsIntoView([item.getId()]);
  }

  public override canEditItem(_item: StickyItem): boolean {
    return true;
  }

  /**
   * Select the item and open its editor. The tool switches to the default
   * one first: switching later would close the editor straight away.
   */
  public override editItem(item: StickyItem): void {
    const whiteboard = this.getSimpleWhiteboardInstance();
    if (whiteboard.getCurrentTool() !== whiteboard.getDefaultToolName()) {
      whiteboard.setCurrentTool(whiteboard.getDefaultToolName());
    }
    whiteboard.setSelectedItemId(item.getId());
    this.lastSelectedItemId = item.getId();
    item.setEditing(true, whiteboard);
    // Shown clear of the options panel, which may cover it on a narrow board.
    void whiteboard.scrollItemsIntoView([item.getId()]);
    whiteboard.requestUpdate();
  }

  public getCurrentOptions(): StickyToolOptions {
    return this.currentOptions;
  }

  public updateCurrentOptions(options: Partial<StickyToolOptions>): void {
    this.currentOptions = {
      ...this.currentOptions,
      ...options,
    };
  }

  public override renderToolOptions(item: StickyItem | null) {
    const whiteboard = this.getSimpleWhiteboardInstance();
    const i18n = whiteboard.getI18nContext();

    // Case: no item selected = new note
    if (!item) {
      return html`
        <p>${i18n.t("tool-options-color")}</p>
        ${this.renderColorSelect(
          i18n.t("tool-options-color"),
          NOTE_COLORS,
          this.getCurrentOptions().backgroundColor,
          (color) => {
            this.updateCurrentOptions({ backgroundColor: color });
          }
        )}
      `;
    }

    // Case: note selected
    const currentOptions = item.getOptions();
    const itemId = item.getId();
    return html`
      <button
        class="button width-100-percent"
        @click=${() => this.editItem(item)}
      >
        ${i18n.t("tool-sticky-edit")}
      </button>
      <p>${i18n.t("tool-options-color")}</p>
      ${this.renderColorSelect(
        i18n.t("tool-options-color"),
        NOTE_COLORS,
        currentOptions.backgroundColor,
        (color) => {
          this.updateCurrentOptions({ backgroundColor: color });
          whiteboard.partialItemUpdateById(itemId, { backgroundColor: color });
        }
      )}
      <p>${i18n.t("tool-options-size")}</p>
      <input
        class="width-100-percent"
        type="range"
        aria-label=${i18n.t("tool-options-size")}
        min="8"
        max="48"
        step="4"
        .value=${currentOptions.fontSize}
        @input=${(e: Event) => {
          const target = e.target as HTMLInputElement;
          const value = parseInt(target.value, 10);
          this.updateCurrentOptions({ fontSize: value });
          whiteboard.partialItemUpdateById(itemId, { fontSize: value });
        }}
      />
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

    const item = this.lastSelectedItemId
      ? (whiteboard.getItemById(this.lastSelectedItemId) as StickyItem | null)
      : null;
    if (item) {
      item.setEditing(false);
      this.lastSelectedItemId = null;
      whiteboard.requestUpdate();
    }
  }
}
