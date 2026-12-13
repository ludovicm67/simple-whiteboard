import { test } from "node:test";
import assert from "node:assert/strict";
import { ItemStore } from "../src/controllers/items.ts";
import { MAX_ITEMS } from "../src/lib/validate.ts";

// --- Minimal mocks ---------------------------------------------------------
//
// The store is exercised through a fake host (recording draws / updates /
// commits / dispatched events) and fake items (only the methods the store
// actually calls). Types are erased at runtime, so plain objects are fine.

const makeItem = (id: string, type = "mock") => ({
  getId: () => id,
  getType: () => type,
  export: () => ({ id, type, data: {} }),
  removed: false,
  onRemove() {
    this.removed = true;
  },
  getBoundingBox: () => null,
  lastUpdate: null as unknown,
  partialUpdate(updates: unknown) {
    this.lastUpdate = updates;
  },
});

const makeHost = () => ({
  draws: 0,
  updates: 0,
  commits: 0,
  interacting: false,
  events: [] as any[],
  tools: new Map<
    string,
    { import: (e: any) => any; validateData?: (data: unknown) => string | null }
  >(),
  requestUpdate() {
    this.updates++;
  },
  draw() {
    this.draws++;
  },
  dispatchEvent(e: any) {
    this.events.push(e.detail);
    return true;
  },
  commitHistory() {
    this.commits++;
  },
  isInteracting() {
    return this.interacting;
  },
  getToolInstance(type: string) {
    return this.tools.get(type);
  },
});

/** Build a store pre-populated with items of the given ids. */
const storeWith = (...ids: string[]) => {
  const host = makeHost();
  const store = new ItemStore(host as any);
  ids.forEach((id) => store.addItem(makeItem(id) as any));
  const ids0 = () => store.getItems().map((i) => i.getId());
  return { host, store, ids0 };
};

// --- Add / remove ----------------------------------------------------------

test("addItem appends, draws, emits an add event and commits when idle", () => {
  const host = makeHost();
  const store = new ItemStore(host as any);
  store.addItem(makeItem("a") as any);

  assert.deepEqual(
    store.getItems().map((i) => i.getId()),
    ["a"]
  );
  assert.equal(host.draws, 1);
  // Once before (what was pending is a step of its own), once after.
  assert.equal(host.commits, 2);
  assert.equal(host.events.length, 1);
  assert.equal(host.events[0].type, "add");
});

test("addItem during an interaction does not commit (deferred to the end)", () => {
  const host = makeHost();
  host.interacting = true;
  const store = new ItemStore(host as any);
  store.addItem(makeItem("a") as any);
  assert.equal(host.commits, 0);
});

test("addItem with sendEvent=false stays silent", () => {
  const host = makeHost();
  const store = new ItemStore(host as any);
  store.addItem(makeItem("a") as any, false);
  assert.equal(host.events.length, 0);
  // A remote add is not recorded as a local undo step.
  assert.equal(host.commits, 0);
});

test("removeItemById removes, runs onRemove, emits and commits", () => {
  const { host, store } = storeWith("a", "b");
  host.events.length = 0;
  host.commits = 0;
  const b = store.getItemById("b") as any;

  store.removeItemById("b", true);

  assert.deepEqual(
    store.getItems().map((i) => i.getId()),
    ["a"]
  );
  assert.equal(b.removed, true);
  assert.equal(host.events.at(-1).type, "remove");
  // Once before (what was pending is a step of its own), once after.
  assert.equal(host.commits, 2);
});

test("removeItemById is a no-op for an unknown id", () => {
  const { host, store } = storeWith("a");
  host.events.length = 0;
  store.removeItemById("nope", true);
  assert.equal(store.getItems().length, 1);
  assert.equal(host.events.length, 0);
});

test("removeItemById during an interaction does not commit", () => {
  const { host, store } = storeWith("a");
  host.commits = 0;
  host.interacting = true;
  store.removeItemById("a", true);
  assert.equal(host.commits, 0);
});

