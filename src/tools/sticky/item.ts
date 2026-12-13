import {
  ExportedWhiteboardItem,
  WhiteboardItem,
  RotatableItemType,
} from "../../lib/item";
import { BoundingRect, DrawingContext, ResizeHandle } from "../../lib/types";
import { fitPointsToBox } from "../../lib/selectionBox";
import { SimpleWhiteboard } from "../../simple-whiteboard";
import { findParentWhiteboard, openTextEditor } from "../../lib/dom";
import { roundedRectPath } from "../../lib/canvas";
import { NOTE_COLORS } from "../../lib/palette";
import { wrapText } from "../../lib/wrapText";
import { isDarkColor } from "../../lib/theme";
import {
  angle,
  coordinate,
  MAX_TEXT_LENGTH,
  number,
  object,
  optional,
  string,
  type Validator,
} from "../../lib/validate";

export const STICKY_ITEM_TYPE = "sticky";

// Visual constants, expressed in world units (they are scaled by the zoom).
const PADDING = 12;
const CORNER_RADIUS = 6;
const LINE_HEIGHT_FACTOR = 1.3;

/**
 * The shape of a sticky item's data, checked when an item comes from outside the
 * board (an import, a peer's change) before it is built.
 */
export const STICKY_DATA: Validator = object({
  rotation: optional(angle),
  x1: coordinate,
  y1: coordinate,
  x2: coordinate,
  y2: coordinate,
  content: string(MAX_TEXT_LENGTH),
  backgroundColor: optional(string()),
  color: optional(string()),
  fontSize: number(1, 1000),
});

/**
 * The colours of a note that comes without its own (both are optional in its
 * data): the sticky tool's defaults.
 */
export const DEFAULT_BACKGROUND_COLOR = NOTE_COLORS[0];
export const DEFAULT_TEXT_COLOR = "#1f2933";

/** The text colour on a dark paper, for a note with the default one. */
const LIGHT_TEXT_COLOR = "#f8fafc";

export const itemBuilder = (item: StickyItemType, id?: string) =>
  new StickyItem(item, id);

/**
 * Type for a sticky-note item.
 */
export interface StickyItemType extends RotatableItemType {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  content: string;
  backgroundColor: string;
  color: string;
  fontSize: number;
}


/**
 * Class for a sticky-note item: a colored, resizable box with editable text.
 */
export class StickyItem extends WhiteboardItem<StickyItemType> {
  private editing = false;

  private x1: number;
  private y1: number;
  private x2: number;
  private y2: number;
  private content: string;
  private backgroundColor: string;
  private color: string;
  private fontSize: number;

  private whiteboard: SimpleWhiteboard | null = null;
  /** The editor, while the note is edited. */
  private editElement: HTMLTextAreaElement | null = null;

  /** The lines last wrapped, and what they were wrapped for. */
  private wrapped: {
    content: string;
    fontSize: number;
    width: number;
    height: number;
    lines: string[];
  } | null = null;

  constructor(item: StickyItemType, id?: string) {
    super(item, id);

    this.x1 = item.x1;
    this.y1 = item.y1;
    this.x2 = item.x2;
    this.y2 = item.y2;
    this.content = item.content;
    this.backgroundColor = item.backgroundColor ?? DEFAULT_BACKGROUND_COLOR;
    this.color = item.color ?? DEFAULT_TEXT_COLOR;
    this.fontSize = item.fontSize;
  }

  public override getType(): string {
    return STICKY_ITEM_TYPE;
  }

  public override canRotate(): boolean {
    return true;
  }

  public override export(): ExportedWhiteboardItem<StickyItemType> {
    return {
      id: this.getId(),
      type: this.getType(),
      data: {
        ...this.rotationData(),
        x1: this.x1,
        y1: this.y1,
        x2: this.x2,
        y2: this.y2,
        content: this.content,
        backgroundColor: this.backgroundColor,
        color: this.color,
        fontSize: this.fontSize,
      },
    };
  }

  public override partialUpdate(item: Partial<StickyItemType>): void {
    this.applyRotation(item, false);
    this.x1 = item.x1 ?? this.x1;
    this.y1 = item.y1 ?? this.y1;
    this.x2 = item.x2 ?? this.x2;
    this.y2 = item.y2 ?? this.y2;
    this.content = item.content ?? this.content;
    this.backgroundColor = item.backgroundColor ?? this.backgroundColor;
    this.color = item.color ?? this.color;
    this.fontSize = item.fontSize ?? this.fontSize;
  }

