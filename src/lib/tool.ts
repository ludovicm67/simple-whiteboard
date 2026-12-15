import { html, TemplateResult } from "lit";
import { unsafeHTML } from "lit/directives/unsafe-html.js";
import { styleMap } from "lit/directives/style-map.js";
import { colorName, isHexColor } from "./palette";
import { getIconSvg } from "./icons";
import { SimpleWhiteboard } from "../simple-whiteboard";
import {
  ExportedWhiteboardItem,
  WhiteboardItem,
  WhiteboardItemType,
} from "./item";
import { DrawingContext, Point } from "./types";

export type WhiteboardToolBuilder<
  ToolType extends WhiteboardTool<WhiteboardItem<WhiteboardItemType>>
> = (simpleWhiteboardInstance: SimpleWhiteboard) => ToolType;

export interface WhiteboardToolInterface<
  ItemType extends WhiteboardItem<WhiteboardItemType>
> {
  getSimpleWhiteboardInstance(): SimpleWhiteboard;
  getIcon: () => TemplateResult | null;
  getName: () => string;
  validateData(data: unknown): string | null;
  import(item: ExportedWhiteboardItem<WhiteboardItemType>): ItemType;
  renderToolOptions(_item: ItemType | null): TemplateResult | null;
  drawOverlay(_context: DrawingContext): void;

  handleMouseMove(e: MouseEvent): void;

  handleDrawingStart(x: number, y: number): void;
  handleDrawingMove(x: number, y: number): void;
  handleDrawingEnd(): void;

  onToolSelected(): void;
}

export abstract class WhiteboardTool<
  ItemType extends WhiteboardItem<WhiteboardItemType>