// --- Update ----------------------------------------------------------------

test("partialItemUpdateById forwards the patch and emits a partial-update", () => {
  const { host, store } = storeWith("a");
  host.events.length = 0;
  store.partialItemUpdateById("a", { x: 1 } as any);
  const a = store.getItemById("a") as any;
  assert.deepEqual(a.lastUpdate, { x: 1 });
  assert.equal(host.events.at(-1).type, "partial-update");
});

// --- Selection / hover -----------------------------------------------------

test("selection round-trips and requests an update", () => {
  const { host, store } = storeWith("a", "b");
  host.updates = 0;
  store.setSelectedItemId("b");
  assert.equal(host.updates, 1);
  assert.equal(store.getSelectedItemId(), "b");
  assert.equal((store.getSelectedItem() as any).getId(), "b");

  store.setSelectedItemId(null);
  assert.equal(store.getSelectedItem(), null);
});

test("several items can be selected, ignoring unknown and repeated ids", () => {
  const { store } = storeWith("a", "b", "c");
  store.setSelectedItemIds(["c", "a", "ghost", "c"]);
  assert.deepEqual(store.getSelectedItemIds(), ["c", "a"]);
  // In stacking order, whatever the order they were selected in.
  assert.deepEqual(
    store.getSelectedItems().map((i) => i.getId()),
    ["a", "c"]
  );
  assert.equal(store.isItemSelected("a"), true);
  assert.equal(store.isItemSelected("b"), false);
  // "The" selected item only exists when exactly one is selected.
  assert.equal(store.getSelectedItemId(), null);
  assert.equal(store.getSelectedItem(), null);

  store.setSelectedItemIds([]);
  assert.deepEqual(store.getSelectedItemIds(), []);
});

test("selecting the same items again does not re-render", () => {
  const { host, store } = storeWith("a", "b");
  store.setSelectedItemIds(["a", "b"]);
  host.updates = 0;
  store.setSelectedItemIds(["a", "b"]);
  assert.equal(host.updates, 0);
});

test("removing a selected item takes it out of the selection", () => {
  const { store } = storeWith("a", "b", "c");
  store.setSelectedItemIds(["a", "b"]);
  store.removeItemById("a");
  assert.deepEqual(store.getSelectedItemIds(), ["b"]);
  assert.equal(store.getSelectedItemId(), "b");
});

test("reset clears a multiple selection", () => {
  const { store } = storeWith("a", "b");
  store.setSelectedItemIds(["a", "b"]);
  store.reset();
  assert.deepEqual(store.getSelectedItemIds(), []);
});

test("hover only redraws when the id actually changes", () => {
  const { host, store } = storeWith("a");
  host.draws = 0;
  store.setHoveredItemId("a");
  store.setHoveredItemId("a"); // unchanged -> no extra draw
  assert.equal(host.draws, 1);
  assert.equal((store.getHoveredItem() as any).getId(), "a");
});

// --- Import filtering ------------------------------------------------------

test("importItems keeps items with a known tool and skips unknown ones", () => {
  const host = makeHost();
  host.tools.set("rect", { import: (e: any) => makeItem(e.id, "rect") });
  const store = new ItemStore(host as any);

  const silence = console.error;
  console.error = () => {};
  store.importItems([
    { id: "a", type: "rect", data: {} },
    { id: "b", type: "ghost", data: {} }, // unknown tool -> skipped
    { id: "c", type: "rect", data: {} },
  ] as any);
  console.error = silence;

  assert.deepEqual(
    store.getItems().map((i) => i.getId()),
    ["a", "c"]
  );
});

test("importItems disposes the items it replaces and drops a stale selection", () => {
  const host = makeHost();
  host.tools.set("rect", { import: (e: any) => makeItem(e.id, "rect") });
  const store = new ItemStore(host as any);
  store.importItems([{ id: "a", type: "rect", data: {} }] as any);
  const old = store.getItemById("a") as any;
  store.setSelectedItemId("a");

  store.importItems([{ id: "b", type: "rect", data: {} }] as any);
  assert.equal(old.removed, true);
  assert.equal(store.getSelectedItemId(), null);
});

