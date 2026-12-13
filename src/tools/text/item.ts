import {
  ExportedWhiteboardItem,
  WhiteboardItem,
  RotatableItemType,
} from "../../lib/item";
import { BoundingRect, DrawingContext } from "../../lib/types";
import { themeColor } from "../../lib/canvas";
import { SimpleWhiteboard } from "../../simple-whiteboard";
import { findParentWhiteboard } from "../../lib/dom";
import {
  angle,
  coordinate,
  MAX_TEXT_LENGTH,
  number,
  object,
  optional,
  string,
  type Validator,
  pick,
} from "../../lib/validate";

export const TEXT_ITEM_TYPE = "text";

const TEXTAREA_EDIT_ID = "simple-whiteboard-text-tool-edit-zone";

/**
 * How many times web fonts have finished loading: a text measured before its
 * font arrived is measured again after.
 */
let fontLoads = 0;
if (typeof document !== "undefined" && document.fonts) {
  document.fonts.addEventListener("loadingdone", () => fontLoads++);
}

/** Horizontal padding kept around the measured text, in world units. */
const PADDING_X = 10;

/** Vertical padding kept around the measured text, in world units. */
const PADDING_Y = 5;

/**
 * Ratios used to approximate the text extents when no real font metrics are
 * available (no measuring context, or a browser not reporting glyph bounds).
 * They are also used as a floor, so the box never gets tighter than the em box
 * of the font, even for content without any ascender/descender.
 */
const FALLBACK_CHAR_WIDTH_RATIO = 0.6;
const FALLBACK_ASCENT_RATIO = 1;
const FALLBACK_DESCENT_RATIO = 0.25;

/**
 * The shape of a text item's data, checked when an item comes from outside the
 * board (an import, a peer's change) before it is built.
 */
export const TEXT_DATA: Validator = object({
  rotation: optional(angle),
  x: coordinate,
  y: coordinate,
  content: string(MAX_TEXT_LENGTH),
  options: object({
    fontSize: number(1, 1000),
    fontFamily: optional(string()),
    color: optional(string()),
  }),
});

export const itemBuilder = (item: TextItemType, id?: string) =>
  new TextItem(item, id);

/** The options the item keeps (see `pick`). */
const TEXT_OPTION_KEYS: (keyof TextOptions)[] = [
  "fontSize",
  "fontFamily",
  "color",
];

/**
 * The options the item keeps: only the known ones (see `pick`), with the
 * tool's defaults for the optional ones its data may lack.
 */
const textOptions = (options: TextOptions): TextOptions => ({
  ...{ fontFamily: "sans-serif", color: "#000000" },
  ...pick(options, TEXT_OPTION_KEYS),
});

/**
 * Type for text options.
 */
export type TextOptions = {
  fontSize: number;
  fontFamily: string;
  color: string;
};

/**
 * Type for a text item.
 */
export interface TextItemType extends RotatableItemType {
  x: number;
  y: number;
  content: string;
  options: TextOptions;
}

/**
 * Class for a text item.
 */
export class TextItem extends WhiteboardItem<TextItemType> {
  private editing: boolean = false;
  // The editor takes the focus once, when editing starts: not at every
  // redraw, which would pull it back from wherever the user moved it.
  private focusPending = false;

  private x: number;
  private y: number;
  private content: string;
  private options: TextOptions;

  private whiteboard: SimpleWhiteboard | null = null;

  private editElement: HTMLTextAreaElement | null = null;

  private ctx: OffscreenCanvasRenderingContext2D | null = new OffscreenCanvas(
    1,
    1
  ).getContext("2d")!;

  constructor(item: TextItemType, id?: string) {
    super(item, id);

    this.x = item.x;
    this.y = item.y;
    this.content = item.content;
    this.options = textOptions(item.options);
  }

  /**
   * Get the type of the item.
   *
   * @returns The type of the item.
   */
  public override getType(): string {
    return TEXT_ITEM_TYPE;
  }

  public override canRotate(): boolean {
    return true;
  }

  /**
   * Export the text item to a JSON object.
   *
   * @returns The exported text item.
   */
  public override export(): ExportedWhiteboardItem<TextItemType> {
    return {
      id: this.getId(),
      type: this.getType(),
      data: {
        ...this.rotationData(),
        x: this.x,
        y: this.y,
        content: this.content,
        options: this.options,
      },
    };
  }

