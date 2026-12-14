import { html, type ReactiveController } from "lit";
import { unsafeHTML } from "lit/directives/unsafe-html.js";
import { ifDefined } from "lit/directives/if-defined.js";
import { getIconSvg } from "../lib/icons";
import { arrangeOrder, type Placement } from "../lib/arrange";
import { groupBox } from "../lib/group";
import { boxContains } from "../lib/hitTest";
import { isApple } from "../lib/dom";
import { BOX_PADDING } from "../lib/canvas";
import type { WhiteboardItem, WhiteboardItemType } from "../lib/item";
import type { Point } from "../lib/types";
import type { SimpleWhiteboard } from "../simple-whiteboard";

/**
 * What the board gives the menu: the actions it shares with the keyboard
 * shortcuts, which announce what they did to assistive technology.
 */
export interface ContextMenuBridge {
  selectAll(): void;
  duplicateSelection(): void;
  removeItems(items: WhiteboardItem<WhiteboardItemType>[]): void;
  announce(message: string): void;
}

/** A keyboard shortcut, shown next to a menu entry. */
interface Shortcut {
  /** The key, as written on it (e.g. "C", "]"). */
  key: string;
  /** Whether Ctrl (Cmd on Apple devices) is part of it. */
  mod?: boolean;
  shift?: boolean;
}

/** One entry of the menu; `null` is a separator. */
type Entry = {
  id: string;
  label: string;
  icon: string;
  shortcut?: Shortcut;
  disabled?: boolean;
  danger?: boolean;
  /** Whether focus goes back to the canvas afterwards (not into an editor). */
  keepsFocus?: boolean;
  run: () => void;
} | null;

/** The menu's distance from the edges of the board, in pixels. */
const EDGE_MARGIN = 8;

/**
 * A shortcut as shown to the user: "⇧⌘]" on Apple devices, "Ctrl+Shift+]"
 * (with the key names of the board's language: "Strg+Umschalt+]").
 */
export const formatShortcut = (
  shortcut: Shortcut,
  apple: boolean,
  t: (key: string) => string
): string => {
  if (apple) {
    return `${shortcut.shift ? "⇧" : ""}${shortcut.mod ? "⌘" : ""}${shortcut.key}`;
  }
  return [
    shortcut.mod ? t("key-ctrl") : null,
    shortcut.shift ? t("key-shift") : null,
    shortcut.key === "Del" ? t("key-del") : shortcut.key,
  ]
    .filter(Boolean)
    .join("+");
};

/** A shortcut in the `aria-keyshortcuts` syntax, e.g. "Control+Shift+]". */
const ariaShortcut = (shortcut: Shortcut, apple: boolean): string =>
  [
    shortcut.mod ? (apple ? "Meta" : "Control") : null,
    shortcut.shift ? "Shift" : null,
    shortcut.key === "Del" || shortcut.key === "⌫" ? "Delete" : shortcut.key,
  ]
    .filter(Boolean)
    .join("+");

/**
 * The menu opened with a right-click on the board (or the context menu key,
 * or Shift+F10): what can be done with the selected items, or with the board
 * itself when nothing is under the pointer.
 *
 * It follows the WAI-ARIA menu pattern: the entries are reached with the
 * arrow keys, Home and End, Escape closes it and gives the focus back to the
 * canvas.
 */
export class ContextMenuController implements ReactiveController {
  // Where the menu is open, in pixels from the top-left of the board, and
  // the world point it was opened on (where a paste lands).
  private state: {
    x: number;
    y: number;
    world: Point;
    fromKeyboard: boolean;
    placed: boolean;
  } | null = null;

  private readonly onDocumentPointerDown = (e: Event) => {
    const menu = this.menuElement();
    if (this.state && (!menu || !e.composedPath().includes(menu))) {
      this.close(false);
    }
  };

  private readonly onWindowBlur = () => this.close(false);

  constructor(
    private readonly board: SimpleWhiteboard,
    private readonly bridge: ContextMenuBridge
  ) {
    board.addController(this);
  }

