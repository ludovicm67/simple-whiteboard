import { css } from "lit";

/**
 * What the main menu and the zoom list share: a frosted panel of rows (the
 * tokens, `--sw-*`, are inherited from the whiteboard). Each adds its own
 * placement, spacing and animation.
 */
export const dropdownStyles = css`
  .dropdown,
  .submenu {
    list-style-type: none;
    margin: 0;
    padding: 4px;
    background-color: var(--sw-surface-translucent);
    -webkit-backdrop-filter: var(--sw-glass);
    backdrop-filter: var(--sw-glass);
    box-shadow: var(--sw-highlight), var(--sw-shadow);
    border: 1px solid var(--sw-border);
    border-radius: var(--sw-radius);
  }

  .menu-item,
  .submenu-item,
  .zoom-item {
    width: 100%;
    font: inherit;
    font-size: 13.5px;
    text-align: left;
    background: none;
    border: none;
    display: flex;
    align-items: center;
    cursor: pointer;
    border-radius: var(--sw-radius-sm);
    white-space: nowrap;
    color: inherit;
  }

  /* The board's own rule does not reach into these shadow roots. */
  @media (prefers-reduced-motion: reduce) {
    * {
      animation: none !important;
      transition: none !important;
    }
  }
`;

/**
 * Where a key moves the focus in a list of entries: the arrow keys to the
 * next or previous one (wrapping around), Home and End to the first or last.
 *
 * @param key The key pressed.
 * @param index The focused entry.
 * @param length How many entries there are.
 * @returns The entry to focus, or `undefined` for any other key.
 */
export const listStep = (
  key: string,
  index: number,
  length: number
): number | undefined => {
  const to = (
    {
      ArrowDown: index + 1,
      ArrowUp: index - 1 + length,
      Home: 0,
      End: length - 1,
    } as Record<string, number>
  )[key];
  return to === undefined ? to : to % length;
};
