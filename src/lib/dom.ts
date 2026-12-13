import type { SimpleWhiteboard } from "../simple-whiteboard";

/**
 * Walk up the DOM tree from a given node — crossing shadow-root boundaries — to
 * find the nearest `<simple-whiteboard>` host element.
 *
 * This is used by items that manage their own DOM overlay (e.g. the text editor
 * of the text and sticky-note tools) and need a reference to the whiteboard.
 *
 * @param element The node to start from.
 * @returns The nearest `SimpleWhiteboard` element, or `null` if there is none.
 */
export const findParentWhiteboard = (
  element: Node | null
): SimpleWhiteboard | null => {
  let current: Node | null = element;

  while (current) {
    if (
      current instanceof HTMLElement &&
      current.tagName?.toLowerCase() === "simple-whiteboard"
    ) {
      return current as unknown as SimpleWhiteboard;
    }

    const root = current.getRootNode();
    current = root instanceof ShadowRoot ? root.host : current.parentNode;
  }

  return null;
};

/**
 * Whether this is an Apple device, where shortcuts use Cmd (⌘) rather than
 * Ctrl.
 */
export const isApple = (): boolean =>
  typeof navigator !== "undefined" &&
  /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);

/** How often `whenIdle` checks the board again, in milliseconds. */
const IDLE_CHECK_DELAY = 50;

/**
 * Resolves once the board is not in the middle of a gesture (a drag, a
 * stroke, …), so that something arriving late (a decoded picture, a clipboard
 * read) neither lands in that gesture's undo step nor switches tools under
 * it.
 *
 * @returns Whether the board is still on the page.
 */
export const whenIdle = async (board: {
  isConnected: boolean;
  isInteracting(): boolean;
}): Promise<boolean> => {
  while (board.isConnected && board.isInteracting()) {
    await new Promise((resolve) => setTimeout(resolve, IDLE_CHECK_DELAY));
  }
  return board.isConnected;
};

// When a pointer last pressed each control (see `notePointerPress`).
const pointerPresses = new WeakMap<EventTarget, number>();

/**
 * Remember that a pointer pressed a control, for `isClickWithoutPointer`: add
 * it as the control's `pointerdown` listener.
 */
export const notePointerPress = (e: PointerEvent): void => {
  if (e.currentTarget) {
    pointerPresses.set(e.currentTarget, e.timeStamp);
  }
};

/**
 * Whether a click on a control came without a pointer pressing it first:
 * from the keyboard (Enter or Space), or from assistive technology, which
 * may report a click count (`detail`) like a mouse does but presses no
 * pointer. The control needs `notePointerPress` as its `pointerdown`
 * listener.
 */
export const isClickWithoutPointer = (e: MouseEvent): boolean => {
  const target = e.currentTarget;
  const pressedAt = target ? pointerPresses.get(target) : undefined;
  if (target) {
    pointerPresses.delete(target);
  }
  return pressedAt === undefined || e.timeStamp - pressedAt > 2000;
};
