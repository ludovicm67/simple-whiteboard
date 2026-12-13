import type { SimpleWhiteboard } from "../simple-whiteboard";

type LitLike = Element & { updateComplete?: Promise<unknown> };

/**
 * Wait until the board and its tools are ready to be used: the board, and
 * every `simple-whiteboard--…` element in it (tool elements, and elements
 * such as `simple-whiteboard--tool-defaults` that render more of them), are
 * defined and have finished their first update. Tools register themselves no
 * later than their element's first update, however many there are.
 *
 * @param board The `<simple-whiteboard>` element.
 */
export const whenBoardReady = async (
  board: SimpleWhiteboard
): Promise<void> => {
  await customElements.whenDefined("simple-whiteboard");
  await board.updateComplete;
  // An element can render new tool elements on its update: look again until
  // no new one shows up.
  let seen = -1;
  for (;;) {
    const elements = [...board.querySelectorAll<LitLike>("*")].filter((el) =>
      el.localName.startsWith("simple-whiteboard--")
    );
    if (elements.length === seen) {
      return;
    }
    seen = elements.length;
    await Promise.all(
      elements.map(async (el) => {
        await customElements.whenDefined(el.localName);
        await el.updateComplete;
      })
    );
  }
};