  public override update(item: StickyItemType): void {
    this.applyRotation(item, true);
    this.x1 = item.x1;
    this.y1 = item.y1;
    this.x2 = item.x2;
    this.y2 = item.y2;
    this.content = item.content;
    this.backgroundColor = item.backgroundColor ?? DEFAULT_BACKGROUND_COLOR;
    this.color = item.color ?? DEFAULT_TEXT_COLOR;
    this.fontSize = item.fontSize;
  }

  /**
   * Draw the sticky note: the colored paper, its text, and (while editing) the
   * text-area overlay used for editing.
   */
  public override draw(context: DrawingContext): void {
    const ctx = context.canvas;
    const zoom = context.coords.getZoom();
    const box = this.getBoundingBox();
    const { x, y } = context.coords.convertToCanvas(box.x, box.y);
    const width = box.width * zoom;
    const height = box.height * zoom;

    // Make sure editing is turned off if the note is no longer selected.
    const parent = ctx.canvas.parentElement;
    if (this.whiteboard === null && parent) {
      this.whiteboard = findParentWhiteboard(parent);
    }
    if (this.whiteboard && this.whiteboard.getSelectedItemId() !== this.getId()) {
      this.setEditing(false);
    }

    // Draw the paper with a soft drop shadow.
    ctx.save();
    ctx.shadowColor = "rgba(15, 23, 42, 0.18)";
    ctx.shadowBlur = 12 * zoom;
    ctx.shadowOffsetY = 3 * zoom;
    // A colour the canvas cannot read leaves the default paper.
    ctx.fillStyle = DEFAULT_BACKGROUND_COLOR;
    ctx.fillStyle = this.backgroundColor;
    roundedRectPath(ctx, x, y, width, height, CORNER_RADIUS * zoom);
    ctx.fill();
    ctx.restore();

    // Draw the text: hidden on the board while the editor overlay shows it,
    // always drawn on another canvas (an export).
    if (!this.editing || !parent) {
      const padding = PADDING * zoom;
      const fontSize = this.fontSize * zoom;
      const lineHeight = fontSize * LINE_HEIGHT_FACTOR;

      ctx.save();
      // Clip so text never spills outside the note.
      roundedRectPath(ctx, x, y, width, height, CORNER_RADIUS * zoom);
      ctx.clip();
      ctx.fillStyle = DEFAULT_TEXT_COLOR;
      ctx.fillStyle = this.textColor();
      ctx.textBaseline = "top";
      const lines = this.wrappedLines(ctx);
      ctx.font = `${fontSize}px sans-serif`;
      lines.forEach((line, i) => {
        ctx.fillText(line, x + padding, y + padding + i * lineHeight);
      });
      ctx.restore();
    }

    if (parent && this.editing) {
      if (this.editElement) {
        this.placeEditor();
      } else {
        this.openEditor();
      }
    }
  }

  /**
   * The colour the text is drawn in: the note's own, except that the default
   * dark text turns light on a dark paper, to stay readable.
   */
  private textColor(): string {
    return this.color === DEFAULT_TEXT_COLOR &&
      isDarkColor(this.backgroundColor)
      ? LIGHT_TEXT_COLOR
      : this.color;
  }

  /**
   * The note's text, wrapped to its width in world units (so zooming does not
   * wrap it again), and kept until the text, font size or size change.
   */
  private wrappedLines(ctx: CanvasRenderingContext2D): string[] {
    const { width, height } = this.getBoundingBox();
    const cached = this.wrapped;
    if (
      cached &&
      cached.content === this.content &&
      cached.fontSize === this.fontSize &&
      cached.width === width &&
      cached.height === height
    ) {
      return cached.lines;
    }
    ctx.font = `${this.fontSize}px sans-serif`;
    const lineHeight = this.fontSize * LINE_HEIGHT_FACTOR;
    const lines = wrapText(
      (text) => ctx.measureText(text).width,
      this.content,
      width - 2 * PADDING,
      Math.ceil(Math.max(0, height - 2 * PADDING) / lineHeight) + 1
    );
    this.wrapped = {
      content: this.content,
      fontSize: this.fontSize,
      width,
      height,
      lines,
    };
    return lines;
  }

