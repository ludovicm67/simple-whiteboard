import type { ReactiveController } from "lit";
import { v4 as uuidv4 } from "uuid";
import type {
  ExportedWhiteboardItem,
  WhiteboardItem,
  WhiteboardItemType,
} from "../lib/item";
import type { WhiteboardTool } from "../lib/tool";
import type { Point } from "../lib/types";
import { groupBox, moveItemsWithinWorld } from "../lib/group";
import { parseClipboard, serializeClipboard } from "../lib/clipboardData";
import { whenIdle } from "../lib/dom";
import type { SimpleWhiteboard } from "../simple-whiteboard";

type Item = WhiteboardItem<WhiteboardItemType>;
type Exported = ExportedWhiteboardItem<WhiteboardItemType>;
type Kind = "copy" | "cut" | "paste";

/**
 * How far (in canvas pixels) a duplicate is placed from what it copies, and
 * each paste from the previous one, so the copies never hide each other.
 */
export const COPY_OFFSET = 16;

/**
 * How long after a shortcut its clipboard event still counts as late (in
 * milliseconds): the shortcut was then already handled without it.
 */
const LATE_EVENT_DELAY = 1000;

/**
 * What was copied last, shared by every board on the page so items can be
 * copied from one board to another even when the system clipboard cannot be
 * used: the copied items, how many offsets the next paste is shifted by, and
 * whether they are the newest copy as far as the page knows: the system
 * clipboard did not get them, and nothing could have been copied elsewhere
 * since (the window has not lost the focus).
 */
let clipboard: {
  id: string;
  items: Exported[];
  cut: boolean;
  pastes: number;
  newest: boolean;
} | null = null;

/**
 * Copying anything elsewhere takes the focus away from the window: from then
 * on, the system clipboard may hold something newer than the page's copy.
 */
const onWindowBlur = () => {
  if (clipboard) {
    clipboard.newest = false;
  }
};

/**
 * How many boards listen for `onWindowBlur`: all of them share the one
 * listener, so it only goes once the last of them goes.
 */
let blurListeners = 0;

/** What the board gives the controller, beyond its public methods. */
export interface ClipboardBridge {
  /** The board's tools, asked in turn to take pasted files or text. */
  getTools(): Map<string, WhiteboardTool<Item>>;
  /** Say something to assistive technology. */
  announce(message: string): void;
  /**
   * Whether a dialog or the context menu is open: the shortcuts would act on
   * the board behind it.
   */
  isBlocked(): boolean;
}

/** What a paste brings: files (e.g. a picture), and text. */
type Content = { files: File[]; text: string };

/**
 * The files in pasted data. Some browsers only list them in `items`, others
 * only in `files`.
 */
const pastedFiles = (data: DataTransfer): File[] => {
  const files = Array.from(data.files);
  if (files.length > 0) {
    return files;
  }
  return Array.from(data.items ?? []).flatMap((item) => {
    const file = item.kind === "file" ? item.getAsFile() : null;
    return file ? [file] : [];
  });
};

/** The element that has focus, looked up through shadow roots. */
const deepActiveElement = (): Element | null => {
  let active: Element | null = document.activeElement;
  while (active?.shadowRoot?.activeElement) {
    active = active.shadowRoot.activeElement;
  }
  return active;
};

/** Whether the element takes text input, with its own copy and paste. */
const isEditable = (element: Element | null): boolean =>
  !!element &&
  (element instanceof HTMLInputElement ||
    element instanceof HTMLTextAreaElement ||
    element instanceof HTMLSelectElement ||
    (element instanceof HTMLElement && element.isContentEditable));

/**
 * Copy, cut, paste and duplicate the selected items.
 *
 * Copied items also go to the system clipboard, as JSON text, so they can be
 * pasted into a board in another tab. A paste takes, in that order, items
 * copied from a board, then a picture (to the tools that take files), then
 * plain text (to the tools that take text). When the system clipboard cannot
 * be read, the items copied last on the page are pasted.
 *
 * The keyboard shortcuts go through the browser's own `copy`, `cut` and
 * `paste` events, the only way to reach the system clipboard without asking
 * for a permission. The keyboard controller announces a shortcut with
 * `expect()`; should its event not come, the shortcut is handled on the
 * page's clipboard alone.
 *
 * Copies are made from exported items under new ids, so they are independent
 * of what they copy (and of the board they came from).
 */
export class ClipboardController implements ReactiveController {
  private expected: {
    kind: Kind;
    timer: ReturnType<typeof setTimeout>;
  } | null = null;
  private fellBack: { kind: Kind; at: number } | null = null;
  private command: { kind: "copy" | "cut"; count: number | null } | null =
    null;

