import { SimpleWhiteboard } from "./simple-whiteboard";
import { CircleElement } from "./tools/circle/element";
import { ClearElement } from "./tools/clear/element";
import { DefaultTools } from "./tools/defaults";
import { LineElement } from "./tools/line/element";
import { ArrowElement } from "./tools/arrow/element";
import { MoveElement } from "./tools/move/element";
import { PenElement } from "./tools/pen/element";
import { TextElement } from "./tools/text/element";
import { StickyElement } from "./tools/sticky/element";
import { PictureElement } from "./tools/picture/element";
import { PointerElement } from "./tools/pointer/element";
import { RectElement } from "./tools/rect/element";
import { EraserElement } from "./tools/eraser/element";

import * as ToolLib from "./lib/tool";
import * as ElementLib from "./lib/element";
import * as ItemLib from "./lib/item";
import type { SimpleWhiteboardEventMap } from "./lib/events";

declare global {
  interface HTMLElementTagNameMap {
    "simple-whiteboard": SimpleWhiteboard;
    "simple-whiteboard--tool-defaults": DefaultTools;
    "simple-whiteboard--tool-circle": CircleElement;
    "simple-whiteboard--tool-clear": ClearElement;
    "simple-whiteboard--tool-line": LineElement;
    "simple-whiteboard--tool-arrow": ArrowElement;
    "simple-whiteboard--tool-move": MoveElement;
    "simple-whiteboard--tool-pen": PenElement;
    "simple-whiteboard--tool-text": TextElement;
    "simple-whiteboard--tool-sticky": StickyElement;
    "simple-whiteboard--tool-picture": PictureElement;
    "simple-whiteboard--tool-pointer": PointerElement;
    "simple-whiteboard--tool-rect": RectElement;
    "simple-whiteboard--tool-eraser": EraserElement;
  }
  // Types the board's events for `addEventListener` and `removeEventListener`.
  interface HTMLElementEventMap extends SimpleWhiteboardEventMap {}
}

export {
  SimpleWhiteboard,
  DefaultTools,
  CircleElement,
  ClearElement,
  LineElement,
  ArrowElement,
  MoveElement,
  PenElement,
  TextElement,
  StickyElement,
  PictureElement,
  PointerElement,
  RectElement,
  EraserElement,
  ToolLib,
  ElementLib,
  ItemLib,
};
// Types that custom tools and items use in their signatures, available from
// the package root (the `exports` map keeps `dist/` internals private).
export type {
  BoundingRect,
  DrawingContext,
  Point,
  ResizeHandle,
  RoughCanvas,
  RoughCanvasOptions,
} from "./lib/types";
export type { CoordsContext } from "./lib/coords";
export type { Placement } from "./lib/arrange";
// Types used by the board's own methods, options and events.
export type { Theme } from "./lib/theme";
export type { CanvasPngExportOptions } from "./lib/canvasExport";
export type { ConfirmOptions } from "./controllers/confirm";
export type { I18nContext } from "./lib/locales";
export type { ViewRect } from "./lib/clearArea";
export type { ItemInput } from "./controllers/items";
export type { PictureTool } from "./tools/picture/tool";
export type {
  ItemsUpdatedDetail,
  SimpleWhiteboardEventMap,
} from "./lib/events";
export default SimpleWhiteboard;
