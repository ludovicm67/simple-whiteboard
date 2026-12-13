/**
 * Keeps every open tab of the demo page on the same board, over a
 * `BroadcastChannel`. Loaded by `app.html` only: this is not part of the
 * published package (see the "Real-time collaboration" section of api.html
 * for the recipe it follows).
 *
 * Joining: a new tab posts `join`. Every tab that already has the board
 * answers with a small `here`; the new tab asks the first one only for the
 * board (`sync-request`), so a single tab sends it (`sync`). Changes from
 * other tabs that arrive meanwhile are held back, then applied on top of the
 * board received, so none is lost. With no answer in time, the tab is alone
 * and starts on its own board.
 */
import type { SimpleWhiteboard } from "../simple-whiteboard";
import type { ExportedWhiteboardItem, WhiteboardItemType } from "../lib/item";
import { whenBoardReady } from "./boardReady";

/** How long a new tab waits for another tab to answer its `join`. */
const JOIN_TIMEOUT_MS = 1000;

/** How long it then waits for the board, once a tab has answered. */
const SYNC_TIMEOUT_MS = 5000;

type Exported = ExportedWhiteboardItem<WhiteboardItemType>;

type Message =
  | { type: "item-add"; item: Exported }
  | { type: "item-update"; itemId: string; item: Exported }
  | { type: "item-partial-update"; itemId: string; updates: object }
  | { type: "item-remove"; itemId: string }
  | { type: "reorder"; order: string[] }
  | { type: "clear" }
  | { type: "join"; id: string }
  | { type: "here"; to: string; from: string }
  | { type: "sync-request"; to: string; id: string }
  | { type: "sync"; to: string; items: Exported[] };

const app = document.getElementById("app") as SimpleWhiteboard | null;

// Debug mode logs on every pointer move, and the page logs every event:
// keep both opt-in (`?debug`).
const debug = new URLSearchParams(location.search).has("debug");
const log = debug ? console.log.bind(console) : () => {};

const start = async (board: SimpleWhiteboard): Promise<void> => {
  if (debug) {
    board.setAttribute("debug", "");
    board.addEventListener("ready", (e) =>
      log("Ready event:", (e as CustomEvent).detail)
    );
    board.addEventListener("tool-registered", (e) =>
      log("Tool registered event:", (e as CustomEvent).detail)
    );
    board.addEventListener("tool-updated", (e) =>
      log("Tool updated event:", (e as CustomEvent).detail)
    );
  }

  // Items can only be imported once their tools are registered.
  await whenBoardReady(board);
  log("All tools registered");

  const id = Math.random().toString(36).slice(2, 11);
  const bc = new BroadcastChannel("whiteboard-channel");
  const post = (message: Message) => bc.postMessage(message);

  // Items this tab added, to tidy up the blank ones when it closes.
  const own = new Set<string>();

  board.addEventListener("items-updated", (e) => {
    const detail = (e as CustomEvent).detail;
    if (!detail?.type) {
      return;
    }
    log("Items updated event:", detail);
    switch (detail.type) {
      case "add":
        own.add(detail.item.id);
        post({ type: "item-add", item: detail.item });
        break;
      case "update":
        // `item` is the exported item (e.g. put back by undo/redo).
        post({ type: "item-update", itemId: detail.itemId, item: detail.item });
        break;
      case "partial-update":
        post({
          type: "item-partial-update",
          itemId: detail.itemId,
          updates: detail.updates,
        });
        break;
      case "remove":
        own.delete(detail.itemId);
        post({ type: "item-remove", itemId: detail.itemId });
        break;
      case "reorder":
        // Stacking-order change: share the new order of item ids.
        post({ type: "reorder", order: detail.order });
        break;
      case "clear":
        own.clear();
        post({ type: "clear" });
        break;
    }
  });

  /** Apply a change made in another tab, without sending it back. */
  const apply = (message: Message) => {
    switch (message.type) {
      case "item-add":
        board.importItem(message.item);
        break;
      case "item-update":
        board.updateItem(message.itemId, message.item);
        break;
      case "item-partial-update":
        board.partialItemUpdateById(message.itemId, message.updates, false);
        break;
      case "item-remove":
        board.removeItemById(message.itemId);
        break;
      case "reorder":
        board.applyItemsOrder(message.order, false);
        break;
      case "clear":
        board.clear();
        break;
    }
  };

  /** Offer the board to a tab that just joined. */
  const offer = (to: string) => post({ type: "here", to, from: id });

  // Until the board arrives, changes from other tabs wait here: the board
  // may or may not include them, and applying them twice is harmless.
  let pending: Message[] | null = [];
  // Tabs that joined meanwhile: this tab offers them its board once it has
  // one (it may be alone, and the first tab of all).
  const joins: string[] = [];
  let answered = false;
  let timer = setTimeout(() => joined(), JOIN_TIMEOUT_MS);

  /** Stop waiting: take the board, if any, then the changes held back. */
  const joined = (items?: Exported[]) => {
    clearTimeout(timer);
    if (items) {
      // Keep what this tab drew meanwhile, and its undo steps.
      const ids = new Set(items.map((item) => item.id));
      board.importItems(
        [...items, ...board.exportItems().filter((item) => !ids.has(item.id))],
        { resetHistory: false }
      );
    }
    const held = pending ?? [];
    pending = null;
    held.forEach(apply);
    joins.forEach(offer);
  };

  bc.onmessage = (e: MessageEvent<Message>) => {
    const message = e.data;
    if (!message?.type) {
      return;
    }
    switch (message.type) {
      case "join":
        // Only a tab that has the board offers it.
        if (pending) {
          joins.push(message.id);
        } else {
          offer(message.id);
        }
        break;
      case "here":
        // Ask the first tab that answered, and only that one.
        if (message.to === id && pending && !answered) {
          answered = true;
          clearTimeout(timer);
          timer = setTimeout(() => joined(), SYNC_TIMEOUT_MS);
          post({ type: "sync-request", to: message.from, id });
        }
        break;
      case "sync-request":
        if (message.to === id) {
          post({ type: "sync", to: message.id, items: board.exportItems() });
        }
        break;
      case "sync":
        if (message.to === id && pending) {
          joined(message.items);
        }
        break;
      default:
        if (pending) {
          pending.push(message);
        } else {
          apply(message);
        }
    }
  };

  // A text or note left blank (the tab closed while it was being written)
  // would stay on the other boards as an empty box: take it away.
  addEventListener("pagehide", () => {
    own.forEach((itemId) => {
      const item = board.getItemById(itemId);
      const tool = item && board.getToolInstance(item.getType());
      if (item && tool?.isBlankData(item.export().data)) {
        board.discardItem(itemId);
      }
    });
  });

  post({ type: "join", id });
  log("Client ID:", id);
};

if (app) {
  void start(app);
}