test("importItems leaves the board untouched when an item throws", () => {
  const host = makeHost();
  host.tools.set("rect", { import: (e: any) => makeItem(e.id, "rect") });
  const store = new ItemStore(host as any);
  store.importItems([{ id: "a", type: "rect", data: {} }] as any);

  assert.throws(() =>
    store.importItems(
      [
        { id: "b", type: "rect", data: {} },
        { id: "c", type: "ghost", data: {} },
      ] as any,
      true
    )
  );
  assert.deepEqual(store.getItems().map((i) => i.getId()), ["a"]);
});

test("malformed entries are skipped", () => {
  const host = makeHost();
  host.tools.set("rect", { import: (e: any) => makeItem(e.id, "rect") });
  const store = new ItemStore(host as any);

  const silence = console.error;
  console.error = () => {};
  store.importItems([
    null,
    "rect",
    { type: "rect", data: {} }, // no id
    { id: "", type: "rect", data: {} },
    { id: "x", type: "rect" }, // no data
    { id: "y", type: "rect", data: [] },
    { id: "ok", type: "rect", data: {} },
  ] as any);
  assert.equal(store.importItem(null as any), null);
  console.error = silence;

  assert.deepEqual(store.getItems().map((i) => i.getId()), ["ok"]);
});

test("importing an id that already exists replaces the item", () => {
  const host = makeHost();
  host.tools.set("rect", { import: (e: any) => makeItem(e.id, "rect") });
  const store = new ItemStore(host as any);
  store.importItem({ id: "a", type: "rect", data: {} } as any);
  const first = store.getItemById("a") as any;
  store.importItem({ id: "a", type: "rect", data: {} } as any);

  assert.equal(store.getItems().length, 1);
  assert.equal(first.removed, true);
});

test("putItem replaces in place or inserts at the index, with events", () => {
  const { host, store, ids0 } = storeWith("a", "c");
  host.tools.set("rect", { import: (e: any) => makeItem(e.id, "rect") });
  host.events.length = 0;

  store.putItem({ id: "b", type: "rect", data: {} } as any, 1);
  assert.deepEqual(ids0(), ["a", "b", "c"]);
  store.putItem({ id: "a", type: "rect", data: {} } as any);
  assert.deepEqual(ids0(), ["a", "b", "c"]);

  assert.deepEqual(
    host.events.map((e) => e.type),
    ["add", "update"]
  );
  assert.deepEqual(host.events[1].item, { id: "a", type: "rect", data: {} });
});

test("update events carry the exported item, and updates accept it", () => {
  const { host, store } = storeWith("a");
  host.tools.set("mock", { import: (e: any) => makeItem(e.id) });
  host.events.length = 0;
  const old = store.getItemById("a") as any;

  // Exported JSON, as received from a peer's `update` event.
  store.updateItemById("a", { id: "a", type: "mock", data: {} } as any, true);
  assert.equal(old.removed, true);
  assert.deepEqual(host.events.at(-1), {
    type: "update",
    itemId: "a",
    item: { id: "a", type: "mock", data: {} },
  });
});

test("an update that carries another item's id is refused", () => {
  const { host, store, ids0 } = storeWith("a", "b");
  host.tools.set("mock", { import: (e: any) => makeItem(e.id) });
  host.events.length = 0;
  const error = console.error;
  console.error = () => {};
  try {
    store.updateItem("a", { id: "b", type: "mock", data: {} } as any);
    store.updateItemById("a", makeItem("b") as any, true);
  } finally {
    console.error = error;
  }
  assert.deepEqual(ids0(), ["a", "b"]);
  assert.equal(host.events.length, 0);
});

