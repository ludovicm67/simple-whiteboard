import { test } from "node:test";
import assert from "node:assert/strict";
import { HistoryController } from "../src/controllers/history.ts";

// A fake board holding exported items. It applies `putItem` / `patchItem` /
// `removeItemById` / `applyItemsOrder` like the real store, and records the
// events those emit, so the tests can check both the board and what peers
// would receive. An item is replaced by a new object whenever it changes, so
// its state is the same object as long as it does not.

type Item = { id: string; type: string; data: { v: number; [key: string]: unknown } };

const item = (id: string, v = 1, more = {}): Item => ({
  id,
  type: "rect",
  data: { v, ...more },
});

const makeHost = () => ({
  items: [] as Item[],
  events: [] as any[],
  getOrder() {
    return this.items.map((i) => i.id);
  },
  getItemState(id: string) {
    return this.items.find((i) => i.id === id) ?? null;
  },
  patchItem(id: string, updates: object) {
    const at = this.items.findIndex((i) => i.id === id);
    if (at === -1) return false;
    const next = this.items[at];
    this.items[at] = { ...next, data: { ...next.data, ...updates } };
    this.events.push({ type: "partial-update", itemId: id, updates });
    return true;
  },
  putItem(next: Item, index?: number) {
    const at = this.items.findIndex((i) => i.id === next.id);
    if (at !== -1) {
      this.items[at] = next;
      this.events.push({ type: "update", itemId: next.id, item: next });
    } else {
      const k = Math.min(Math.max(index ?? this.items.length, 0), this.items.length);
      this.items.splice(k, 0, next);
      this.events.push({ type: "add", item: next });
    }
    return true;
  },
  removeItemById(id: string, sendEvent: boolean) {
    const at = this.items.findIndex((i) => i.id === id);
    if (at === -1) return;
    this.items.splice(at, 1);
    if (sendEvent) this.events.push({ type: "remove", itemId: id });
  },
  applyItemsOrder(order: string[], sendEvent: boolean) {
    const byId = new Map(this.items.map((i) => [i.id, i]));
    this.items = order.map((id) => byId.get(id)!).filter(Boolean);
    if (sendEvent) this.events.push({ type: "reorder", order });
  },
  draw() {},
  requestUpdate() {},
  dispatchEvent(e: any) {
    this.events.push(e.detail);
    return true;
  },
});

type Host = ReturnType<typeof makeHost>;

const setup = (...initial: Item[]) => {
  const host = makeHost();
  host.items = initial;
  const history = new HistoryController(host as any);
  history.reset();
  host.events.length = 0;
  return { host, history };
};

const ids = (host: Host) => host.items.map((i) => i.id);
/** The item events (not the history-changed ones) emitted so far. */
const itemEvents = (host: Host) => host.events.filter((e) => e.type);

/** A local change: edit the board, then commit it as one step. */
const local = (history: HistoryController, edit: () => void) => {
  edit();
  history.commit();
};

/** A remote change: edit the board, then let the history absorb it. */
const remote = (
  history: HistoryController,
  edit: () => void,
  touched: string[] | "all"
) => {
  edit();
  history.absorb(touched);
};

test("reset starts a history that cannot be undone past", () => {
  const { host, history } = setup(item("a"));
  assert.equal(history.canUndo(), false);
  assert.equal(history.canRedo(), false);
  history.reset();
  assert.ok(host.events.some((e) => "canUndo" in e));
});

test("commit records a step only when something changed", () => {
  const { host, history } = setup();
  local(history, () => host.items.push(item("a")));
  assert.equal(history.canUndo(), true);

  const before = host.events.length;
  history.commit();
  assert.equal(host.events.length, before);
});

test("undo removes an added item, and redo puts it back in place", () => {
  const { host, history } = setup(item("a"), item("c"));
  local(history, () => host.items.splice(1, 0, item("b")));

  history.undo();
  assert.deepEqual(ids(host), ["a", "c"]);
  assert.equal(history.canRedo(), true);

  history.redo();
  assert.deepEqual(ids(host), ["a", "b", "c"]);
});

test("undo flushes a pending (uncommitted) change first, so it can be redone", () => {
  const { host, history } = setup();
  host.items.push(item("a")); // not committed
  history.undo();
  assert.deepEqual(ids(host), []);
  history.redo();
  assert.deepEqual(ids(host), ["a"]);
});