  /**
   * Updates all properties of the item with the ones that are passed in.
   * This doesn't override other properties that are not passed in.
   *
   * @param item item with the properties to update.
   */
  public override partialUpdate(item: Partial<TextItemType>): void {
    this.applyRotation(item, false);
    this.x = item.x ?? this.x;
    this.y = item.y ?? this.y;
    this.content = item.content ?? this.content;
    this.options = item.options
      ? textOptions(item.options)
      : this.options;
  }

  /**
   * Updates all properties of the item with the ones that are passed in.
   * This overrides all properties with the ones that are passed in.
   *
   * @param item item with all the properties.
   */
  public override update(item: TextItemType): void {
    this.applyRotation(item, true);
    this.x = item.x;
    this.y = item.y;
    this.content = item.content;
    this.options = textOptions(item.options);
  }

  /**
   * Draw the text item.
   *
   * @param context The context to draw on.
   */
  public override draw(context: DrawingContext): void {
    const parentOfCanvasElement = context.canvas.canvas.parentElement;
    const whiteboard =
      this.whiteboard === null
        ? parentOfCanvasElement
          ? findParentWhiteboard(parentOfCanvasElement)
          : null
        : this.whiteboard;

    this.whiteboard = whiteboard;
    const selectedItemId = whiteboard?.getSelectedItemId();
    if (selectedItemId !== this.getId()) {
      this.setEditing(false);
    }

    // Convert the coordinates to canvas coordinates
    const { x, y } = context.coords.convertToCanvas(this.x, this.y);

    // Handle zoom
    const zoom = context.coords.getZoom();
    const optionsOverride: Partial<TextOptions> = {};
    if (this.options.fontSize) {
      optionsOverride.fontSize = this.options.fontSize * zoom;
    }

    // Draw the item on the canvas: on the board, not while its editor shows
    // it; always on another canvas (an export).
    if (!this.editing || !parentOfCanvasElement) {
      context.canvas.font = `${this.options.fontSize * zoom}px ${
        this.options.fontFamily
      }`;
      context.canvas.fillStyle = themeColor(
        context,
        this.options.color || "#000000"
      );
      this.content.split("\n").forEach((line, i) => {
        context.canvas.fillText(
          line,
          x,
          y + (i + 1) * this.options.fontSize * zoom
        );
      });
    }

    if (parentOfCanvasElement) {
      // Check if there is an existing textarea an create it if not
      let textareaElement = this.editElement;
      if (!textareaElement) {
        textareaElement = document.createElement("textarea");
        textareaElement.id = TEXTAREA_EDIT_ID;
        // No more than an item may hold (peers and undo would refuse it).
        textareaElement.maxLength = MAX_TEXT_LENGTH;
        textareaElement.setAttribute(
          "aria-label",
          whiteboard?.getI18nContext().t("tool-text-edit") ?? "Edit your text"
        );
        parentOfCanvasElement.appendChild(textareaElement);
        this.editElement = textareaElement;

        const resizeTextareaToFitText = () => {
          if (!textareaElement) {
            return;
          }
          const { width, height } = this.getBoundingBox() ?? {
            width: 0,
            height: 0,
          };
          textareaElement.style.width = `${width + 10}px`;
          textareaElement.style.height = `${height + 10}px`;
        };
        const inputAction = (event: Event) => {
          const target = event.target as HTMLTextAreaElement;
          this.content = target.value;

          // Propagate the change to the whiteboard
          whiteboard?.partialItemUpdateById(
            this.getId(),
            {
              content: this.content,
            },
            true
          );

          resizeTextareaToFitText();
        };
        textareaElement.addEventListener("input", inputAction);
        textareaElement.addEventListener("focus", inputAction);
        // Escape ends editing, and gives the focus back to the board with
        // the text still selected.
        textareaElement.addEventListener("keydown", (event) => {
          // Tab moves on, out of the board: the editing ends (and a text left
          // empty goes), as the focus will not come back to it.
          if (event.key === "Tab") {
            this.setEditing(false);
            whiteboard?.draw();
            return;
          }
          if (event.key !== "Escape") {
            return;
          }
          event.preventDefault();
          event.stopPropagation();
          this.setEditing(false);
          whiteboard?.getCanvasElement()?.focus();
          whiteboard?.draw();
        });
        resizeTextareaToFitText();
      }
      textareaElement.value = this.getContent();
      textareaElement.style.position = "absolute";
      textareaElement.style.left = `${x}px`;
      textareaElement.style.top = `${y}px`;
      // Turned like the text, around the centre of its box.
      const box = this.getBoundingBox();
      textareaElement.style.transformOrigin = box
        ? `${(box.x + box.width / 2 - this.x) * zoom}px ${
            (box.y + box.height / 2 - this.y) * zoom
          }px`
        : "0 0";
      textareaElement.style.transform = this.rotation
        ? `rotate(${this.rotation}deg)`
        : "";
      textareaElement.style.outline = "none";
      textareaElement.style.resize = "none";
      textareaElement.style.margin = "0";
      textareaElement.style.padding = "0";
      textareaElement.style.lineHeight = "1";
      textareaElement.style.fontSize = `${this.options.fontSize * zoom}px`;
      textareaElement.style.fontFamily = this.options.fontFamily;
      textareaElement.style.color = themeColor(context, this.options.color);
      textareaElement.style.background = "transparent";
      textareaElement.style.border = "none";
      textareaElement.style.overflow = "hidden";

      // We are in editing mode, so we need to show the textarea
      if (this.editing) {
        textareaElement.style.display = "block";
        if (this.focusPending) {
          this.focusPending = false;
          textareaElement.focus({ preventScroll: true });
        }
      } else {
        textareaElement.style.display = "none";
      }
    }
  }