  /**
   * Open the editor and focus it, now if the board is known: otherwise once
   * the note is first drawn.
   */
  private openEditor(): void {
    const whiteboard = this.whiteboard;
    if (this.editElement || !whiteboard) {
      this.editElement?.focus({ preventScroll: true });
      return;
    }
    this.editElement = openTextEditor(
      whiteboard,
      this,
      `box-sizing:border-box;white-space:pre-wrap;overflow-wrap:break-word;line-height:${LINE_HEIGHT_FACTOR};font-family:sans-serif;transform-origin:center`,
      (content) => {
        this.content = content;
        whiteboard.partialItemUpdateById(this.getId(), { content }, true);
      }
    );
    this.placeEditor();
  }

  /**
   * Lay the editor over the note's text, at the current zoom, and label it in
   * the board's current language.
   */
  private placeEditor(): void {
    const editor = this.editElement;
    const whiteboard = this.whiteboard;
    if (!editor || !whiteboard) {
      return;
    }
    const coords = whiteboard.getCoordsContext();
    const zoom = coords.getZoom();
    const box = this.getBoundingBox();
    const { x, y } = coords.convertToCanvas(box.x, box.y);
    const padding = PADDING * zoom;
    if (editor.value !== this.content) {
      editor.value = this.content;
    }
    editor.setAttribute(
      "aria-label",
      whiteboard.getI18nContext().t("tool-sticky-edit")
    );
    Object.assign(editor.style, {
      left: `${x + padding}px`,
      top: `${y + padding}px`,
      width: `${Math.max(0, box.width * zoom - 2 * padding)}px`,
      height: `${Math.max(0, box.height * zoom - 2 * padding)}px`,
      // Turned like the note, around its centre (which is the editor's too).
      transform: this.rotation ? `rotate(${this.rotation}deg)` : "",
      fontSize: `${this.fontSize * zoom}px`,
      color: this.textColor(),
    });
  }

  public getContent(): string {
    return this.content;
  }

  public getOptions(): {
    backgroundColor: string;
    color: string;
    fontSize: number;
  } {
    return {
      backgroundColor: this.backgroundColor,
      color: this.color,
      fontSize: this.fontSize,
    };
  }

  public override getBoundingBox(): {
    x: number;
    y: number;
    width: number;
    height: number;
  } {
    const minX = Math.min(this.x1, this.x2);
    const minY = Math.min(this.y1, this.y2);
    return {
      x: minX,
      y: minY,
      width: Math.abs(this.x2 - this.x1),
      height: Math.abs(this.y2 - this.y1),
    };
  }

  public override relativeMoveOperation(
    dx: number,
    dy: number
  ): Partial<StickyItemType> | null {
    return {
      x1: this.x1 + dx,
      y1: this.y1 + dy,
      x2: this.x2 + dx,
      y2: this.y2 + dy,
    };
  }

  public override isResizable(): boolean {
    return true;
  }

  public override relativeResizeOperation(
    dx: number,
    dy: number,
    name: string
  ): Partial<StickyItemType> | null {
    switch (name) {
      case "point-1":
        return { x1: this.x1 + dx, y1: this.y1 + dy };
      case "point-2":
        return { x2: this.x2 + dx, y2: this.y2 + dy };
      default:
        return null;
    }
  }

  public override resizesAsBox(): boolean {
    return true;
  }

  public override resizeToBox(box: BoundingRect): Partial<StickyItemType> {
    return fitPointsToBox(
      { x1: this.x1, y1: this.y1, x2: this.x2, y2: this.y2 },
      box
    );
  }

  public override getResizeHandles(): ResizeHandle[] {
    return [
      { x: this.x1, y: this.y1, name: "point-1" },
      { x: this.x2, y: this.y2, name: "point-2" },
    ];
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
   * Set the editing state: the editor opens (and takes the focus) when
   * editing starts, and goes when it stops.
   *
   * @param editing The new editing state.
   * @param whiteboard The board the note is on, so the editor opens at once
   * even before the note is first drawn.
   */
  public setEditing(editing: boolean, whiteboard?: SimpleWhiteboard): void {
    this.whiteboard = whiteboard ?? this.whiteboard;
    this.editing = editing;
    if (editing) {
      this.openEditor();
    } else {
      this.onRemove();
    }
  }

  /** The editor goes with the note. */
  public override onRemove(): void {
    this.editElement?.remove();
    this.editElement = null;
  }
}