test("a local step first records what was pending, as a step of its own", () => {
  const { host, store } = storeWith("a", "b", "c");
  // What each commit sees: the board before and after the change.
  const seen: string[][] = [];
  host.commitHistory = () => {
    seen.push(store.getItems().map((i) => i.getId()));
  };
  store.removeItemById("b", true);
  store.moveItemToIndex("c", 0);
  store.applyItemsOrder(["a", "c"], true);
  store.addItem(makeItem("d") as any);
  assert.deepEqual(seen, [
    ["a", "b", "c"],
    ["a", "c"],
    ["a", "c"],
    ["c", "a"],
    ["c", "a"],
    ["a", "c"],
    ["a", "c"],
    ["a", "c", "d"],
  ]);
});

test("importItem throws for an unknown tool when shouldThrow is set", () => {
  const host = makeHost();
  const store = new ItemStore(host as any);
  assert.throws(
    () => store.importItem({ id: "a", type: "ghost", data: {} } as any, true),
    /Tool not found: ghost/
  );
});

// --- Validation -------------------------------------------------------------

/** A tool whose items need a numeric `x` in their data. */
const strictTool = () => ({
  import: (e: any) => ({ ...makeItem(e.id, "dot"), data: e.data }),
  validateData: (data: any) =>
    typeof data?.x === "number" ? null : "data.x must be a number",
});

test("an item whose data the tool refuses is skipped, or throws", () => {
  const host = makeHost();
  host.tools.set("dot", strictTool());
  const store = new ItemStore(host as any);

  const errors: string[] = [];
  const log = console.error;
  console.error = (message: string) => errors.push(message);
  store.importItems([
    { id: "good", type: "dot", data: { x: 1 } },
    { id: "bad", type: "dot", data: { x: "1" } },
  ] as any);
  assert.equal(store.importItem({ id: "bad", type: "dot", data: {} } as any), null);
  console.error = log;

  assert.deepEqual(store.getItems().map((i) => i.getId()), ["good"]);
  assert.match(errors[0], /Invalid dot item "bad": data.x must be a number/);
  assert.throws(
    () => store.importItem({ id: "bad", type: "dot", data: {} } as any, true),
    /Invalid dot item "bad"/
  );
  // A full replacement given as exported JSON is checked too.
  console.error = () => {};
  store.updateItem("good", { id: "good", type: "dot", data: { x: null } } as any);
  console.error = log;
  assert.deepEqual((store.getItemById("good") as any).data, { x: 1 });
});

test("a silent partial update is checked against what the item would become", () => {
  const host = makeHost();
  host.tools.set("dot", strictTool());
  const store = new ItemStore(host as any);
  const item = {
    ...makeItem("d", "dot"),
    export: () => ({ id: "d", type: "dot", data: { x: 1, y: 2 } }),
  };
  store.addItem(item as any, false);

  const log = console.error;
  console.error = () => {};
  store.partialItemUpdateById("d", { x: "oops" } as any, false);
  console.error = log;
  assert.equal(item.lastUpdate, null);

  store.partialItemUpdateById("d", { y: 5 } as any, false);
  assert.deepEqual(item.lastUpdate, { y: 5 });
});

test("the board's own partial updates are not checked", () => {
  const host = makeHost();
  host.tools.set("dot", {
    ...strictTool(),
    validateData: () => {
      throw new Error("must not be called");
    },
  });
  const store = new ItemStore(host as any);
  const item = makeItem("d", "dot");
  store.addItem(item as any);
  store.partialItemUpdateById("d", { x: 2 } as any);
  assert.deepEqual(item.lastUpdate, { x: 2 });
});

// --- Stacking order (z-order) ----------------------------------------------

test("moveItemToIndex moves an item and reports the new order", () => {
  const { host, store, ids0 } = storeWith("a", "b", "c");
  host.events.length = 0;
  store.moveItemToIndex("a", 2);
  assert.deepEqual(ids0(), ["b", "c", "a"]);
  const ev = host.events.at(-1);
  assert.equal(ev.type, "reorder");
  assert.deepEqual(ev.order, ["b", "c", "a"]);
});