  /**
   * Get the item's options.
   */
  public getOptions(): TextOptions {
    return this.options;
  }

  /**
   * Set the item's options.
   *
   * @param options The new options.
   */
  public setOptions(options: TextOptions): void {
    this.options = options;
  }

  /**
   * Update the item's options.
   */
  public updateOptions(options: Partial<TextOptions>): void {
    this.options = {
      ...this.options,
      ...options,
    };
  }

  /**
   * Get text content.
   */
  public getContent(): string {
    return this.content;
  }

  /** The text last measured, and its measurements. */
  private measured: {
    content: string;
    fontSize: number;
    fontFamily: string;
    fontLoads: number;
    lines: number;
    textWidth: number;
    ascent: number;
    descent: number;
  } | null = null;

  /**
   * The extent of the text's lines, measured once and kept until the text or
   * its font changes: the box is asked for on every frame and every pointer
   * move.
   */
  private measure(): {
    lines: number;
    textWidth: number;
    ascent: number;
    descent: number;
  } {
    const { fontSize, fontFamily } = this.options;
    const cached = this.measured;
    if (
      cached &&
      cached.content === this.content &&
      cached.fontSize === fontSize &&
      cached.fontFamily === fontFamily &&
      cached.fontLoads === fontLoads
    ) {
      return cached;
    }
    this.measured = {
      content: this.content,
      fontSize,
      fontFamily,
      fontLoads,
      ...this.measureAt(fontSize),
    };
    return this.measured;
  }

  /** The extent of the text's lines at a font size, measured now. */
  private measureAt(fontSize: number): {
    lines: number;
    textWidth: number;
    ascent: number;
    descent: number;
  } {
    const { fontFamily } = this.options;
    const lines = this.content.split("\n");
    let textWidth = 0;
    let ascent = fontSize * FALLBACK_ASCENT_RATIO;
    let descent = fontSize * FALLBACK_DESCENT_RATIO;

    const ctx = this.ctx;
    if (ctx) {
      ctx.font = `${fontSize}px ${fontFamily}`;
      lines.forEach((line) => {
        const metrics = ctx.measureText(line);
        // `width` is the advance width: glyphs overflowing it (italics, script
        // fonts, …) are only covered by the actual ink bounds.
        textWidth = Math.max(
          textWidth,
          metrics.width || 0,
          metrics.actualBoundingBoxRight || 0
        );
        ascent = Math.max(ascent, metrics.actualBoundingBoxAscent || 0);
        descent = Math.max(descent, metrics.actualBoundingBoxDescent || 0);
      });
    } else {
      textWidth = lines.reduce(
        (maxWidth, line) =>
          Math.max(maxWidth, line.length * fontSize * FALLBACK_CHAR_WIDTH_RATIO),
        0
      );
    }
    return { lines: lines.length, textWidth, ascent, descent };
  }