test("undo never removes an item a peer added", () => {
  const { host, history } = setup();
  local(history, () => host.items.push(item("a")));
  remote(history, () => host.items.push(item("r")), ["r"]);
  local(history, () => host.items.push(item("b")));

  history.undo();
  history.undo();
  assert.deepEqual(ids(host), ["r"]);
  assert.equal(
    itemEvents(host).some((e) => e.type === "remove" && e.itemId === "r"),
    false
  );
});

test("a remote change is not folded into the next local step", () => {
  const { host, history } = setup(item("a"), item("r"));
  // A local edit still in progress when the peer's change arrives.
  host.items[0] = item("a", 2);
  remote(history, () => (host.items[1] = item("r", 2)), ["r"]);
  history.commit();

  history.undo();
  assert.deepEqual(host.items, [item("a", 1), item("r", 2)]);
});

test("a peer's whole-board sync keeps the local steps", () => {
  const { host, history } = setup();
  local(history, () => host.items.push(item("a")));
  remote(history, () => (host.items = [item("a"), item("r")]), "all");
  assert.equal(history.canUndo(), true);

  history.undo();
  assert.deepEqual(ids(host), ["r"]);
});

test("undo restores the previous version of an updated item", () => {
  const { host, history } = setup(item("a", 1));
  local(history, () => (host.items[0] = item("a", 2)));

  history.undo();
  assert.deepEqual(host.items, [item("a", 1)]);
  // Only the field that changed goes back, for peers too.
  assert.deepEqual(itemEvents(host).at(-1), {
    type: "partial-update",
    itemId: "a",
    updates: { v: 1 },
  });
});

test("undo keeps a peer's later change to another field", () => {
  const { host, history } = setup(item("a", 1, { text: "" }));
  // This user moves it; a peer then types into it.
  local(history, () => (host.items[0] = item("a", 2, { text: "" })));
  remote(history, () => (host.items[0] = item("a", 2, { text: "hi" })), ["a"]);

  history.undo();
  assert.deepEqual(host.items, [item("a", 1, { text: "hi" })]);
  history.redo();
  assert.deepEqual(host.items, [item("a", 2, { text: "hi" })]);
});

test("undo keeps a peer's later change to the same field", () => {
  const { host, history } = setup(item("a", 1, { text: "a" }));
  local(history, () => (host.items[0] = item("a", 1, { text: "ab" })));
  remote(history, () => (host.items[0] = item("a", 1, { text: "abc" })), ["a"]);

  history.undo();
  assert.equal(host.items[0].data.text, "abc");
  // Nothing of this user's left to take back there.
  assert.equal(history.canRedo(), false);
});

test("undo leaves options a peer changed since as the peer left them", () => {
  const options = (stroke: string, fill: string) => ({ options: { stroke, fill } });
  const { host, history } = setup(item("a", 1, options("red", "none")));
  local(history, () => (host.items[0] = item("a", 2, options("red", "blue"))));
  remote(history, () => (host.items[0] = item("a", 2, options("green", "blue"))), ["a"]);

  history.undo();
  assert.equal(host.items[0].data.v, 1);
  assert.deepEqual(host.items[0].data.options, { stroke: "green", fill: "blue" });
});

test("undo takes away a field the change added, with a whole update", () => {
  const { host, history } = setup(item("a", 1));
  local(history, () => (host.items[0] = item("a", 1, { rotation: 90 })));

  history.undo();
  assert.deepEqual(host.items, [item("a", 1)]);
  assert.equal(itemEvents(host).at(-1).type, "update");
});

test("steps share the states of items that did not change", () => {
  const big = "x".repeat(1000);
  const { host, history } = setup(item("p", 1, { src: big }), item("q"));
  const before = host.items[0];
  local(history, () => (host.items[1] = item("q", 2)));
  local(history, () => (host.items[0] = { ...before, data: { ...before.data, v: 2 } }));
  history.undo();
  // The picture's source came back as the very same string, not a copy, and
  // only its position was sent.
  assert.equal(host.items[0].data.src, big);
  assert.deepEqual(itemEvents(host).at(-1), {
    type: "partial-update",
    itemId: "p",
    updates: { v: 1 },
  });
});