test("moveItemToIndex clamps out-of-range targets", () => {
  {
    const { store, ids0 } = storeWith("a", "b", "c");
    store.moveItemToIndex("a", 99);
    assert.deepEqual(ids0(), ["b", "c", "a"]);
  }
  {
    const { store, ids0 } = storeWith("a", "b", "c");
    store.moveItemToIndex("c", -5);
    assert.deepEqual(ids0(), ["c", "a", "b"]);
  }
});

test("moveItemToIndex is a no-op when the target equals the current index", () => {
  const { host, store, ids0 } = storeWith("a", "b", "c");
  host.events.length = 0;
  host.commits = 0;
  store.moveItemToIndex("b", 1);
  assert.deepEqual(ids0(), ["a", "b", "c"]);
  assert.equal(host.events.length, 0);
  assert.equal(host.commits, 0);
});

test("forward / backward / front / back move by the expected amount", () => {
  const { store, ids0 } = storeWith("a", "b", "c");
  store.moveItemForward("a"); // [b, a, c]
  assert.deepEqual(ids0(), ["b", "a", "c"]);
  store.moveItemBackward("a"); // [a, b, c]
  assert.deepEqual(ids0(), ["a", "b", "c"]);
  store.bringItemToFront("a"); // [b, c, a]
  assert.deepEqual(ids0(), ["b", "c", "a"]);
  store.sendItemToBack("a"); // [a, b, c]
  assert.deepEqual(ids0(), ["a", "b", "c"]);
});

test("applyItemsOrder reorders by id and appends unreferenced items", () => {
  const { store, ids0 } = storeWith("a", "b", "c");
  // Only "c" is referenced: it moves to the front, the rest keep their order.
  store.applyItemsOrder(["c"]);
  assert.deepEqual(ids0(), ["c", "a", "b"]);

  store.applyItemsOrder(["a", "b", "c"]);
  assert.deepEqual(ids0(), ["a", "b", "c"]);

  // Unknown ids in the order are ignored.
  store.applyItemsOrder(["b", "zzz", "a"]);
  assert.deepEqual(ids0(), ["b", "a", "c"]);
});

test("applyItemsOrder emits a reorder event only when asked", () => {
  const { host, store } = storeWith("a", "b", "c");
  host.events.length = 0;
  store.applyItemsOrder(["c", "b", "a"]); // sendEvent defaults to false here
  assert.equal(host.events.length, 0);

  store.applyItemsOrder(["a", "b", "c"], true);
  assert.equal(host.events.at(-1).type, "reorder");
});

// --- Limits and malformed arguments ----------------------------------------

/** Run `fn` with console warnings and errors silenced; returns them. */
const quietly = (fn: () => void): string[] => {
  const said: string[] = [];
  const { warn, error } = console;
  console.warn = console.error = (message: string) => said.push(message);
  try {
    fn();
  } finally {
    Object.assign(console, { warn, error });
  }
  return said;
};

test("adding an item with an id already on the board replaces it", () => {
  const { host, store, ids0 } = storeWith("a", "b");
  const first = store.getItemById("a") as any;
  host.events.length = 0;
  const again = makeItem("a");
  store.addItem(again as any);
  assert.deepEqual(ids0(), ["a", "b"]);
  assert.equal(store.getItemById("a"), again);
  assert.equal(first.removed, true);
  assert.equal(host.events.at(-1).type, "update");
  // The very same item twice is not disposed.
  store.addItem(again as any, false);
  assert.equal(again.removed, false);
  assert.deepEqual(ids0(), ["a", "b"]);
});

test("setItems keeps one item per id, the last one", () => {
  const host = makeHost();
  const store = new ItemStore(host as any);
  const [a1, b, a2] = [makeItem("a"), makeItem("b"), makeItem("a")];
  store.setItems([a1, b, a2, null] as any);
  // Where the first one was.
  assert.deepEqual(store.getItems(), [a2, b]);
  assert.equal(a1.removed, true);
  assert.equal(a2.removed, false);
});