  hostConnected(): void {
    // In the capture phase: the canvas stops some presses from bubbling.
    document.addEventListener("pointerdown", this.onDocumentPointerDown, true);
    window.addEventListener("blur", this.onWindowBlur);
  }

  hostDisconnected(): void {
    document.removeEventListener(
      "pointerdown",
      this.onDocumentPointerDown,
      true
    );
    window.removeEventListener("blur", this.onWindowBlur);
    this.state = null;
  }

  /**
   * Once rendered, keep the menu inside the board (flipping it to the other
   * side of the pointer when there is no room) and move the focus into it.
   * Done straight on the element, before the browser paints it.
   */
  hostUpdated(): void {
    const state = this.state;
    const menu = this.menuElement();
    if (!state || state.placed || !menu) {
      return;
    }
    state.placed = true;
    const root = menu.offsetParent as HTMLElement | null;
    const width = root?.clientWidth ?? Infinity;
    const height = root?.clientHeight ?? Infinity;
    let { x, y } = state;
    if (x + menu.offsetWidth > width - EDGE_MARGIN) {
      x = Math.max(EDGE_MARGIN, x - menu.offsetWidth);
    }
    if (y + menu.offsetHeight > height - EDGE_MARGIN) {
      y = Math.max(EDGE_MARGIN, height - EDGE_MARGIN - menu.offsetHeight);
    }
    menu.style.left = `${x}px`;
    menu.style.top = `${y}px`;

    // From the keyboard, the first entry gets the focus; from the mouse, the
    // menu itself, so the arrow keys still work without a highlighted entry.
    // With every entry disabled, the menu itself takes it, so Escape still
    // closes it.
    const first = state.fromKeyboard ? this.entryButtons()[0] : undefined;
    (first ?? menu).focus();
  }

  get isOpen(): boolean {
    return this.state !== null;
  }

  /**
   * Open the menu for a right-click at a point of the canvas.
   *
   * What is under the pointer decides what the menu acts on: an item already
   * selected (or the box around several) keeps the selection, another item
   * becomes the selection, and the empty board clears it.
   *
   * @param canvasX The x coordinate in the canvas, in CSS pixels.
   * @param canvasY The y coordinate in the canvas, in CSS pixels.
   */
  openAtPointer(canvasX: number, canvasY: number): void {
    const board = this.board;
    const world = board.getCoordsContext().convertFromCanvas(canvasX, canvasY);
    this.selectAt(world);
    this.open(canvasX, canvasY, world, false);
  }

  /**
   * Open the menu from the keyboard, next to the selection (or in the middle
   * of the board when nothing is selected).
   */
  openFromKeyboard(): void {
    const board = this.board;
    const coords = board.getCoordsContext();
    const box = groupBox(board.getSelectedItems());
    const { width, height } = board.getViewSize();
    let point = { x: width / 2, y: height / 2 };
    if (box) {
      // Below the selection's top-left corner, kept on screen.
      const corner = coords.convertToCanvas(box.x, box.y + box.height);
      point = {
        x: Math.min(Math.max(corner.x, EDGE_MARGIN), width - EDGE_MARGIN),
        y: Math.min(Math.max(corner.y, EDGE_MARGIN), height - EDGE_MARGIN),
      };
    }
    this.open(point.x, point.y, coords.convertFromCanvas(point.x, point.y), true);
  }

  /**
   * Close the menu.
   *
   * @param restoreFocus Whether to give the focus back to the canvas.
   */
  close(restoreFocus = true): void {
    if (!this.state) {
      return;
    }
    this.state = null;
    this.board.requestUpdate();
    if (restoreFocus) {
      this.board.getCanvasElement()?.focus();
    }
  }

  private open(x: number, y: number, world: Point, fromKeyboard: boolean): void {
    this.state = { x, y, world, fromKeyboard, placed: false };
    this.board.requestUpdate();
  }

