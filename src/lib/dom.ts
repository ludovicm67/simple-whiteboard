import type { SimpleWhiteboard } from "../simple-whiteboard";
import { MAX_TEXT_LENGTH } from "./validate.ts";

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

/**
 * A point of the page (`clientX`, `clientY`) in an element's own CSS pixels,
 * the space of a mouse event's `offsetX` and `offsetY`. The element's box on
 * screen is scaled back first: a CSS transform on an ancestor (`scale()`)
 * makes it bigger or smaller than its own size.
 *
 * @param element The element.
 * @param clientX The x-coordinate on the page.
 * @param clientY The y-coordinate on the page.
 * @returns The point, from the element's top-left corner.
 */
export const clientToElement = (
  element: Element,
  clientX: number,
  clientY: number
): { x: number; y: number } => {
  const rect = element.getBoundingClientRect();
  return {
    x: ((clientX - rect.left) * element.clientWidth) / (rect.width || 1),
    y: ((clientY - rect.top) * element.clientHeight) / (rect.height || 1),
  };
};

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

/**
 * Open a `textarea` over the board's canvas to edit an item's text (the text
 * and sticky-note tools), focused straight away so no key typed is lost. Its
 * direction follows its content, aligned to the left like the canvas text.
 * Escape gives the focus back to the board and Tab moves it on, both ending
 * the editing. A press on the board that leaves the item selected (the one
 * that opened the editor, or one on the item's handles to resize it) gives
 * the focus back to the editor.
 *
 * @param whiteboard The board.
 * @param item The item edited, whose editing the editor ends.
 * @param style The editor's own styles (on top of a bare, transparent box).
 * @param onInput Called with the new text as it is typed.
 * @returns The editor, or `null` while the board is not rendered.
 */
export const openTextEditor = (
  whiteboard: SimpleWhiteboard,
  item: { setEditing(editing: boolean): void; getId(): string },
  style: string,
  onInput: (text: string) => void
): HTMLTextAreaElement | null => {
  const canvas = whiteboard.getCanvasElement();
  const parent = canvas?.parentElement;
  if (!parent) {
    return null;
  }
  const editor = document.createElement("textarea");
  // No more than an item may hold (peers and undo would refuse it).
  editor.maxLength = MAX_TEXT_LENGTH;
  editor.dir = "auto";
  editor.style.cssText = `position:absolute;margin:0;padding:0;border:none;outline:none;resize:none;overflow:hidden;background:transparent;text-align:left;${style}`;
  // The canvas takes the focus as a press on it ends.
  const keep = () => {
    if (!editor.isConnected) {
      canvas.removeEventListener("focus", keep);
    } else if (whiteboard.getSelectedItemId() === item.getId()) {
      editor.focus({ preventScroll: true });
    }
  };
  // Unless the editing has ended already (the editor is then gone).
  const stop = () => {
    if (editor.isConnected) {
      item.setEditing(false);
      whiteboard.draw();
    }
  };
  editor.addEventListener("input", () => onInput(editor.value));
  editor.addEventListener("keydown", (event) => {
    if (event.key === "Tab") {
      // Once the focus has moved on: removing the focused editor first
      // would drop it.
      canvas.removeEventListener("focus", keep);
      setTimeout(stop);
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      stop();
      canvas.focus();
    }
  });
  parent.appendChild(editor);
  editor.focus({ preventScroll: true });
  canvas.addEventListener("focus", keep);
  return editor;
};

/**
 * Define a custom element, as Lit's `@customElement` decorator does, unless
 * its name is taken already (by a second copy of this library on the page):
 * the first definition stays, rather than the second one throwing and leaving
 * every element after it undefined.
 *
 * @param name The element's tag name.
 */
export const defineElement =
  (name: string) =>
  (element: CustomElementConstructor): void => {
    if (!customElements.get(name)) {
      customElements.define(name, element);
    }
  };
