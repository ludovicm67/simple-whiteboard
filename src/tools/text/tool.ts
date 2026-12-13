import { html, TemplateResult } from "lit";
import { unsafeHTML } from "lit/directives/unsafe-html.js";
import { WhiteboardTool } from "../../lib/tool";
import { getIconSvg } from "../../lib/icons";
import { TextItem, TextOptions, TEXT_DATA } from "./item";

import "../../components/colorSelect";
import { STROKE_COLORS } from "../../lib/palette";
import { validate, MAX_TEXT_LENGTH } from "../../lib/validate";
import type { Point } from "../../lib/types";

export const TEXT_TOOL_NAME = "text";

export class TextTool extends WhiteboardTool<TextItem> {
  public override validateData(data: unknown): string | null {
    return validate(data, TEXT_DATA);
  }

  /** A text without characters (only spaces or line breaks) is blank. */
  public override isBlankData(data: unknown): boolean {
    const content = (data as { content?: unknown } | null)?.content;
    return typeof content === "string" && content.trim() === "";
  }

  private lastSelectedItemId: string | null = null;

  private currentOptions: TextOptions = {
    fontSize: 16,
    fontFamily: "sans-serif",
    color: "#000000",
  };

  /**
   * Get the icon of the tool.
   * Return `null` if the tool does not have an icon.
   *
   * @returns The icon of the tool.
   */
  public override getIcon(): TemplateResult | null {
    return html`${unsafeHTML(getIconSvg("Type"))}`;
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
    return TEXT_TOOL_NAME;
  }

  /** A text in the middle of the view, opened for editing. */
  public override keyboardGesture(center: Point): [Point, Point] {
    return [center, center];
  }

  public override handleDrawingStart(x: number, y: number): void {
    const whiteboard = this.getSimpleWhiteboardInstance();
    const { x: whiteboardX, y: whiteboardY } = whiteboard
      .getCoordsContext()
      .convertFromCanvas(x, y);

    const item = this.newItem({
      x: whiteboardX,
      y: whiteboardY,
      content: "",
      options: {
        ...this.getCurrentOptions(),
      },
    });
    whiteboard.addItem(item);
    whiteboard.setCurrentTool(whiteboard.getDefaultToolName());
    whiteboard.setSelectedItemId(item.getId());

    this.lastSelectedItemId = item.getId();
    item.setEditing(true, whiteboard);
    // Shown clear of the options panel, which may cover it on a narrow board.
    void whiteboard.scrollItemsIntoView([item.getId()]);
  }

  public override canEditItem(_item: TextItem): boolean {
    return true;
  }

  /**
   * Select the item and open its editor. The tool switches to the default
   * one first: switching later would close the editor straight away.
   */
  public override editItem(item: TextItem): void {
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

  /**
   * Pasted text becomes a text item with the current options, centred where
   * asked, and selected.
   */
  public override pasteText(text: string, at?: Point): boolean {
    const content = text.replace(/\r\n?/g, "\n").slice(0, MAX_TEXT_LENGTH);
    if (content.trim() === "") {
      return false;
    }
    const whiteboard = this.getSimpleWhiteboardInstance();
    const size = whiteboard.getViewSize();
    const view = whiteboard
      .getCoordsContext()
      .getVisibleWorldRect(size.width, size.height);
    const center = at ?? {
      x: view.x + view.width / 2,
      y: view.y + view.height / 2,
    };

    const item = this.newItem({
      x: center.x,
      y: center.y,
      content,
      options: { ...this.getCurrentOptions() },
    });
    // Moved so that its middle, once measured, is on the centre.
    const box = item.getBoundingBox();
    if (box) {
      const update = item.relativeMoveOperation(
        center.x - (box.x + box.width / 2),
        center.y - (box.y + box.height / 2)
      );
      if (update) {
        item.partialUpdate(update);
      }
    }
    if (whiteboard.getCurrentTool() !== whiteboard.getDefaultToolName()) {
      whiteboard.setCurrentTool(whiteboard.getDefaultToolName());
    }
    whiteboard.addItem(item);
    whiteboard.setSelectedItemId(item.getId());
    return true;
  }

  public getCurrentOptions(): TextOptions {
    return this.currentOptions;
  }

  public updateCurrentOptions(options: Partial<TextOptions>): void {
    this.currentOptions = {
      ...this.currentOptions,
      ...options,
    };
  }

  public override renderToolOptions(item: TextItem | null) {
    const whiteboard = this.getSimpleWhiteboardInstance();
    const i18n = whiteboard.getI18nContext();

    // Case: no item selected = new item
    if (!item) {
      return html`<p>${i18n.t("tool-text-no-item-selected")}</p>`;
    }

    // Case: item selected
    const currentOptions = item.getOptions();
    const itemId = item.getId();
    return html`
      <p>${i18n.t("tool-text-edit")}</p>
      <button
        class="button width-100-percent"
        @click=${() => this.editItem(item)}
      >
        ${i18n.t("tool-text-edit")}
      </button>
      <p>${i18n.t("tool-options-size")}</p>
      <input
        class="width-100-percent"
        type="range"
        aria-label=${i18n.t("tool-options-size")}
        min="8"
        max="240"
        step="8"
        .value=${currentOptions.fontSize}
        @input=${(e: Event) => {
          const target = e.target as HTMLInputElement;
          const value = parseInt(target.value, 10);

          this.updateCurrentOptions({
            fontSize: value,
          });

          whiteboard.partialItemUpdateById(itemId, {
            options: { ...currentOptions, fontSize: value },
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
            color,
          });

          whiteboard.partialItemUpdateById(itemId, {
            options: { ...currentOptions, color },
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
    const item = (
      this.lastSelectedItemId
        ? whiteboard.getItemById(this.lastSelectedItemId)
        : null
    ) as TextItem | null;
    if (item) {
      item.setEditing(false);
      this.lastSelectedItemId = null;
      this.getSimpleWhiteboardInstance().requestUpdate();
    }
  }
}