  /** Make what is at a world point the selection the menu acts on. */
  private selectAt(world: Point): void {
    const board = this.board;
    const selected = board.getSelectedItems();
    const item = board.getItemAt(world.x, world.y);
    if (item && selected.includes(item)) {
      return;
    }
    if (!item) {
      // Inside the box drawn around the selection: it is what was clicked.
      // A single item's box is in its own (maybe turned) frame.
      const margin = BOX_PADDING / board.getCoordsContext().getZoom();
      const single = selected.length === 1 ? selected[0] : null;
      const local = single ? single.toLocal(world.x, world.y) : world;
      const box =
        selected.length > 1
          ? groupBox(selected)
          : single && !single.getSelectionPath()
            ? single.getBoundingBox()
            : null;
      if (!box || !boxContains(box, local.x, local.y, margin)) {
        board.setSelectedItemId(null);
      }
      return;
    }
    // The selection only lasts with the default tool: switching clears it.
    if (board.getCurrentTool() !== board.getDefaultToolName()) {
      board.setCurrentTool(board.getDefaultToolName());
    }
    board.setSelectedItemId(item.getId());
  }

  /** The entries, for what is selected. */
  private entries(world: Point): Entry[] {
    const board = this.board;
    const i18n = board.getI18nContext();
    const selected = board.getSelectedItems();
    const ids = selected.map((item) => item.getId());

    const paste: Entry = {
      id: "paste",
      label: i18n.t("context-menu-paste"),
      icon: "ClipboardPaste",
      shortcut: { key: "V", mod: true },
      disabled: !board.canPasteFromClipboard(),
      run: () => void board.pasteFromClipboard(world),
    };

    if (selected.length === 0) {
      return [
        paste,
        {
          id: "select-all",
          label: i18n.t("context-menu-select-all"),
          icon: "SquareDashedMousePointer",
          shortcut: { key: "A", mod: true },
          disabled: board.getItems().length === 0,
          run: () => this.bridge.selectAll(),
        },
      ];
    }

    const order = board.getItems().map((item) => item.getId());
    const arrange = (
      placement: Placement,
      labelKey: string,
      icon: string,
      shortcut: Shortcut
    ): Entry => ({
      id: placement,
      label: i18n.t(labelKey),
      icon,
      shortcut,
      disabled: arrangeOrder(order, ids, placement).every(
        (id, index) => id === order[index]
      ),
      run: () => {
        board.arrangeItems(ids, placement, true);
        this.bridge.announce(i18n.t("whiteboard-arranged"));
      },
    });

    const editable = ids.length === 1 && board.canEditItem(ids[0]);
    return [
      ...(editable
        ? [
            {
              id: "edit",
              label: i18n.t("context-menu-edit"),
              icon: "PencilLine",
              keepsFocus: false,
              run: () => board.editItem(ids[0]),
            },
            null,
          ]
        : []),
      {
        id: "cut",
        label: i18n.t("context-menu-cut"),
        icon: "Scissors",
        shortcut: { key: "X", mod: true },
        run: () => board.cutSelection(),
      },
      {
        id: "copy",
        label: i18n.t("context-menu-copy"),
        icon: "Copy",
        shortcut: { key: "C", mod: true },
        run: () => board.copySelection(),
      },
      paste,
      {
        id: "duplicate",
        label: i18n.t("context-menu-duplicate"),
        icon: "CopyPlus",
        shortcut: { key: "D", mod: true },
        run: () => this.bridge.duplicateSelection(),
      },
      ...(selected.every((item) => item.canRotate())
        ? [
            null,
            {
              id: "rotate-left",
              label: i18n.t("context-menu-rotate-left"),
              icon: "RotateCcw",
              run: () => {
                board.rotateItems(ids, -90);
                board.announce(i18n.t("whiteboard-rotated"));
              },
            },
            {
              id: "rotate-right",
              label: i18n.t("context-menu-rotate-right"),
              icon: "RotateCw",
              run: () => {
                board.rotateItems(ids, 90);
                board.announce(i18n.t("whiteboard-rotated"));
              },
            },
          ]
        : []),
      null,
      arrange("front", "tool-options-bring-to-front", "ArrowUpToLine", {
        key: "]",
        mod: true,
        shift: true,
      }),
      arrange("forward", "tool-options-bring-forward", "ArrowUp", {
        key: "]",
        mod: true,
      }),
      arrange("backward", "tool-options-send-backward", "ArrowDown", {
        key: "[",
        mod: true,
      }),
      arrange("back", "tool-options-send-to-back", "ArrowDownToLine", {
        key: "[",
        mod: true,
        shift: true,
      }),
      null,
      {
        id: "delete",
        label: i18n.t("tool-options-delete"),
        icon: "Trash2",
        shortcut: { key: isApple() ? "⌫" : "Del" },
        danger: true,
        run: () => this.bridge.removeItems(selected),
      },
    ];
  }