  private readonly onCopy = (e: ClipboardEvent) => this.handleCopy(e, "copy");
  private readonly onCut = (e: ClipboardEvent) => this.handleCopy(e, "cut");
  private readonly onPaste = (e: ClipboardEvent) => this.handlePaste(e);

  constructor(
    private readonly board: SimpleWhiteboard,
    private readonly bridge: ClipboardBridge,
  ) {
    board.addController(this);
  }

  hostConnected(): void {
    // With nothing editable focused, the events go to the page's body rather
    // than to the board: they are listened to on the whole document, and
    // only handled while the board has focus.
    document.addEventListener("copy", this.onCopy);
    document.addEventListener("cut", this.onCut);
    document.addEventListener("paste", this.onPaste);
    if (blurListeners++ === 0) {
      window.addEventListener("blur", onWindowBlur);
    }
  }

  hostDisconnected(): void {
    document.removeEventListener("copy", this.onCopy);
    document.removeEventListener("cut", this.onCut);
    document.removeEventListener("paste", this.onPaste);
    if (--blurListeners === 0) {
      window.removeEventListener("blur", onWindowBlur);
    }
    this.settle();
  }

  /** Whether there is something to paste from the page's clipboard. */
  canPaste(): boolean {
    return clipboard !== null && clipboard.items.length > 0;
  }

  /**
   * Whether `pasteFromClipboard()` may find something: the page's clipboard
   * has items, or the browser lets the system clipboard be read.
   */
  canPasteFromClipboard(): boolean {
    return (
      this.canPaste() ||
      (typeof navigator !== "undefined" &&
        typeof navigator.clipboard?.read === "function" &&
        window.isSecureContext)
    );
  }

  /**
   * Copy the selected items, to the page's clipboard and, when the browser
   * allows it, to the system clipboard.
   *
   * @returns How many items were copied.
   */
  copy(): number {
    const command = this.runCommand("copy");
    // The copy event announces what it copies; without it, this does.
    const count = command ?? this.announceCopy("copy", this.copyToPage());
    if (count > 0 && clipboard?.newest) {
      this.writeSystem();
    }
    return count;
  }

  /**
   * Copy the selected items, then remove them (as one undo step).
   *
   * @returns How many items were cut.
   */
  cut(): number {
    const command = this.runCommand("cut");
    const count = command ?? this.announceCopy("cut", this.cutToPage());
    if (count > 0 && clipboard?.newest) {
      this.writeSystem();
    }
    return count;
  }

  /**
   * Add a copy of the page's clipboard to the board, and select it. Centred
   * on `at` when given (e.g. where the context menu was opened), otherwise a
   * little further away from the copied items at each paste, or in the
   * middle of the view when that would be out of sight.
   *
   * @returns The ids of the new items.
   */
  paste(at?: Point): string[] {
    if (!clipboard) {
      return [];
    }
    const items = this.build(clipboard.items);
    const box = groupBox(items);
    if (!box) {
      return [];
    }
    const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    if (at) {
      return this.place(items, at.x - center.x, at.y - center.y);
    }
    const offset = this.offset() * clipboard.pastes;
    clipboard.pastes++;
    const view = this.view();
    const visible =
      box.x + offset < view.x + view.width &&
      box.x + box.width + offset > view.x &&
      box.y + offset < view.y + view.height &&
      box.y + box.height + offset > view.y;
    if (!visible) {
      return this.place(
        items,
        view.x + view.width / 2 - center.x,
        view.y + view.height / 2 - center.y,
      );
    }
    return this.place(items, offset, offset);
  }

  /**
   * Paste what the system clipboard holds (see the class), centred on `at`
   * when given. The browser may ask for permission first; when it refuses,
   * or cannot read the clipboard, the page's clipboard is pasted.
   */
  async pasteFromClipboard(at?: Point): Promise<void> {
    if (typeof navigator.clipboard?.read === "function") {
      try {
        // Called right away: some browsers only allow it during the click.
        const entries = await navigator.clipboard.read();
        const content: Content = { files: [], text: "" };
        for (const entry of entries) {
          for (const type of entry.types) {
            if (type.startsWith("image/")) {
              const blob = await entry.getType(type);
              content.files.push(new File([blob], "pasted", { type }));
            } else if (type === "text/plain" && !content.text) {
              content.text = await (await entry.getType(type)).text();
            }
          }
        }
        // The permission prompt may have taken a while: not in the middle of
        // a gesture, and not on a board that is gone.
        if (await whenIdle(this.board)) {
          this.announcePaste(this.pasteContent(content, at));
        }
        return;
      } catch {
        // Not allowed, or nothing readable: the page's clipboard it is.
      }
    }
    this.announcePaste(this.paste(at).length > 0);
  }