test("a board holds at most MAX_ITEMS items", () => {
  const host = makeHost();
  host.tools.set("rect", { import: (e: any) => makeItem(e.id, "rect") });
  const store = new ItemStore(host as any);
  const exported = (count: number) =>
    Array.from({ length: count }, (_, i) => ({
      id: `i${i}`,
      type: "rect",
      data: {},
    }));
  // A list of more is refused as a whole, and the board is left as it was.
  store.importItems(exported(2) as any);
  const said = quietly(() => {
    assert.equal(store.importItems(exported(MAX_ITEMS + 1) as any), false);
  });
  assert.equal(store.getItems().length, 2);
  assert.match(said[0], new RegExp(`at most ${MAX_ITEMS}`));
  assert.throws(
    () => store.importItems(exported(MAX_ITEMS + 1) as any, true),
    /at most/
  );
  assert.equal(
    quietly(() =>
      store.setItems(exported(MAX_ITEMS + 1).map((e) => makeItem(e.id)) as any)
    ).length,
    1
  );
  assert.equal(store.getItems().length, 2);

  // A full board takes no new item, from a peer or its own tools.
  assert.equal(store.importItems(exported(MAX_ITEMS) as any), true);
  quietly(() => {
    assert.equal(store.addItem(makeItem("new") as any), false);
    assert.equal(store.addItem(makeItem("new") as any, false), false);
    assert.equal(
      store.importItem({ id: "new", type: "rect", data: {} } as any),
      null
    );
  });
  assert.equal(store.getItems().length, MAX_ITEMS);
  // Replacing an item it holds is fine.
  assert.notEqual(
    store.importItem({ id: "i0", type: "rect", data: {} } as any),
    null
  );
  assert.equal(store.addItem(makeItem("i1") as any), true);
  assert.equal(store.getItems().length, MAX_ITEMS);
});

test("malformed arguments are ignored rather than thrown on", () => {
  const { store, ids0 } = storeWith("a", "b");
  const said = quietly(() => {
    store.partialItemUpdateById("a", null as any);
    store.partialItemUpdateById("a", null as any, false);
    store.partialItemUpdateById("a", 3 as any);
    store.updateItem("a", null as any);
    store.updateItemById("a", undefined as any, true);
    store.applyItemsOrder(undefined as any);
    store.applyItemsOrder({} as any);
    assert.equal(store.importItems(null as any), false);
    assert.equal(store.importItems({} as any), false);
    assert.equal(store.setItems(undefined as any), false);
    assert.equal(store.addItem(null as any), false);
    assert.equal(store.addItem({ id: "x" } as any), false);
  });
  assert.ok(said.length > 0);
  assert.deepEqual(ids0(), ["a", "b"]);
  assert.equal((store.getItemById("a") as any).lastUpdate, null);
});

// --- Large boards, live updates and held-back items ------------------------

/** An item with real data, that `update()` and `partialUpdate()` change. */
const makeDataItem = (id: string, data: Record<string, unknown>, type = "text") => ({
  ...makeItem(id, type),
  data,
  export() {
    return { id, type, data: { ...this.data } };
  },
  update(next: Record<string, unknown>) {
    this.data = { ...next };
  },
  partialUpdate(updates: Record<string, unknown>) {
    this.data = { ...this.data, ...updates };
  },
});

test("finding, selecting and removing items does not slow down with their number", () => {
  const ids = Array.from({ length: 5000 }, (_, i) => `i${i}`);
  const { host, store } = storeWith(...ids);
  host.events.length = 0;
  const start = performance.now();
  store.setSelectedItemIds(ids);
  for (const id of ids) {
    store.removeItemById(id, true);
  }
  // Quadratic or worse, as before, took seconds.
  assert.ok(performance.now() - start < 1000);
  assert.equal(store.getItems().length, 0);
  assert.deepEqual(store.getSelectedItemIds(), []);
  assert.equal(host.events.length, 5000);
});