  /**
   * Get the bounding box of the item.
   *
   * The lines are drawn on successive baselines, the first one at
   * `y + fontSize`. The box is therefore derived from the real glyph extents
   * around those baselines (when the browser reports them), so that tall
   * accents and descenders — which grow with the font size — stay inside it.
   */
  public override getBoundingBox(): {
    x: number;
    y: number;
    width: number;
    height: number;
  } | null {
    const { fontSize } = this.options;
    const { lines, textWidth, ascent, descent } = this.measure();
    const firstBaseline = this.y + fontSize;
    const lastBaseline = this.y + lines * fontSize;

    const top = firstBaseline - ascent - PADDING_Y;
    const bottom = lastBaseline + descent + PADDING_Y;

    return {
      x: this.x - PADDING_X,
      y: top,
      width: textWidth + PADDING_X * 2,
      height: bottom - top,
    };
  }

  public override isResizable(): boolean {
    return true;
  }

  public override resizesAsBox(): boolean {
    return true;
  }

  public override keepsAspectRatio(): boolean {
    return true;
  }

  /**
   * Scale the text to the new box: its font size follows the height of the
   * box (without the fixed padding around the glyphs), and it moves with the
   * box.
   */
  public override resizeToBox(box: BoundingRect): Partial<TextItemType> | null {
    const current = this.getBoundingBox();
    if (!current) {
      return null;
    }
    const contentHeight = current.height - 2 * PADDING_Y;
    if (contentHeight <= 0) {
      return null;
    }
    const scale = Math.max(0, box.height - 2 * PADDING_Y) / contentHeight;
    const fontSize = Math.min(1000, Math.max(1, this.options.fontSize * scale));
    // The padding stays the same, so the text is not quite as wide as the box
    // asked for: keep in place the side that did not move (resizing from the
    // other one), or else the middle (resizing from the top or bottom).
    const width = this.measureAt(fontSize).textWidth + 2 * PADDING_X;
    const right = box.x + box.width;
    const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
    const left = near(box.x, current.x)
      ? box.x
      : near(right, current.x + current.width)
        ? right - width
        : box.x + (box.width - width) / 2;
    return {
      x: left + PADDING_X,
      y: box.y + PADDING_Y + (this.y - (current.y + PADDING_Y)) * scale,
      options: { ...this.options, fontSize },
    };
  }

  /**
   * Return the relative move operation of the item.
   * The operation is the partial update that needs to be done to move the item.
   *
   * @param dx The amount to move in the x ditextion.
   * @param dy The amount to move in the y ditextion.
   *
   * @returns the partial update to perform if the item can be moved, `null` otherwise.
   */
  public override relativeMoveOperation(
    dx: number,
    dy: number
  ): Partial<TextItemType> | null {
    return {
      x: this.x + dx,
      y: this.y + dy,
    };
  }

  /**
   * Not while its editor is open, even when it has lost the focus (after a
   * click on the item's edge or handles): Backspace is then meant for the
   * text, not for the whole item.
   */
  public override isRemovableWithBackspace(): boolean {
    return !this.editing;
  }

  /**
   * Set the editing state of the item.
   *
   * @param editing The new editing state.
   */
  public setEditing(editing: boolean): void {
    const stopped = this.editing && !editing;
    this.editing = editing;
    // Once the current redraw (which may be what ended the editing) is over:
    // left empty, there is no text to keep; otherwise what was typed is one
    // undo step (a drag that ended the editing records it when it ends).
    if (stopped && this.whiteboard) {
      const whiteboard = this.whiteboard;
      queueMicrotask(() => {
        if (whiteboard.getItemById(this.getId()) !== this || this.editing) {
          return;
        }
        if (this.content.trim() === "") {
          whiteboard.discardItem(this.getId());
          const i18n = whiteboard.getI18nContext();
          whiteboard.announce(
            i18n.t("whiteboard-removed", { name: i18n.itemLabel(this.getType()) })
          );
        } else if (!whiteboard.isInteracting()) {
          whiteboard.commitHistory();
        }
      });
    }
    // Focused now if the editor exists, otherwise once it is drawn.
    this.focusPending = editing;
    if (this.editElement) {
      this.editElement.style.display = editing ? "block" : "none";
      if (editing) {
        this.focusPending = false;
        this.editElement.focus({ preventScroll: true });
      }
    }
  }

  public override onRemove(): void {
    if (this.editElement) {
      this.editElement.remove();
      this.editElement = null;
    }
  }
}