  /**
   * Add a copy of the selected items next to them, and select it. The
   * clipboard is left as it is.
   *
   * @returns The ids of the new items.
   */
  duplicate(): string[] {
    const exported = this.board
      .getSelectedItems()
      .map((item) => structuredClone(item.export()));
    const offset = this.offset();
    return this.place(this.build(exported), offset, offset);
  }

  /**
   * A copy, cut or paste shortcut was pressed: its browser event should
   * follow. If it does not come, the shortcut is handled on the page's
   * clipboard alone once the key press is over.
   */
  expect(kind: Kind): void {
    this.settle();
    const timer = setTimeout(() => {
      if (this.expected?.timer !== timer) {
        return;
      }
      this.expected = null;
      this.fellBack = { kind, at: Date.now() };
      if (kind === "paste") {
        this.pasteWhenIdle(() => this.paste().length > 0);
      } else if (kind === "copy") {
        this.copy();
      } else {
        this.cut();
      }
    }, 0);
    this.expected = { kind, timer };
  }

  /**
   * Copy or cut through the browser's copy command, which fires a copy event
   * (handled like the shortcut's) that can fill the system clipboard right
   * away, even where `navigator.clipboard` is missing. Browsers only run it
   * during a user action, while the board has focus.
   *
   * @returns How many items were copied, or `null` when the event did not
   * come.
   */
  private runCommand(kind: "copy" | "cut"): number | null {
    if (typeof document.execCommand !== "function" || !this.owns()) {
      return null;
    }
    const command = { kind, count: null as number | null };
    this.command = command;
    try {
      document.execCommand("copy");
    } catch {
      // Not supported: the page's clipboard it is.
    } finally {
      this.command = null;
    }
    return command.count;
  }

  /** Forget a pending shortcut. */
  private settle(): void {
    if (this.expected) {
      clearTimeout(this.expected.timer);
      this.expected = null;
    }
  }

  /**
   * Whether the event comes after its shortcut was already handled without
   * it.
   */
  private isLate(kind: Kind): boolean {
    const late =
      this.fellBack?.kind === kind &&
      Date.now() - this.fellBack.at < LATE_EVENT_DELAY;
    this.fellBack = null;
    return late;
  }

  /** Whether a clipboard event is for this board, rather than for a field. */
  private owns(): boolean {
    return (
      this.board.matches(":focus-within") && !isEditable(deepActiveElement())
    );
  }

  private handleCopy(e: ClipboardEvent, eventKind: "copy" | "cut"): void {
    // A cut asked for by `runCommand` comes as a copy event.
    const command = this.command;
    if (!this.owns() || !e.clipboardData) {
      return;
    }
    // The menu's own Copy and Cut go on; the shortcuts behind it do not.
    if (!command && this.bridge.isBlocked()) {
      this.settle();
      return;
    }
    const kind = command?.kind ?? eventKind;
    this.settle();
    if (command || !this.isLate(kind)) {
      const count = kind === "copy" ? this.copyToPage() : this.cutToPage();
      if (command) {
        command.count = count;
      }
      if (count === 0) {
        // Nothing selected: the page keeps its own copy.
        return;
      }
      this.announceCopy(kind, count);
    }
    if (clipboard) {
      e.clipboardData.setData("text/plain", serializeClipboard(clipboard));
      clipboard.newest = false;
      e.preventDefault();
    }
  }

  private handlePaste(e: ClipboardEvent): void {
    if (!this.owns()) {
      return;
    }
    if (this.bridge.isBlocked()) {
      this.settle();
      return;
    }
    this.settle();
    e.preventDefault();
    if (this.isLate("paste")) {
      return;
    }
    const data = e.clipboardData;
    const content = {
      files: data ? pastedFiles(data) : [],
      text: data?.getData("text/plain") ?? "",
    };
    this.pasteWhenIdle(() => this.pasteContent(content));
  }

  /**
   * Paste, and announce it, once the board is not in the middle of a gesture
   * (a drag), which a paste must not land in.
   */
  private pasteWhenIdle(paste: () => boolean): void {
    void whenIdle(this.board).then(
      (connected) => connected && this.announcePaste(paste()),
    );
  }

