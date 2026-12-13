import type { ExportedWhiteboardItem, WhiteboardItemType } from "./item";

/** An item as the `items-updated` event carries it: plain JSON. */
type EventItem = ExportedWhiteboardItem<WhiteboardItemType>;

/**
 * The `detail` of an `items-updated` event. `type` tells what happened, so the
 * change can be mirrored to a store or a remote peer.
 */
export type ItemsUpdatedDetail =
  | { type: "add"; item: EventItem }
  | { type: "update"; itemId: string; item: EventItem }
  | { type: "partial-update"; itemId: string; updates: Record<string, unknown> }
  | { type: "remove"; itemId: string }
  /** `itemId` and `toIndex` are set when a single item moved. */
  | { type: "reorder"; order: string[]; itemId?: string; toIndex?: number }
  | { type: "clear" };

/** The events a `<simple-whiteboard>` element dispatches. */
export interface SimpleWhiteboardEventMap {
  /** The element is initialized and ready. */
  ready: CustomEvent<{ status: "ready" }>;
  /** A tool element has registered itself. */
  "tool-registered": CustomEvent<{ name: string }>;
  /** The active tool changed. */
  "tool-updated": CustomEvent<{ type: "select"; name: string }>;
  /** The items changed. */
  "items-updated": CustomEvent<ItemsUpdatedDetail>;
  /** Undo/redo availability changed. */
  "history-changed": CustomEvent<{ canUndo: boolean; canRedo: boolean }>;
}
