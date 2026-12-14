import type { ExportedWhiteboardItem, WhiteboardItemType } from "./item";

type Exported = ExportedWhiteboardItem<WhiteboardItemType>;

/**
 * What marks copied items in the system clipboard, so that a board can tell
 * them apart from any other text.
 */
export const CLIPBOARD_FORMAT = "simple-whiteboard/items";

/** Copied items, as they travel through the system clipboard. */
export type ClipboardEntry = {
  /** Tells copies apart: pasting the same copy again shifts it further. */
  id: string;
  items: Exported[];
  /** Cut rather than copied: the first paste puts them back in place. */
  cut?: boolean;
};

/**
 * The text put in the system clipboard for copied items: JSON, so that they
 * can be pasted into a board in another tab, or another browser.
 */
export const serializeClipboard = (entry: ClipboardEntry): string =>
  JSON.stringify({
    type: CLIPBOARD_FORMAT,
    version: 1,
    id: entry.id,
    ...(entry.cut ? { cut: true } : {}),
    items: entry.items,
  });

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * The copied items in a text from the system clipboard, or `null` when it is
 * not something `serializeClipboard` wrote. Only the envelope is checked here:
 * each item's data is checked by its tool when it is pasted.
 */
export const parseClipboard = (text: string): ClipboardEntry | null => {
  const trimmed = text.trim();
  // Cheap check first: most pasted text is not JSON at all.
  if (!trimmed.startsWith("{") || !trimmed.includes(CLIPBOARD_FORMAT)) {
    return null;
  }
  let value: unknown;
  try {
    value = JSON.parse(trimmed);
  } catch {
    return null;
  }
  if (
    !isRecord(value) ||
    value.type !== CLIPBOARD_FORMAT ||
    typeof value.id !== "string" ||
    !Array.isArray(value.items)
  ) {
    return null;
  }
  const items = value.items.filter(
    (item): item is Exported =>
      isRecord(item) &&
      typeof item.type === "string" &&
      typeof item.id === "string" &&
      isRecord(item.data)
  );
  if (items.length === 0) {
    return null;
  }
  return value.cut === true
    ? { id: value.id, items, cut: true }
    : { id: value.id, items };
};