test("indexes follow insertions, removals and reorders", () => {
  const { store } = storeWith("a", "b", "c");
  store.removeItemById("a");
  assert.equal(store.getItemIndexById("c"), 1);
  store.moveItemToIndex("c", 0);
  assert.deepEqual(store.getOrder(), ["c", "b"]);
  assert.equal(store.getItemIndexById("b"), 1);
  assert.equal(store.getItemById("a"), null);
  assert.equal(store.getItemIndexById("a"), null);
});

test("an item's state is kept until the store changes the item", () => {
  const { store } = storeWith();
  store.addItem(makeDataItem("t", { content: "a", options: { size: 1 } }) as any);
  const state = store.getItemState("t");
  assert.equal(store.getItemState("t"), state);
  // Later changes to the item do not reach a state already handed out.
  (store.getItemById("t") as any).data.options.size = 9;
  assert.deepEqual((state as any).data.options, { size: 1 });

  store.partialItemUpdateById("t", { content: "b" } as any);
  assert.notEqual(store.getItemState("t"), state);
  assert.equal((store.getItemState("t") as any).data.content, "b");
});

test("a whole update of an item of the same type changes the live item", () => {
  const host = makeHost();
  host.tools.set("text", { import: (e: any) => makeDataItem(e.id, e.data) });
  const store = new ItemStore(host as any);
  store.importItem({ id: "t", type: "text", data: { content: "a" } } as any);
  const live = store.getItemById("t") as any;

  store.importItem({ id: "t", type: "text", data: { content: "b" } } as any);
  store.updateItem("t", { id: "t", type: "text", data: { content: "c" } } as any);
  store.putItem({ id: "t", type: "text", data: { content: "d" } } as any);
  // Same instance, never disposed (an open editor stays open).
  assert.equal(store.getItemById("t"), live);
  assert.equal(live.removed, false);
  assert.deepEqual(live.data, { content: "d" });
  assert.equal(host.events.at(-1).type, "update");
});

test("several items changed at once make one event each", () => {
  const { host, store } = storeWith("a", "b");
  host.events.length = 0;
  host.updates = 0;
  store.partialUpdateItems([
    { itemId: "a", updates: { x: 1 } as any },
    { itemId: "b", updates: { x: 2 } as any },
    { itemId: "ghost", updates: { x: 3 } as any },
  ]);
  // One pass: one re-render, however many items.
  assert.equal(host.updates, 1);
  assert.deepEqual(host.events, [
    { type: "partial-update", itemId: "a", updates: { x: 1 } },
    { type: "partial-update", itemId: "b", updates: { x: 2 } },
  ]);
  assert.deepEqual((store.getItemById("b") as any).lastUpdate, { x: 2 });
});

test("a blank item reaches peers only once it holds something", () => {
  const host = makeHost();
  host.tools.set("text", {
    import: () => null,
    isBlankData: (data: any) => data.content.trim() === "",
  } as any);
  const store = new ItemStore(host as any);
  store.addItem(makeDataItem("t", { content: "" }) as any);
  store.partialItemUpdateById("t", { content: " " } as any);
  assert.equal(host.events.length, 0);

  store.partialItemUpdateById("t", { content: " a" } as any);
  store.partialItemUpdateById("t", { content: " ab" } as any);
  assert.deepEqual(
    host.events.map((e) => e.type),
    ["add", "partial-update"]
  );
  assert.deepEqual(host.events[0].item.data, { content: " a" });

  // Discarded while still blank: nothing goes out at all.
  host.events.length = 0;
  store.addItem(makeDataItem("u", { content: "" }) as any);
  store.removeItemById("u", true);
  assert.equal(host.events.length, 0);
});

test("reorders inside a batch or a gesture are part of its step", () => {
  const { host, store } = storeWith("a", "b", "c");
  host.commits = 0;
  host.interacting = true;
  store.moveItemToIndex("c", 0);
  store.applyItemsOrder(["a", "b", "c"], true);
  assert.equal(host.commits, 0);
  assert.equal(host.events.at(-1).type, "reorder");
});