> implements WhiteboardToolInterface<ItemType>
{
  private simpleWhiteboardInstance: SimpleWhiteboard;
  protected newItem: (item: WhiteboardItemType, id?: string) => ItemType;

  constructor(
    simpleWhiteboardInstance: SimpleWhiteboard,
    itemBuilder: (item: any, id?: string) => ItemType
  ) {
    this.simpleWhiteboardInstance = simpleWhiteboardInstance;
    this.newItem = itemBuilder;
  }

  /**
   * Get the `SimpleWhiteboard` instance.
   *
   * @returns The current `SimpleWhiteboard` instance.
   */
  public getSimpleWhiteboardInstance(): SimpleWhiteboard {
    return this.simpleWhiteboardInstance;
  }

  /**
   * Get the icon of the tool.
   * Return `null` if the tool does not have an icon.
   *
   * @returns The icon of the tool.
   */
  public getIcon(): TemplateResult | null {
    return null;
  }

  /**
   * Whether the tool's button runs a one-off action (like clearing the board)
   * rather than switching to a mode: it is then not announced as a toggle,
   * and never becomes the active tool. Its `onToolSelected()` runs, and the
   * active tool stays as it was.
   *
   * @returns `false` by default.
   */
  public isAction(): boolean {
    return false;
  }

  /**
   * How Enter draws with this tool from the keyboard: the points (in CSS
   * pixels of the canvas) where the equivalent drag would press and release,
   * around the middle of the view. A click (no drag) also draws that way,
   * from the point clicked, with the shape tools. The board replays that drag, so the item is made, and
   * selected or edited, just as with a pointer. `null` (the default) when the
   * tool does not draw with a single drag (freehand drawing, the eraser) or
   * does not draw at all.
   *
   * @param _center The middle of the part of the view the panels leave
   * uncovered, in CSS pixels of the canvas.
   * @returns The press and release points, or `null`.
   */
  public keyboardGesture(_center: Point): [Point, Point] | null {
    return null;
  }

  /**
   * Whether the tool draws freehand from the keyboard: Enter presses the
   * pointer down in the middle of the view, the arrow keys move it (and the
   * board replays each step as a pointer move), and Enter or Space releases
   * it; Escape takes the stroke back. For tools that draw along a path,
   * which a single drag (see `keyboardGesture()`) cannot describe. `false` by
   * default.
   */
  public keyboardStroke(): boolean {
    return false;
  }

  /**
   * Get the name of the tool.
   * It's the name that will be used to identify the tool internally.
   * It should be unique, and it is also the type of the items the tool
   * draws. By default, the class name in lowercase: override it, as
   * minifiers rename classes.
   *
   * @returns The name of the tool.
   */
  public getName(): string {
    return this.constructor.name.toLowerCase();
  }

  /**
   * Check the data of an item that comes from outside the board (an import, a
   * peer's change) before it is built. The default accepts anything: a tool
   * describes its items' data by overriding it.
   *
   * @param _data The item's `data`.
   * @returns What is wrong with the data, or `null` when it is valid.
   */
  public validateData(_data: unknown): string | null {
    return null;
  }

  /**
   * Import the item from a JSON object.
   *
   * @param item The exported item.
   * @returns The imported item.
   */
  public import(item: ExportedWhiteboardItem<WhiteboardItemType>): ItemType {
    return this.newItem(item.data, item.id);
  }

  /**
   * Render the button that deletes the selected item, shared by every tool's
   * options panel so it looks and behaves the same everywhere.
   *
   * @param item The selected item.
   */
  protected renderDeleteButton(
    item: WhiteboardItem<WhiteboardItemType>
  ): TemplateResult {
    const whiteboard = this.getSimpleWhiteboardInstance();
    const i18n = whiteboard.getI18nContext();
    return html`<button
      class="button button-delete width-100-percent"
      @click=${() => {
        whiteboard.removeItemById(item.getId(), true);
        whiteboard.announce(
          i18n.t("whiteboard-removed", { name: i18n.itemDescription(item) })
        );
        // The button goes with the item: the focus stays on the board.
        whiteboard.getCanvasElement()?.focus({ preventScroll: true });
      }}
    >
      ${unsafeHTML(getIconSvg("Trash2"))}
      <span>${whiteboard.getI18nContext().t("tool-options-delete")}</span>
    </button>`;
  }

  /**
   * Render a labelled group of colour swatches, followed by a custom colour
   * picker.
   *
   * The swatches are radio buttons, so they are announced as one named group
   * ("Stroke: Red, selected, 2 of 6") and can be reached and chosen with the
   * keyboard alone. The picker is a native colour input next to the group:
   * while the colour in use is none of the presets, it shows that colour and
   * is ringed as the current choice.
   *
   * @param label Name of the group, e.g. the "Stroke" or "Fill" heading.
   * @param colors The colours to offer.
   * @param currentColor The colour currently in use.
   * @param clickCallback Called with the colour the user picked.
   */
  protected renderColorSelect(
    label: string,
    colors: string[],
    currentColor: string,
    clickCallback: (color: string) => void
  ): TemplateResult {
    const whiteboard = this.getSimpleWhiteboardInstance();
    const pick = (color: string) => {
      clickCallback(color);
      whiteboard.requestUpdate();
    };
    // An item from elsewhere may have no colour at all.
    const current = String(currentColor ?? "").toLowerCase();
    const isPreset = colors.some((color) => color.toLowerCase() === current);
    // Only a hex colour is shown in the picker (a colour from a peer is any
    // string, and a colour input only takes hex anyway).
    const custom = !isPreset && isHexColor(current) ? current : null;
    const i18n = whiteboard.getI18nContext();
    const customLabel = i18n.t("tool-options-custom-color");

    // One tab stop for the group, on the chosen colour (or the first one);
    // the arrow keys move to the others, choosing them, like radio buttons.
    const chosen = colors.findIndex((color) => color.toLowerCase() === current);
    const tabbable = Math.max(0, chosen);
    const onKeyDown = (e: KeyboardEvent) => {
      const swatches = [
        ...(e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>(
          "simple-whiteboard-color-select"
        ),
      ];
      const from = swatches.findIndex((swatch) =>
        e.composedPath().includes(swatch)
      );
      const step: Record<string, number> = {
        ArrowRight: 1,
        ArrowDown: 1,
        ArrowLeft: -1,
        ArrowUp: -1,
      };
      let to: number | null = null;
      if (e.key in step) {
        to = (from + step[e.key] + swatches.length) % swatches.length;
      } else if (e.key === "Home") {
        to = 0;
      } else if (e.key === "End") {
        to = swatches.length - 1;
      }
      if (from < 0 || to === null) {
        return;
      }
      e.preventDefault();
      // The board's own arrow keys (nudging the selection) stay out of it.
      e.stopPropagation();
      pick(colors[to]);
      void whiteboard.updateComplete.then(() => swatches[to!].focus());
    };

    // The picker is named by its title alone (an `aria-label` too would
    // make the title a repeated description), and holds the colour in use
    // when it can (not black for every preset); a colour input cannot be
    // empty, so "no fill" still leaves it black.
    return html`<div class="color-row">
      <div role="radiogroup" aria-label=${label} @keydown=${onKeyDown}>
        ${colors.map(
          (color, index) => html`<simple-whiteboard-color-select
            color=${color}
            label=${colorName(color, (key) => i18n.t(key))}
            .tabbable=${index === tabbable}
            .selected=${current === color.toLowerCase()}
            @color-click=${(e: CustomEvent) => pick(e.detail.color)}
          ></simple-whiteboard-color-select>`
        )}
      </div>
      <input
        type="color"
        class=${custom ? "color-custom color-custom--active" : "color-custom"}
        style=${styleMap(custom ? { "--custom-color": custom } : {})}
        title=${`${label}: ${customLabel}`}
        .value=${custom ?? (isHexColor(current) ? current : "#000000")}
        @input=${(e: Event) => pick((e.target as HTMLInputElement).value)}
      />
    </div>`;
  }

  /**
   * Render the tool options.
   * This method should be implemented in the tool class if needed.
   * The tool options are the settings that the user can change for the tool.
   * It should return a template result with the options or `null` if not needed.
   * The `item` parameter is the selected item on the canvas ; it can be `null` if no item is selected, in that case you can assume it's for a new item.
   *
   * @param _item The selected item on the canvas or `null` if no item is selected.
   * @returns The template result with the tool options or `null` if not needed.
   */
  public renderToolOptions(_item: ItemType | null): TemplateResult | null {
    return null;
  }

  /**
   * Draw a transient overlay on top of the items on the canvas.
   * This is called on every render, but only for the tool that is currently
   * selected. It is meant for non-persistent visual helpers that follow the
   * interaction (e.g. the eraser cursor circle) and are never part of the
   * exported items. Does nothing by default.
   *
   * @param _context The drawing context.
   */
  public drawOverlay(_context: DrawingContext): void {
    // Implement this method in the tool class if needed.
  }

  /**
   * Called when a pointer (mouse, stylus or finger) is pressed on the canvas,
   * starting a drawing or a drag. Does nothing by default.
   *
   * @param _x The x coordinate of the pointer, in CSS pixels of the canvas.
   * @param _y The y coordinate of the pointer, in CSS pixels of the canvas.
   */
  public handleDrawingStart(_x: number, _y: number): void {
    // Implement this method in the tool class if needed.
  }

  /**
   * Whether an item's data holds nothing worth keeping, such as a text
   * without characters. Undo and redo never bring back an item in such a
   * state (see `discardItem()`). False by default.
   *
   * @param _data The data of one of the tool's items, as exported.
   */
  public isBlankData(_data: unknown): boolean {
    return false;
  }

  /**
   * Whether the tool can edit the content of one of its items (e.g. the
   * words of a text), with `editItem()`. False by default.
   *
   * @param _item The item to edit.
   */
  public canEditItem(_item: ItemType): boolean {
    return false;
  }

  /**
   * Start editing the content of one of the tool's items: what the context
   * menu's "Edit text" entry and a double-click do. Does nothing by default.
   *
   * @param _item The item to edit.
   */
  public editItem(_item: ItemType): void {
    // Implement this method in the tool class if needed.
  }

  /**
   * Add files pasted from outside the board (e.g. a picture copied in
   * another app). The board asks its tools in turn, and stops at the first
   * one that takes them. Takes nothing by default.
   *
   * @param _files The pasted files.
   * @param _at Where to centre what is added, in world coordinates; the
   * middle of the visible part of the board when not given.
   * @returns Whether the tool took the files.
   */
  public pasteFiles(_files: File[], _at?: Point): boolean {
    return false;
  }

  /**
   * Add text pasted from outside the board. The board asks its tools in
   * turn, and stops at the first one that takes it. Takes nothing by
   * default.
   *
   * @param _text The pasted text.
   * @param _at Where to centre what is added, in world coordinates; the
   * middle of the visible part of the board when not given.
   * @returns Whether the tool took the text.
   */
  public pasteText(_text: string, _at?: Point): boolean {
    return false;
  }

  /**
   * Called when the main mouse button (or a stylus) is pressed on the canvas,
   * just before `handleDrawingStart`: gives access to the event itself (e.g.
   * to know whether a modifier key is held). The other buttons, touch input
   * and a press while picking an area to export do not call it. Does nothing
   * by default.
   *
   * @param _e The mouse event.
   */
  public handleMouseDown(_e: MouseEvent): void {
    // Implement this method in the tool class if needed.
  }

  /**
   * Called when the mouse (or a stylus) moves over the canvas, with the event
   * itself: while hovering and during a drag, just after `handleDrawingMove`.
   * Touch input, panning with the middle button and picking an area to export
   * do not call it. Does nothing by default.
   *
   * @param _e The mouse event.
   */
  public handleMouseMove(_e: MouseEvent): void {
    // Implement this method in the tool class if needed.
  }

  /**
   * Called on every pointer move over the canvas, pressed or not (the
   * pointer tool shows what is under it this way): between
   * `handleDrawingStart` and `handleDrawingEnd` it is a drag, so a tool keeps
   * its own "pressed" state. A drag stays with the tool it started with, to
   * its end. Does nothing by default.
   *
   * @param _x The x coordinate of the pointer, in CSS pixels of the canvas.
   * @param _y The y coordinate of the pointer, in CSS pixels of the canvas.
   */
  public handleDrawingMove(_x: number, _y: number): void {
    // Implement this method in the tool class if needed.
  }

  /**
   * Called when the pointer that started the drawing is released, ending it.
   * Does nothing by default.
   */
  public handleDrawingEnd(): void {
    // Implement this method in the tool class if needed.
  }

  /**
   * Called instead of `handleDrawingEnd()` when the gesture turns out not to
   * be a drawing: a second finger touching the board makes it a pinch to
   * pan and zoom, a long press opens the context menu (with the selection
   * and move tools, which draw nothing on a press), or Escape takes it
   * back. Called on the tool the gesture started with, which is
   * chosen again afterwards. By default it ends the drawing like a release
   * would; a tool can reset what it keeps of the drawing instead. Whatever
   * the gesture changed on the board (items added, moved or erased) is then
   * put back as it was, without an undo step.
   */
  public handleDrawingCancel(): void {
    this.handleDrawingEnd();
  }

  /**
   * Called when the tool is selected.
   * This method should be implemented in the tool class if needed.
   */
  public onToolSelected(): void {
    // Implement this method in the tool class if needed.
  }

  /**
   * Called when the tool is unselected. By default it clears the selection:
   * an override that keeps that calls `super.onToolUnselected()`.
   */
  public onToolUnselected(): void {
    const simpleWhiteboard = this.getSimpleWhiteboardInstance();
    simpleWhiteboard.setSelectedItemId(null);
  }
}