test("undoing an update of an item a peer deleted does not bring it back", () => {
  const { host, history } = setup(item("a", 1));
  local(history, () => (host.items[0] = item("a", 2)));
  remote(history, () => (host.items = []), ["a"]);

  history.undo();
  assert.deepEqual(ids(host), []);
  // Nothing left that would change anything.
  assert.equal(history.canUndo(), false);
});

test("undoing a removal puts the item back between its old neighbours", () => {
  const { host, history } = setup(item("a"), item("b"), item("c"));
  local(history, () => host.items.splice(1, 1));
  remote(history, () => host.items.push(item("x")), ["x"]);

  history.undo();
  assert.deepEqual(ids(host), ["a", "b", "c", "x"]);
});

test("undoing a removal below other items tells peers where it goes", () => {
  const { host, history } = setup(item("a"), item("b"), item("c"));
  local(history, () => host.items.splice(1, 1));
  host.events.length = 0;
  history.undo();
  assert.deepEqual(ids(host), ["a", "b", "c"]);
  // An `add` carries no position: peers put it on top, then the order.
  assert.deepEqual(
    itemEvents(host).map((e) => e.type),
    ["add", "reorder"]
  );
  assert.deepEqual(itemEvents(host)[1].order, ["a", "b", "c"]);
});

test("undoing a removal of the top item sends no order", () => {
  const { host, history } = setup(item("a"), item("b"));
  local(history, () => host.items.splice(1, 1));
  host.events.length = 0;
  history.undo();
  assert.deepEqual(
    itemEvents(host).map((e) => e.type),
    ["add"]
  );
});

test("an item the board refuses to put back is not taken as restored", () => {
  const { host, history } = setup(item("a", 1));
  local(history, () => (host.items[0] = item("a", 2)));
  // The board now refuses the old version (say it no longer validates).
  host.putItem = () => false;
  host.patchItem = () => false;
  history.undo();
  assert.equal(host.items[0].data.v, 2);
  // A step that changes nothing is dropped, rather than counted as undone.
  assert.equal(history.canRedo(), false);
  // And the board as it is stays the known state: nothing new to record.
  history.commit();
  assert.equal(history.canUndo(), false);
});

test("a local change not yet committed can already be undone", () => {
  const { host, history } = setup(item("a", 1));
  assert.equal(history.canUndo(), false);
  host.items[0] = item("a", 2);
  history.noteChange();
  assert.equal(history.canUndo(), true);
  const changed = host.events.filter((e) => "canUndo" in e);
  assert.deepEqual(changed.at(-1), { canUndo: true, canRedo: false });

  history.undo();
  assert.equal(host.items[0].data.v, 1);
  assert.equal(history.canRedo(), true);
});

test("a noted change that changed nothing leaves nothing to undo", () => {
  const { history } = setup(item("a", 1));
  history.noteChange();
  assert.equal(history.canUndo(), true);
  history.commit();
  assert.equal(history.canUndo(), false);
});

test("undoing a reorder only moves that item back", () => {
  const { host, history } = setup(item("a"), item("b"), item("c"));
  local(history, () => host.applyItemsOrder(["b", "c", "a"], false));
  remote(history, () => host.items.push(item("x")), ["x"]);

  history.undo();
  assert.deepEqual(ids(host), ["a", "b", "c", "x"]);
  assert.deepEqual(itemEvents(host).at(-1), {
    type: "reorder",
    order: ["a", "b", "c", "x"],
  });
});

test("undo and redo emit item events, never a whole-board 'set'", () => {
  const { host, history } = setup(item("a", 1));
  local(history, () => {
    host.items[0] = item("a", 2);
    host.items.push(item("b"));
  });
  history.undo();
  history.redo();

  const types = itemEvents(host).map((e) => e.type);
  assert.equal(types.includes("set"), false);
  assert.deepEqual([...types].sort(), [
    "add",
    "partial-update",
    "partial-update",
    "remove",
  ]);
});

test("a fresh change after an undo discards the redo branch", () => {
  const { host, history } = setup();
  local(history, () => host.items.push(item("a")));
  history.undo();
  assert.equal(history.canRedo(), true);
  local(history, () => host.items.push(item("b")));
  assert.equal(history.canRedo(), false);
});