  /**
   * Paste what came from the system clipboard (see the class).
   *
   * @returns Whether something was pasted.
   */
  private pasteContent(content: Content, at?: Point): boolean {
    const entry = parseClipboard(content.text);
    if (entry) {
      // A copy from another tab becomes the page's clipboard; pasting the
      // page's own copy again goes on shifting it.
      if (clipboard?.id !== entry.id) {
        const cut = entry.cut === true;
        clipboard = {
          id: entry.id,
          items: entry.items,
          cut,
          // Cut items are put back in place first, as on the page they left.
          pastes: cut ? 0 : 1,
          newest: false,
        };
      }
      return this.paste(at).length > 0;
    }
    // The system clipboard never got the page's last copy, and nothing was
    // copied elsewhere since: it is older.
    if (clipboard?.newest) {
      return this.paste(at).length > 0;
    }
    const tools = [...this.bridge.getTools().values()];
    if (
      content.files.length > 0 &&
      tools.some((tool) => tool.pasteFiles(content.files, at))
    ) {
      return true;
    }
    if (
      content.text.trim() !== "" &&
      tools.some((tool) => tool.pasteText(content.text, at))
    ) {
      return true;
    }
    return this.paste(at).length > 0;
  }

  /** Copy the selected items to the page's clipboard only. */
  private copyToPage(): number {
    const items = this.board.getSelectedItems();
    if (items.length === 0) {
      return 0;
    }
    // The first paste lands a little away from the copied items.
    clipboard = {
      id: uuidv4(),
      items: items.map((item) => structuredClone(item.export())),
      cut: false,
      pastes: 1,
      newest: true,
    };
    return items.length;
  }

  /** Cut the selected items to the page's clipboard only. */
  private cutToPage(): number {
    const count = this.copyToPage();
    if (count === 0 || !clipboard) {
      return 0;
    }
    // They are gone: the first paste puts them back where they were.
    clipboard.cut = true;
    clipboard.pastes = 0;
    this.board.removeItemsByIds(this.board.getSelectedItemIds(), true);
    return count;
  }

  /**
   * Put the page's clipboard in the system clipboard too, through the
   * Clipboard API: used when the copy command did not, and only allowed in a
   * secure context, during a user action.
   */
  private writeSystem(): void {
    const entry = clipboard;
    if (!entry || typeof navigator.clipboard?.writeText !== "function") {
      return;
    }
    navigator.clipboard.writeText(serializeClipboard(entry)).then(
      () => {
        entry.newest = false;
      },
      () => {
        // Not allowed: pasting on this page still works.
      },
    );
  }

  /**
   * Announce a copy or cut.
   *
   * @returns `count`, for chaining.
   */
  private announceCopy(kind: "copy" | "cut", count: number): number {
    if (count > 0) {
      const i18n = this.board.getI18nContext();
      this.bridge.announce(
        i18n.t(kind === "copy" ? "whiteboard-copied" : "whiteboard-cut", {
          count,
        }),
      );
    }
    return count;
  }

  private announcePaste(pasted: boolean): void {
    if (pasted) {
      this.bridge.announce(this.board.getI18nContext().t("whiteboard-pasted"));
    }
  }

  /** The visible part of the board, in world coordinates. */
  private view() {
    const size = this.board.getViewSize();
    return this.board
      .getCoordsContext()
      .getVisibleWorldRect(size.width, size.height);
  }

  /** The offset between copies, in world units at the current zoom. */
  private offset(): number {
    return COPY_OFFSET / this.board.getCoordsContext().getZoom();
  }

  /**
   * Live items built from exported ones, under new ids. Items whose tool is
   * missing on this board, whose data it refuses, or that hold nothing (a
   * text without characters) are left out.
   */
  private build(exported: Exported[]): Item[] {
    return exported.flatMap((item) => {
      const tool = this.board.getToolInstance(item.type);
      // A tool that does not extend `WhiteboardTool` may not check data.
      if (
        !tool ||
        tool.validateData?.(item.data) ||
        tool.isBlankData?.(item.data)
      ) {
        return [];
      }
      return [tool.import({ ...structuredClone(item), id: uuidv4() })];
    });
  }

  /**
   * Move new items by (`dx`, `dy`), put them on top of the board as one undo
   * step, and select them.
   */
  private place(items: Item[], dx: number, dy: number): string[] {
    if (items.length === 0) {
      return [];
    }
    // Peers refuse an item past the world's limits: never make one.
    [dx, dy] = moveItemsWithinWorld(items, dx, dy);
    items.forEach((item) => {
      const update = item.relativeMoveOperation(dx, dy);
      if (update) {
        item.partialUpdate(update);
      }
    });
    // The selection only lasts with the default tool: switching tools clears
    // it.
    const board = this.board;
    if (board.getCurrentTool() !== board.getDefaultToolName()) {
      board.setCurrentTool(board.getDefaultToolName());
    }
    board.batch(() => items.forEach((item) => board.addItem(item, true)));
    const ids = items.map((item) => item.getId());
    board.setSelectedItemIds(ids);
    board.draw();
    return ids;
  }
}