  private menuElement(): HTMLElement | null {
    return (
      this.board.shadowRoot?.querySelector<HTMLElement>(".context-menu") ??
      null
    );
  }

  /** The entries that can be focused, in order. */
  private entryButtons(): HTMLButtonElement[] {
    const menu = this.menuElement();
    return menu
      ? [...menu.querySelectorAll<HTMLButtonElement>("button:not([disabled])")]
      : [];
  }

  /**
   * Arrow keys, Home and End move between the entries; Escape and Tab close.
   * No key reaches the board's shortcuts.
   */
  private handleKeyDown(e: KeyboardEvent): void {
    const buttons = this.entryButtons();
    const current = buttons.indexOf(
      this.board.shadowRoot?.activeElement as HTMLButtonElement
    );
    let next: number | null = null;
    switch (e.key) {
      case "ArrowDown":
        next = current < 0 ? 0 : (current + 1) % buttons.length;
        break;
      case "ArrowUp":
        next =
          current < 0
            ? buttons.length - 1
            : (current - 1 + buttons.length) % buttons.length;
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = buttons.length - 1;
        break;
      case "Escape":
        e.preventDefault();
        e.stopPropagation();
        this.close();
        return;
      case "Tab":
        e.preventDefault();
        e.stopPropagation();
        this.close();
        return;
      default:
        // Any other key stays in the menu too: Delete or Ctrl+D would act on
        // the selection behind it. Enter and Space still press the entry.
        e.stopPropagation();
        return;
    }
    e.preventDefault();
    // The board's own shortcuts (arrow keys nudge items) stay out of it.
    e.stopPropagation();
    buttons[next]?.focus();
  }

  render() {
    const state = this.state;
    if (!state) {
      return null;
    }
    const apple = isApple();
    const i18n = this.board.getI18nContext();
    const t = (key: string) => i18n.t(key);
    const icon = (name: string) =>
      unsafeHTML(getIconSvg(name, { width: 16, height: 16 }));

    return html`<div
      class="context-menu"
      role="menu"
      tabindex="-1"
      aria-label=${this.board.getI18nContext().t("context-menu-label")}
      style="left: ${state.x}px; top: ${state.y}px"
      @keydown=${(e: KeyboardEvent) => this.handleKeyDown(e)}
      @contextmenu=${(e: Event) => e.preventDefault()}
    >
      ${this.entries(state.world).map((entry) =>
        entry === null
          ? html`<div class="context-menu-separator" role="separator"></div>`
          : html`<button
              type="button"
              role="menuitem"
              class="context-menu-item ${entry.danger ? "danger" : ""}"
              data-action=${entry.id}
              ?disabled=${entry.disabled}
              aria-keyshortcuts=${ifDefined(
                entry.shortcut && ariaShortcut(entry.shortcut, apple)
              )}
              @click=${() => {
                this.close(entry.keepsFocus !== false);
                entry.run();
              }}
            >
              <span class="context-menu-icon">${icon(entry.icon)}</span>
              <span class="context-menu-label">${entry.label}</span>
              ${entry.shortcut
                ? html`<kbd class="context-menu-shortcut" aria-hidden="true"
                    >${formatShortcut(entry.shortcut, apple, t)}</kbd
                  >`
                : null}
            </button>`
      )}
    </div>`;
  }
}