test("an undo that throws does not stop history recording", () => {
  const { host, history } = setup(item("a", 1));
  local(history, () => (host.items[0] = item("a", 2)));

  const patchItem = host.patchItem;
  host.patchItem = () => {
    host.patchItem = patchItem;
    throw new Error("bad item");
  };
  assert.throws(() => history.undo(), /bad item/);
  assert.equal(history.isApplying, false);

  local(history, () => host.items.push(item("b")));
  assert.equal(history.canUndo(), true);
  history.undo();
  assert.deepEqual(ids(host), ["a"]);
});

test("only the 50 most recent steps are kept", () => {
  const { host, history } = setup();
  for (let i = 0; i < 60; i++) {
    local(history, () => host.items.push(item(`i${i}`)));
  }
  let undone = 0;
  while (history.canUndo()) {
    history.undo();
    undone++;
  }
  assert.equal(undone, 50);
  assert.equal(host.items.length, 10);
});

// Items whose `v` is 0 are blank, like a text without characters.
const blankSetup = (...initial: Item[]) => {
  const host = Object.assign(makeHost(), {
    isBlank: (i: Item) => i.data.v === 0,
  });
  host.items = initial;
  const history = new HistoryController(host as any);
  history.reset();
  host.events.length = 0;
  return { host, history };
};
const v = (host: Host, id: string) => host.items.find((i) => i.id === id)?.data.v;
const discard = (host: Host, history: HistoryController, id: string) =>
  history.discard(id, () => host.removeItemById(id, true));

test("an item added blank and then discarded leaves nothing to undo", () => {
  const { host, history } = blankSetup(item("a"));
  local(history, () => host.putItem(item("b", 0)));
  // Typed into, then emptied again, then discarded.
  host.putItem(item("b", 2));
  history.noteChange();
  host.putItem(item("b", 0));
  discard(host, history, "b");
  assert.equal(history.canUndo(), false);
  history.commit();
  assert.equal(history.canUndo(), false);
  assert.deepEqual(ids(host), ["a"]);
  assert.deepEqual(itemEvents(host).at(-1), { type: "remove", itemId: "b" });
});

test("a discarded item comes back as it was before it was emptied", () => {
  const { host, history } = blankSetup(item("a"));
  local(history, () => host.putItem(item("b", 0)));
  // Filling it in is part of adding it: one step.
  local(history, () => host.putItem(item("b", 3)));
  local(history, () => host.putItem(item("a", 2)));
  // Emptied, recorded on its own (a click elsewhere), then discarded.
  local(history, () => host.putItem(item("b", 0)));
  discard(host, history, "b");
  history.undo();
  assert.deepEqual(ids(host), ["a", "b"]);
  assert.equal(v(host, "b"), 3);
  history.undo();
  assert.equal(v(host, "a"), 1);
  history.undo();
  assert.deepEqual(ids(host), ["a"]);
  assert.equal(history.canUndo(), false);
  history.redo();
  assert.equal(v(host, "b"), 3);
});

test("discarding an item does not cut short a change in progress", () => {
  const { host, history } = blankSetup(item("a"));
  local(history, () => host.putItem(item("b", 0)));
  // A drag of "a" has started (not recorded yet) when "b" is discarded.
  host.putItem(item("a", 5));
  history.noteChange();
  discard(host, history, "b");
  assert.equal(history.canUndo(), true);
  host.putItem(item("a", 6));
  history.commit();
  history.undo();
  // The whole drag is one step, and "b" does not come back.
  assert.deepEqual(ids(host), ["a"]);
  assert.equal(v(host, "a"), 1);
  assert.equal(history.canUndo(), false);
});

test("a blank item taken back by undo is not added again by redo", () => {
  const { host, history } = blankSetup(item("a"));
  local(history, () => host.putItem(item("a", 2)));
  local(history, () => host.putItem(item("b", 0)));
  history.undo();
  assert.deepEqual(ids(host), ["a"]);
  assert.equal(history.canRedo(), false);
  history.undo();
  assert.equal(v(host, "a"), 1);
  history.redo();
  assert.equal(v(host, "a"), 2);
  assert.deepEqual(ids(host), ["a"]);
});

test("a discarded item that was not blank is removed as a step of its own", () => {
  const { host, history } = setup(item("a"));
  local(history, () => host.putItem(item("b")));
  local(history, () => host.putItem(item("a", 2)));
  discard(host, history, "b");
  history.undo();
  assert.deepEqual(ids(host), ["a", "b"]);
  history.undo();
  assert.equal(v(host, "a"), 1);
});
