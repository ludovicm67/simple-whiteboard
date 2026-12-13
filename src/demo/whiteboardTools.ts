/**
 * The WebMCP tools of the demo page: what a browser agent can do with the
 * board (read it, look at it, draw on it, wait for the user to draw), built
 * on the board's public API only.
 *
 * Demo only: this module is not part of the published package (it is loaded
 * by `app.html` through `src/demo/webmcp.ts`).
 */
import rough from "roughjs";
import type { SimpleWhiteboard } from "../simple-whiteboard";
import type {
  ExportedWhiteboardItem,
  WhiteboardItem,
  WhiteboardItemType,
} from "../lib/item";
import type { WhiteboardTool } from "../lib/tool";
import type { BoundingRect, Point } from "../lib/types";
// Used to render a region off screen, the way the board's own PNG export does
// (its region renderer is private). `drawItemSafely` is public as `ItemLib`.
import { CoordsContext } from "../lib/coords";
import { drawItemSafely } from "../lib/item";
import { COORDINATES_NOTE, TOOL_DOCS, genericToolDoc } from "./toolDocs";
import { edgePath, layoutDiagram, type NodeShape } from "./diagramLayout";

// --- Shapes shared with the WebMCP adapter ----------------------------------

/** A piece of a tool result, as MCP tool results have them. */
export type ResultContent =
  | { type: "text"; text: string }
  | { type: "image"; data: string; mimeType: string };

/** What a tool returns: MCP-style content, flagged when it is an error. */
export interface ToolResult {
  content: ResultContent[];
  isError?: boolean;
}

/** A tool as the demo defines it, before it is handed to WebMCP. */
export interface DemoTool {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations?: { readOnlyHint?: boolean };
  run(
    input: Record<string, unknown>,
    signal?: AbortSignal
  ): Promise<ToolResult>;
}

type Item = WhiteboardItem<WhiteboardItemType>;
type Tool = WhiteboardTool<Item>;
type Exported = ExportedWhiteboardItem<WhiteboardItemType>;

/** A tool input that is wrong: reported to the agent as an error result. */
class InputError extends Error {}

const ok = (value: unknown): ToolResult => ({
  content: [{ type: "text", text: JSON.stringify(value) }],
});

const fail = (message: string): ToolResult => ({
  content: [{ type: "text", text: `Error: ${message}` }],
  isError: true,
});

// --- Small helpers -----------------------------------------------------------

const round = (n: number): number => Math.round(n * 100) / 100;

const roundRect = (r: BoundingRect): BoundingRect => ({
  x: round(r.x),
  y: round(r.y),
  width: round(r.width),
  height: round(r.height),
});

const intersects = (a: BoundingRect, b: BoundingRect): boolean =>
  a.x <= b.x + b.width &&
  b.x <= a.x + a.width &&
  a.y <= b.y + b.height &&
  b.y <= a.y + a.height;

const unionOf = (boxes: BoundingRect[]): BoundingRect | null => {
  if (boxes.length === 0) {
    return null;
  }
  const x1 = Math.min(...boxes.map((b) => b.x));
  const y1 = Math.min(...boxes.map((b) => b.y));
  const x2 = Math.max(...boxes.map((b) => b.x + b.width));
  const y2 = Math.max(...boxes.map((b) => b.y + b.height));
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
};

const boundsOf = (item: Item): BoundingRect | null => {
  const box = item.getBounds();
  return box && [box.x, box.y, box.width, box.height].every(Number.isFinite)
    ? box
    : null;
};

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** A finite number from the input, or its default. */
const num = (
  value: unknown,
  name: string,
  fallback?: number,
  min = -1_000_000,
  max = 1_000_000
): number => {
  if (value === undefined && fallback !== undefined) {
    return fallback;
  }
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new InputError(`${name} must be a number`);
  }
  if (value < min || value > max) {
    throw new InputError(`${name} must be between ${min} and ${max}`);
  }
  return value;
};

/** A world-space region from the input, if given. */
const regionOf = (value: unknown, name = "region"): BoundingRect | null => {
  if (value === undefined || value === null) {
    return null;
  }
  if (!isObject(value)) {
    throw new InputError(`${name} must be an object {x, y, width, height}`);
  }
  const rect = {
    x: num(value.x, `${name}.x`),
    y: num(value.y, `${name}.y`),
    width: num(value.width, `${name}.width`, undefined, 0),
    height: num(value.height, `${name}.height`, undefined, 0),
  };
  return rect;
};

const stringList = (value: unknown, name: string): string[] => {
  if (value === undefined) {
    return [];
  }
  if (!Array.isArray(value) || value.some((v) => typeof v !== "string")) {
    throw new InputError(`${name} must be an array of strings`);
  }
  return value as string[];
};

const newId = (): string =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `agent-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

/** At most `max` points of a path, evenly picked, first and last kept. */
const samplePath = (path: Point[], max: number): Point[] => {
  if (path.length <= max) {
    return path.map((p) => ({ x: round(p.x), y: round(p.y) }));
  }
  const step = (path.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => {
    const p = path[Math.round(i * step)];
    return { x: round(p.x), y: round(p.y) };
  });
};

/** Numbers rounded to 2 decimals, through objects and arrays. */
const roundDeep = (value: unknown): unknown => {
  if (typeof value === "number") {
    return round(value);
  }
  if (Array.isArray(value)) {
    return value.map(roundDeep);
  }
  if (isObject(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, roundDeep(v)])
    );
  }
  return value;
};

/** JSON Schema of a world-space rectangle. */
const REGION_SCHEMA = {
  type: "object",
  description:
    "A world-space rectangle: top-left corner (x, y) and size, in world units.",
  properties: {
    x: { type: "number" },
    y: { type: "number" },
    width: { type: "number", minimum: 0 },
    height: { type: "number", minimum: 0 },
  },
  required: ["x", "y", "width", "height"],
};

/** How long `wait_for_changes` waits at most, in milliseconds. */
const MAX_WAIT_MS = 300_000;

/** How many of the user's changes `wait_for_changes` can catch up on. */
const MAX_LOGGED_CHANGES = 2000;

/** How many `wait_for_changes` cursors stay valid. */
const MAX_CURSORS = 8;

/** Largest side of a snapshot, in pixels. */
const MAX_SNAPSHOT_SIDE = 2048;

/** A grid drawn by `draw_grid`, kept so marks and changes map to its cells. */
interface Grid {
  id: string;
  x: number;
  y: number;
  size: number;
  rows: number;
  cols: number;
  lineIds: string[];
}

// --- The tools ---------------------------------------------------------------

/**
 * Build the demo's WebMCP tools for a board.
 *
 * @param board The `<simple-whiteboard>` element.
 */
export const createWhiteboardTools = (board: SimpleWhiteboard): DemoTool[] => {
  // --- Telling the agent's own changes from the user's -------------------
  //
  // The board emits `items-updated` synchronously while a change is applied,
  // so changes made while `agentDepth > 0` are the agent's own.
  let agentDepth = 0;
  const asAgent = <T>(change: () => T): T => {
    agentDepth++;
    try {
      return change();
    } finally {
      agentDepth--;
    }
  };
  type Detail = { type?: string; item?: Exported; itemId?: string };
  const userChangeListeners = new Set<(detail: Detail) => void>();
  // The user's recent changes, numbered, so `wait_for_changes` can pick up
  // from a `cursor` it returned and miss nothing made between two calls.
  let revision = 0;
  const changeLog: { revision: number; at: number; detail: Detail }[] = [];
  board.addEventListener("items-updated", (event) => {
    if (agentDepth > 0) {
      return;
    }
    const detail = (event as CustomEvent<Detail>).detail ?? {};
    changeLog.push({ revision: ++revision, at: Date.now(), detail });
    if (changeLog.length > MAX_LOGGED_CHANGES) {
      changeLog.shift();
    }
    userChangeListeners.forEach((listener) => listener(detail));
  });

  const grids = new Map<string, Grid>();
  let gridCount = 0;

  // --- Reading the board ----------------------------------------------------

  /** Every registered tool, found through the tool elements on the page. */
  const registeredTools = (): Map<string, Tool> => {
    const tools = new Map<string, Tool>();
    board.querySelectorAll("*").forEach((element) => {
      const getTool = (element as { getTool?: () => Tool }).getTool;
      if (typeof getTool !== "function") {
        return;
      }
      try {
        const tool = getTool.call(element);
        const name = tool.getName();
        if (board.getToolInstance(name) === tool) {
          tools.set(name, tool);
        }
      } catch {
        // Not registered yet.
      }
    });
    return tools;
  };

  /** Whether a tool draws items that `add_items` can create. */
  const drawsItems = (name: string, tool: Tool): boolean => {
    const doc = TOOL_DOCS[name];
    if (doc) {
      return doc.drawsItems;
    }
    if (tool.isAction()) {
      return false;
    }
    // Tools that draw nothing refuse any data with "… draws no items".
    return !/draws no items/i.test(tool.validateData({}) ?? "");
  };

  /** The visible part of the board, and its centre, in world coordinates. */
  const viewInfo = () => {
    const coords = board.getCoordsContext();
    const size = board.getViewSize();
    const clear = board.getClearViewRect();
    const a = coords.convertFromCanvas(clear.left, clear.top);
    const b = coords.convertFromCanvas(clear.right, clear.bottom);
    const unobstructed = {
      x: a.x,
      y: a.y,
      width: b.x - a.x,
      height: b.y - a.y,
    };
    const viewport = coords.getVisibleWorldRect(size.width, size.height);
    return {
      viewport: roundRect(viewport),
      unobstructedViewport: roundRect(unobstructed),
      center: {
        x: round(viewport.x + viewport.width / 2),
        y: round(viewport.y + viewport.height / 2),
      },
      zoom: round(coords.getZoom()),
    };
  };

  /** The grid cell a point falls in, if any. */
  const gridCellAt = (p: Point) => {
    for (const grid of grids.values()) {
      if (!grid.lineIds.some((id) => board.getItemById(id))) {
        continue;
      }
      const col = Math.floor((p.x - grid.x) / grid.size);
      const row = Math.floor((p.y - grid.y) / grid.size);
      if (row >= 0 && row < grid.rows && col >= 0 && col < grid.cols) {
        return { gridId: grid.id, row, col };
      }
    }
    return undefined;
  };

  /** An item's data, made small: long paths sampled, long strings cut. */
  const compactData = (
    exported: Exported,
    fullPaths: boolean
  ): Record<string, unknown> => {
    const data = { ...(exported.data as Record<string, unknown>) };
    const path = data.path;
    if (Array.isArray(path) && !fullPaths && path.length > 24) {
      data.path = samplePath(path as Point[], 24);
      data.pathPointCount = path.length;
      data.pathNote = "path sampled to 24 points; fullPaths: true for all";
    }
    for (const [key, value] of Object.entries(data)) {
      if (typeof value === "string" && value.length > 2000) {
        data[key] = value.startsWith("data:")
          ? `<${value.slice(5, value.indexOf(";"))} data URL, ${
              value.length
            } characters>`
          : `${value.slice(0, 2000)}… (${value.length} characters)`;
      }
    }
    return roundDeep(data) as Record<string, unknown>;
  };

  /** What the agent sees of an item. */
  const summarize = (
    item: Item,
    { includeData = true, fullPaths = false } = {}
  ) => {
    const box = boundsOf(item);
    const rotation = item.getRotation();
    return {
      id: item.getId(),
      type: item.getType(),
      bounds: box ? roundRect(box) : null,
      ...(rotation ? { rotation: round(rotation) } : {}),
      ...(box
        ? {
            gridCell: gridCellAt({
              x: box.x + box.width / 2,
              y: box.y + box.height / 2,
            }),
          }
        : {}),
      ...(includeData ? { data: compactData(item.export(), fullPaths) } : {}),
    };
  };

  // --- Writing to the board ---------------------------------------------------

  /**
   * Check and build items from their exported JSON the way the board's
   * import does (the tool's `validateData`, then `import`), without adding
   * them: one invalid entry refuses them all.
   */
  const buildItems = (entries: unknown[]): Item[] => {
    const tools = registeredTools();
    const seen = new Set<string>();
    return entries.map((entry, i) => {
      if (!isObject(entry)) {
        throw new InputError(`items[${i}] must be an object {type, data, id?}`);
      }
      const type = entry.type;
      if (typeof type !== "string" || !tools.has(type)) {
        throw new InputError(
          `items[${i}]: unknown type ${JSON.stringify(type)}; ` +
            `registered tools: ${[...tools.keys()].join(", ")}`
        );
      }
      const tool = tools.get(type)!;
      if (!drawsItems(type, tool)) {
        throw new InputError(`items[${i}]: the ${type} tool draws no items`);
      }
      const id = entry.id === undefined ? newId() : entry.id;
      if (typeof id !== "string" || id === "") {
        throw new InputError(`items[${i}].id must be a non-empty string`);
      }
      if (board.getItemById(id) || seen.has(id)) {
        throw new InputError(
          `items[${i}]: an item with id "${id}" already exists (use update_items to change it)`
        );
      }
      seen.add(id);
      // The same check, and the same message, as the board's import.
      const error = tool.validateData(entry.data);
      if (error) {
        throw new InputError(`Invalid ${type} item "${id}": ${error}`);
      }
      return tool.import({ id, type, data: entry.data as WhiteboardItemType });
    });
  };

  /** Add built items as one undo step, as the agent. */
  const addAsAgent = (items: Item[]): void => {
    asAgent(() =>
      board.batch(() => items.forEach((item) => board.addItem(item, true)))
    );
  };

  /** A text item's measured box, for a given content and font size. */
  const measureText = (content: string, fontSize: number) => {
    const tool = board.getToolInstance("text");
    if (!tool) {
      return {
        width: content.length * fontSize * 0.55,
        height: fontSize * 1.3,
      };
    }
    const probe = tool.import({
      id: "measure",
      type: "text",
      data: {
        x: 0,
        y: 0,
        content,
        options: { fontSize },
      } as WhiteboardItemType,
    });
    const box = probe.getBoundingBox();
    return {
      width: (box?.width ?? 0) - 20,
      height: (box?.height ?? 0) - 10,
    };
  };

  /** Data of a text item centred on a point. */
  const centredText = (
    content: string,
    centre: Point,
    fontSize: number,
    color = "#000000"
  ) => {
    const { width } = measureText(content, fontSize);
    const lines = content.split("\n").length;
    return {
      type: "text",
      data: {
        x: centre.x - width / 2,
        // The first baseline sits at y + fontSize; centre the em boxes.
        y: centre.y - (lines * fontSize + fontSize * 0.25) / 2,
        content,
        options: { fontSize, color },
      },
    };
  };

  // --- wait_for_changes -------------------------------------------------------

  /** The board as `wait_for_changes` compares it, at one moment. */
  interface BoardState {
    items: Map<string, { json: string; type: string }>;
    bounds: Map<string, BoundingRect>;
  }

  const boardState = (): BoardState => {
    const state: BoardState = { items: new Map(), bounds: new Map() };
    board.getItems().forEach((item) => {
      state.items.set(item.getId(), {
        json: JSON.stringify(item.export()),
        type: item.getType(),
      });
      const box = boundsOf(item);
      if (box) {
        state.bounds.set(item.getId(), box);
      }
    });
    return state;
  };

  /** The board as each recent cursor left it, oldest first. */
  const cursors = new Map<number, BoardState>();

  /** Remember the board now, and return a cursor to pick up from here. */
  const saveCursor = (): number => {
    cursors.delete(revision);
    cursors.set(revision, boardState());
    if (cursors.size > MAX_CURSORS) {
      cursors.delete(cursors.keys().next().value as number);
    }
    return revision;
  };

  const waitForChanges = (
    region: BoundingRect | null,
    timeoutMs: number,
    quietMs: number,
    ignore: Set<string>,
    since: number | null,
    signal?: AbortSignal
  ): Promise<unknown> => {
    // From a cursor: the board as it was then, and the user's changes since.
    const from = since ?? -1;
    const saved = cursors.get(from);
    const known =
      saved !== undefined &&
      (from === revision || (changeLog[0]?.revision ?? Infinity) <= from + 1);
    const start = known ? saved : boardState();
    const before = start.items;
    const lastBounds = new Map(start.bounds);
    const missed = known
      ? changeLog.filter((change) => change.revision > from)
      : [];
    const note =
      since !== null && !known
        ? "Unknown or expired cursor: only changes from now on count."
        : undefined;
    const relevant = new Set<string>();
    const started = Date.now();

    return new Promise((resolve) => {
      let quiet: ReturnType<typeof setTimeout> | undefined;
      let deadline: ReturnType<typeof setTimeout> | undefined;

      const diff = () => {
        const added: unknown[] = [];
        const updated: unknown[] = [];
        const removed: unknown[] = [];
        relevant.forEach((id) => {
          const was = before.get(id);
          const now = board.getItemById(id);
          if (!was && now) {
            added.push(summarize(now));
          } else if (was && !now) {
            const box = lastBounds.get(id);
            removed.push({
              id,
              type: was.type,
              bounds: box ? roundRect(box) : null,
            });
          } else if (was && now && JSON.stringify(now.export()) !== was.json) {
            updated.push(summarize(now));
          }
        });
        return { added, updated, removed };
      };

      const finish = (result: Record<string, unknown>) => {
        clearTimeout(quiet);
        clearTimeout(deadline);
        userChangeListeners.delete(onChange);
        signal?.removeEventListener("abort", onAbort);
        resolve({
          ...result,
          waitedMs: Date.now() - started,
          cursor: saveCursor(),
          ...(note ? { note } : {}),
        });
      };

      const report = (changes: ReturnType<typeof diff>) => {
        const inRegion = region
          ? board.getItems().filter((item) => {
              const box = boundsOf(item);
              return box && intersects(box, region);
            }).length
          : board.getItems().length;
        finish({
          status: "changed",
          ...changes,
          ...(region ? { region } : {}),
          itemsInRegion: inRegion,
          hint:
            "Call snapshot_region on the same region to see the drawing, " +
            "then wait_for_changes again with `since: cursor` to keep listening.",
        });
      };

      const settle = () => {
        // A stroke still being drawn (pointer down): wait for its end.
        if (board.isInteracting()) {
          quiet = setTimeout(settle, 250);
          return;
        }
        const changes = diff();
        if (
          changes.added.length +
            changes.updated.length +
            changes.removed.length >
          0
        ) {
          report(changes);
        }
        // Otherwise the changes cancelled out (drawn, then undone): go on.
      };

      const onChange = (detail: Detail) => {
        let ids: string[];
        switch (detail.type) {
          case "add":
            ids = detail.item?.id ? [detail.item.id] : [];
            break;
          case "update":
          case "partial-update":
          case "remove":
            ids = detail.itemId ? [detail.itemId] : [];
            break;
          case "clear":
            ids = [...lastBounds.keys()];
            break;
          default:
            // A stacking-order change does not change what the board shows.
            return;
        }
        let touched = false;
        for (const id of ids) {
          if (ignore.has(id)) {
            continue;
          }
          const item = board.getItemById(id);
          const box = item ? boundsOf(item) : lastBounds.get(id);
          if (item && box) {
            lastBounds.set(id, box);
          }
          // An item that was in the region once stays watched (moved away).
          if (relevant.has(id) || !region || (box && intersects(box, region))) {
            relevant.add(id);
            touched = true;
          }
        }
        if (touched) {
          clearTimeout(quiet);
          quiet = setTimeout(settle, quietMs);
        }
      };

      const onAbort = () => finish({ status: "cancelled" });

      // Changes made since the cursor count as if they had just been made;
      // they settle as soon as the user has been quiet for `quietMs`.
      missed.forEach((change) => onChange(change.detail));
      if (quiet !== undefined) {
        const idle = Date.now() - missed[missed.length - 1].at;
        clearTimeout(quiet);
        quiet = setTimeout(settle, Math.max(0, quietMs - idle));
      }

      userChangeListeners.add(onChange);
      signal?.addEventListener("abort", onAbort);
      deadline = setTimeout(() => {
        const changes = diff();
        if (
          !board.isInteracting() &&
          changes.added.length +
            changes.updated.length +
            changes.removed.length >
            0
        ) {
          report(changes);
          return;
        }
        finish({
          status: "timeout",
          message:
            "The user changed nothing" +
            (region ? " in the region" : "") +
            " in time. Call wait_for_changes again with `since: cursor` to keep listening.",
        });
      }, timeoutMs);
    });
  };

  // --- snapshot_region ----------------------------------------------------------

  /** Render a world region to a PNG (base64), the way exports do. */
  const snapshot = async (region: BoundingRect, maxSize: number) => {
    const items = board.getItems();
    await Promise.all(items.map((item) => item.whenReady()));
    const longest = Math.max(region.width, region.height) || 1;
    const scale = Math.min(2, maxSize / longest);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(region.width * scale));
    canvas.height = Math.max(1, Math.round(region.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("no 2D canvas context available");
    }
    // Exports are always light: white paper, the items' own colours.
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const coords = new CoordsContext();
    coords.setOffset(0, 0);
    coords.setZoom(scale);
    coords.setCoords(-region.x * scale, -region.y * scale);
    const roughCanvas = rough.canvas(canvas, { options: { seed: 42 } });
    const drawn = items.filter((item) => {
      const box = boundsOf(item);
      return box && intersects(box, region);
    });
    items.forEach((item) =>
      drawItemSafely(item, { canvas: ctx, roughCanvas, coords }, region)
    );
    // Off-screen drawing may touch transient item state (a text's editor).
    board.draw();
    const dataUrl = canvas.toDataURL("image/png");
    return {
      data: dataUrl.slice(dataUrl.indexOf(",") + 1),
      width: canvas.width,
      height: canvas.height,
      scale: round(scale),
      itemIds: drawn.map((item) => item.getId()),
    };
  };

  // --- Tool definitions -----------------------------------------------------------

  const tools: DemoTool[] = [
    {
      name: "list_tools",
      title: "List whiteboard tools",
      description:
        "List the drawing tools registered on this whiteboard: each entry " +
        "gives the tool name (also the item `type` to use in add_items), " +
        "whether it draws items, and a one-line description. Tools that draw " +
        "nothing (pointer, move, eraser, clear) are only named in " +
        "`nonDrawingTools`. Call describe_tool(name) for an item's data shape.",
      inputSchema: { type: "object", properties: {} },
      annotations: { readOnlyHint: true },
      run: async () => {
        const drawing: unknown[] = [];
        const other: string[] = [];
        registeredTools().forEach((tool, name) => {
          if (!drawsItems(name, tool)) {
            other.push(name);
            return;
          }
          drawing.push({
            name,
            drawsItems: true,
            description:
              TOOL_DOCS[name]?.summary ??
              "Custom tool; call describe_tool for its data.",
          });
        });
        return ok({
          tools: drawing,
          nonDrawingTools: other,
          coordinates: COORDINATES_NOTE,
        });
      },
    },
    {
      name: "describe_tool",
      title: "Describe a whiteboard tool",
      description:
        "Explain how to draw items of one type with add_items: the fields of " +
        "the item's `data` with their meaning, units and ranges, example " +
        "payloads to copy, and drawing tips (how text and sticky notes size " +
        "themselves, what `rotation` means, …). " +
        COORDINATES_NOTE,
      inputSchema: {
        type: "object",
        properties: {
          name: {
            type: "string",
            description: 'Tool name from list_tools, e.g. "rect" or "pen".',
          },
        },
        required: ["name"],
      },
      annotations: { readOnlyHint: true },
      run: async (input) => {
        const name = input.name;
        if (typeof name !== "string") {
          throw new InputError("name must be a string");
        }
        const tool = registeredTools().get(name);
        if (!tool) {
          throw new InputError(
            `no tool named "${name}"; registered tools: ${[
              ...registeredTools().keys(),
            ].join(", ")}`
          );
        }
        const known = TOOL_DOCS[name];
        const sample = board.getItems().find((item) => item.getType() === name);
        const doc =
          known ??
          genericToolDoc(
            name,
            sample
              ? { type: name, data: compactData(sample.export(), false) }
              : null
          );
        return ok({
          name,
          drawsItems: known ? known.drawsItems : drawsItems(name, tool),
          summary: doc.summary,
          ...(doc.drawsItems
            ? {
                itemShape: `{ "type": "${name}", "id"?: string, "data": {…} } in add_items`,
              }
            : {}),
          fields: doc.fields,
          examples: doc.examples,
          tips: doc.tips,
          coordinates: COORDINATES_NOTE,
        });
      },
    },
    {
      name: "get_board",
      title: "Read the board",
      description:
        "Return the board's items (all of them, or those whose bounds " +
        "intersect `region`), each with id, type, bounds {x, y, width, " +
        "height}, rotation (degrees, when turned), the grid cell it is in " +
        "(when on a draw_grid grid) and its data. Long pen paths are sampled " +
        "(point count kept), big pictures elided. Also returns the overall " +
        "bounds of the content, the visible viewport, the part of it not " +
        "covered by the toolbars (`unobstructedViewport`) and the view's " +
        "`center`: the place to put new content so the user sees it. Items are listed " +
        "back to front. " +
        COORDINATES_NOTE,
      inputSchema: {
        type: "object",
        properties: {
          region: REGION_SCHEMA,
          types: {
            type: "array",
            items: { type: "string" },
            description: 'Only items of these types, e.g. ["pen"].',
          },
          includeData: {
            type: "boolean",
            description: "Include each item's data (default true).",
          },
          fullPaths: {
            type: "boolean",
            description: "Return pen paths in full (default false).",
          },
        },
      },
      annotations: { readOnlyHint: true },
      run: async (input) => {
        const region = regionOf(input.region);
        const types = stringList(input.types, "types");
        const includeData = input.includeData !== false;
        const fullPaths = input.fullPaths === true;
        const all = board.getItems();
        const items = all.filter((item) => {
          if (types.length > 0 && !types.includes(item.getType())) {
            return false;
          }
          if (!region) {
            return true;
          }
          const box = boundsOf(item);
          return !!box && intersects(box, region);
        });
        const content = unionOf(
          all.map(boundsOf).filter((b): b is BoundingRect => !!b)
        );
        return ok({
          itemCount: items.length,
          totalItemCount: all.length,
          items: items.map((item) =>
            summarize(item, { includeData, fullPaths })
          ),
          contentBounds: content ? roundRect(content) : null,
          ...viewInfo(),
          ...(region ? { region } : {}),
        });
      },
    },
    {
      name: "snapshot_region",
      title: "Look at the board",
      description:
        "Render a world-space region of the board (default: all the content, " +
        "or the viewport when the board is empty) to a PNG image and return " +
        "it as image content, to see what the user drew. White background, " +
        "no selection boxes. The image is `scale` pixels per world unit " +
        "(at most 2), so a point (x, y) of the board is at pixel " +
        "((x - region.x) × scale, (y - region.y) × scale).",
      inputSchema: {
        type: "object",
        properties: {
          region: REGION_SCHEMA,
          padding: {
            type: "number",
            description:
              "World units added around the region (default 0, or 24 for the whole content).",
          },
          maxSize: {
            type: "number",
            description:
              "Largest side of the image in pixels (default 768, max 2048).",
          },
        },
      },
      annotations: { readOnlyHint: true },
      run: async (input) => {
        let region = regionOf(input.region);
        const maxSize = num(
          input.maxSize,
          "maxSize",
          768,
          16,
          MAX_SNAPSHOT_SIDE
        );
        let padding = num(input.padding, "padding", region ? 0 : 24, 0, 10_000);
        if (!region) {
          region = unionOf(
            board
              .getItems()
              .map(boundsOf)
              .filter((b): b is BoundingRect => !!b)
          );
        }
        if (!region) {
          region = viewInfo().viewport;
          padding = 0;
        }
        region = {
          x: region.x - padding,
          y: region.y - padding,
          width: region.width + padding * 2,
          height: region.height + padding * 2,
        };
        if (region.width <= 0 || region.height <= 0) {
          throw new InputError("region must have a width and a height");
        }
        const shot = await snapshot(region, maxSize);
        return {
          content: [
            { type: "image", data: shot.data, mimeType: "image/png" },
            {
              type: "text",
              text: JSON.stringify({
                region: roundRect(region),
                width: shot.width,
                height: shot.height,
                scale: shot.scale,
                itemIds: shot.itemIds,
              }),
            },
          ],
        };
      },
    },
    {
      name: "add_items",
      title: "Add items",
      description:
        "Add items to the board, as ONE undo step for the user. Each item is " +
        '{ "type": tool name, "data": {…}, "id"?: string }; describe_tool ' +
        "gives the data of each type. Ids are generated when missing and " +
        "returned in order, with each item's measured bounds. The data is " +
        "checked by the tool's own validator: if any item is invalid, " +
        "nothing is added and the error says what is wrong. " +
        COORDINATES_NOTE,
      inputSchema: {
        type: "object",
        properties: {
          items: {
            type: "array",
            minItems: 1,
            maxItems: 500,
            items: {
              type: "object",
              properties: {
                type: { type: "string" },
                id: { type: "string" },
                data: { type: "object" },
              },
              required: ["type", "data"],
            },
          },
          scrollIntoView: {
            type: "boolean",
            description: "Pan the view to show the new items (default false).",
          },
        },
        required: ["items"],
      },
      run: async (input) => {
        if (!Array.isArray(input.items) || input.items.length === 0) {
          throw new InputError("items must be a non-empty array");
        }
        if (input.items.length > 500) {
          throw new InputError("at most 500 items at once");
        }
        const items = buildItems(input.items);
        addAsAgent(items);
        if (input.scrollIntoView === true) {
          await board.scrollItemsIntoView(items.map((item) => item.getId()));
        }
        return ok({
          added: items.map((item) => summarize(item, { includeData: false })),
          ids: items.map((item) => item.getId()),
        });
      },
    },
    {
      name: "update_items",
      title: "Update items",
      description:
        "Change existing items, as ONE undo step. Each update is " +
        '{ "id", "data": partial data } — only the fields given change; an ' +
        "`options` object is merged into the current options (so " +
        '{ "options": { "stroke": "#ff1a40" } } keeps the other options). ' +
        "The merged data is checked by the tool's validator first; if any " +
        "update is invalid, nothing changes. Typical uses: change a text's " +
        "`content`, move a shape (x1/y1/x2/y2, x/y), recolour it.",
      inputSchema: {
        type: "object",
        properties: {
          updates: {
            type: "array",
            minItems: 1,
            items: {
              type: "object",
              properties: {
                id: { type: "string" },
                data: { type: "object" },
              },
              required: ["id", "data"],
            },
          },
        },
        required: ["updates"],
      },
      run: async (input) => {
        if (!Array.isArray(input.updates) || input.updates.length === 0) {
          throw new InputError("updates must be a non-empty array");
        }
        const tools = registeredTools();
        const planned = input.updates.map((update: unknown, i: number) => {
          if (!isObject(update) || typeof update.id !== "string") {
            throw new InputError(`updates[${i}] must be { id, data }`);
          }
          if (!isObject(update.data)) {
            throw new InputError(`updates[${i}].data must be an object`);
          }
          const item = board.getItemById(update.id);
          if (!item) {
            throw new InputError(
              `updates[${i}]: no item with id "${update.id}"`
            );
          }
          const type = item.getType();
          const current = item.export().data as Record<string, unknown>;
          const patch: Record<string, unknown> = { ...update.data };
          if (isObject(patch.options) && isObject(current.options)) {
            patch.options = { ...current.options, ...patch.options };
          }
          const tool = tools.get(type);
          const error = tool?.validateData({ ...current, ...patch });
          if (error) {
            throw new InputError(
              `Invalid ${type} item "${update.id}": ${error}`
            );
          }
          return { id: update.id, patch };
        });
        asAgent(() =>
          board.batch(() =>
            planned.forEach(({ id, patch }) =>
              board.partialItemUpdateById(id, patch as WhiteboardItemType, true)
            )
          )
        );
        return ok({
          updated: planned.map(({ id }) =>
            summarize(board.getItemById(id)!, { includeData: false })
          ),
        });
      },
    },
    {
      name: "remove_items",
      title: "Remove items",
      description:
        "Remove items by id, as ONE undo step. Unknown ids are reported in " +
        "`notFound` and skipped.",
      inputSchema: {
        type: "object",
        properties: {
          ids: { type: "array", items: { type: "string" }, minItems: 1 },
        },
        required: ["ids"],
      },
      run: async (input) => {
        const ids = stringList(input.ids, "ids");
        const found = ids.filter((id) => board.getItemById(id));
        asAgent(() => board.removeItemsByIds(found, true));
        return ok({
          removed: found,
          notFound: ids.filter((id) => !found.includes(id)),
        });
      },
    },
    {
      name: "wait_for_changes",
      title: "Wait for the user to draw",
      description:
        "Listen for the user: resolves once the user has added, changed or " +
        "removed items (inside `region` when given, judged by item bounds) " +
        "and then made no further change for `quietMs` (default 1500 ms), so " +
        "a drawing made of several strokes is finished. Returns " +
        '{ status: "changed", added, updated, removed, itemsInRegion } ' +
        "(added/updated items with bounds, data and grid cell), or " +
        '{ status: "timeout" } after `timeoutMs` (default 60000, max ' +
        "300000) with no change. Changes made by these tools (add_items, …) " +
        "are ignored, as are items listed in `ignoreIds`. Every result has a " +
        "`cursor`: pass it as `since` on the next call so changes made in " +
        "between count too (without it, only changes made after the call " +
        "count). Typical loop: wait_for_changes → snapshot_region → react → " +
        "wait again with `since`.",
      inputSchema: {
        type: "object",
        properties: {
          region: REGION_SCHEMA,
          timeoutMs: {
            type: "number",
            description: "Give up after this long (default 60000, max 300000).",
          },
          quietMs: {
            type: "number",
            description:
              "How long the user must stop drawing before this returns (default 1500, 300 to 10000).",
          },
          ignoreIds: {
            type: "array",
            items: { type: "string" },
            description: "Item ids whose changes are ignored (e.g. a frame).",
          },
          since: {
            type: "number",
            description:
              "The `cursor` of an earlier result: changes made since then count too.",
          },
        },
      },
      annotations: { readOnlyHint: true },
      run: async (input, signal) => {
        const region = regionOf(input.region);
        const timeoutMs = num(
          input.timeoutMs,
          "timeoutMs",
          60_000,
          0,
          MAX_WAIT_MS
        );
        const quietMs = num(input.quietMs, "quietMs", 1500, 300, 10_000);
        const ignore = new Set(stringList(input.ignoreIds, "ignoreIds"));
        const since =
          input.since === undefined
            ? null
            : num(input.since, "since", undefined, 0, Number.MAX_SAFE_INTEGER);
        return ok(
          await waitForChanges(
            region,
            timeoutMs,
            quietMs,
            ignore,
            since,
            signal
          )
        );
      },
    },
    {
      name: "draw_diagram",
      title: "Draw a flowchart",
      description:
        "Draw a mermaid-like flowchart in one undo step: nodes laid out in " +
        "layers (each node one layer after the deepest node pointing to it), " +
        'left to right ("LR", default) or top to bottom ("TB"), with arrows ' +
        "between the node outlines and optional edge labels. Node kinds: " +
        '"box" (rectangle, default), "circle", "note" (rounded sticky note, ' +
        "text wraps inside). `fill` sets a node's colour. The diagram is " +
        "centred on `origin`, default the centre of the view, and the view " +
        "pans (or zooms out, when it is too big) to show it. Edges that skip " +
        "layers bend around the nodes in between (lines, then an arrow). " +
        "Returns the ids of every shape, label, line and arrow, and each " +
        "node's box.",
      inputSchema: {
        type: "object",
        properties: {
          nodes: {
            type: "array",
            minItems: 1,
            maxItems: 100,
            items: {
              type: "object",
              properties: {
                id: { type: "string" },
                label: { type: "string" },
                kind: { type: "string", enum: ["box", "circle", "note"] },
                fill: {
                  type: "string",
                  description: "CSS colour, e.g. #8fddff.",
                },
              },
              required: ["id", "label"],
            },
          },
          edges: {
            type: "array",
            maxItems: 300,
            items: {
              type: "object",
              properties: {
                from: { type: "string" },
                to: { type: "string" },
                label: { type: "string" },
              },
              required: ["from", "to"],
            },
          },
          direction: { type: "string", enum: ["LR", "TB"] },
          origin: {
            type: "object",
            description: "World point the diagram is centred on.",
            properties: { x: { type: "number" }, y: { type: "number" } },
            required: ["x", "y"],
          },
        },
        required: ["nodes"],
      },
      run: async (input) => {
        if (!Array.isArray(input.nodes) || input.nodes.length === 0) {
          throw new InputError("nodes must be a non-empty array");
        }
        if (input.nodes.length > 100) {
          throw new InputError("at most 100 nodes");
        }
        const edgesIn = input.edges === undefined ? [] : input.edges;
        if (!Array.isArray(edgesIn) || edgesIn.length > 300) {
          throw new InputError("edges must be an array of at most 300 edges");
        }
        const direction = input.direction === "TB" ? "TB" : "LR";
        const fontSize = 16;
        const nodes = input.nodes.map((node: unknown, i: number) => {
          if (
            !isObject(node) ||
            typeof node.id !== "string" ||
            typeof node.label !== "string"
          ) {
            throw new InputError(`nodes[${i}] must be { id, label, kind? }`);
          }
          const kind =
            node.kind === "circle" || node.kind === "note" ? node.kind : "box";
          const fill = typeof node.fill === "string" ? node.fill : undefined;
          const text = measureText(node.label, fontSize);
          let width: number;
          let height: number;
          if (kind === "circle") {
            width = height = Math.max(
              90,
              Math.hypot(text.width, text.height) + 24
            );
          } else if (kind === "note") {
            width = Math.max(140, Math.min(220, text.width + 32));
            const lines = Math.ceil((text.width + 32) / width) + 1;
            height = Math.max(80, lines * fontSize * 1.3 + 24);
          } else {
            width = Math.max(130, text.width + 40);
            height = Math.max(60, text.height + 30);
          }
          return { id: node.id, label: node.label, kind, fill, width, height };
        });
        const byId = new Map(nodes.map((node) => [node.id, node]));
        if (byId.size !== nodes.length) {
          throw new InputError("node ids must be unique");
        }
        const edges = edgesIn.map((edge: unknown, i: number) => {
          if (
            !isObject(edge) ||
            typeof edge.from !== "string" ||
            typeof edge.to !== "string"
          ) {
            throw new InputError(`edges[${i}] must be { from, to, label? }`);
          }
          for (const end of [edge.from, edge.to]) {
            if (!byId.has(end)) {
              throw new InputError(`edges[${i}]: unknown node "${end}"`);
            }
          }
          return {
            from: edge.from,
            to: edge.to,
            label: typeof edge.label === "string" ? edge.label : undefined,
          };
        });

        const hasLabels = edges.some((edge) => edge.label);
        const layout = layoutDiagram(nodes, edges, {
          direction,
          layerGap: hasLabels ? 160 : 110,
          nodeGap: direction === "LR" ? 50 : 70,
        });
        const centre = isObject(input.origin)
          ? {
              x: num(input.origin.x, "origin.x"),
              y: num(input.origin.y, "origin.y"),
            }
          : viewInfo().center;
        const ox = centre.x - layout.width / 2;
        const oy = centre.y - layout.height / 2;
        const boxes = new Map(
          layout.nodes.map((node) => [
            node.id,
            {
              x: node.x + ox,
              y: node.y + oy,
              width: node.width,
              height: node.height,
            },
          ])
        );

        const entries: { type: string; data: unknown }[] = [];
        const nodeIds: Record<
          string,
          { shapeId: string; labelId?: string; box: BoundingRect }
        > = {};
        const push = (entry: { type: string; data: unknown }) => {
          const id = newId();
          entries.push({ ...entry, id } as never);
          return id;
        };
        for (const node of nodes) {
          const box = boxes.get(node.id)!;
          const centreOf = {
            x: box.x + box.width / 2,
            y: box.y + box.height / 2,
          };
          let shapeId: string;
          let labelId: string | undefined;
          if (node.kind === "note") {
            shapeId = push({
              type: "sticky",
              data: {
                x1: box.x,
                y1: box.y,
                x2: box.x + box.width,
                y2: box.y + box.height,
                content: node.label,
                fontSize,
                ...(node.fill ? { backgroundColor: node.fill } : {}),
              },
            });
          } else {
            const options = {
              stroke: "#1f2933",
              strokeWidth: 2,
              roughness: 0.6,
              ...(node.fill ? { fill: node.fill, fillStyle: "solid" } : {}),
            };
            shapeId = push(
              node.kind === "circle"
                ? {
                    type: "circle",
                    data: { ...centreOf, diameter: box.width, options },
                  }
                : {
                    type: "rect",
                    data: {
                      x1: box.x,
                      y1: box.y,
                      x2: box.x + box.width,
                      y2: box.y + box.height,
                      options,
                    },
                  }
            );
            labelId = push(
              centredText(node.label, centreOf, fontSize, "#1f2933")
            );
          }
          nodeIds[node.id] = { shapeId, labelId, box: roundRect(box) };
        }
        const edgeIds: {
          from: string;
          to: string;
          arrowId?: string;
          lineIds?: string[];
          labelId?: string;
        }[] = [];
        const edgeStyle = { stroke: "#1f2933", strokeWidth: 2, roughness: 0.6 };
        edges.forEach((edge, e) => {
          if (edge.from === edge.to) {
            edgeIds.push({ from: edge.from, to: edge.to });
            return;
          }
          const shape = (id: string): NodeShape =>
            byId.get(id)!.kind === "circle" ? "circle" : "box";
          const waypoints = layout.routes[e].map((p) => ({
            x: p.x + ox,
            y: p.y + oy,
          }));
          const points = edgePath(
            boxes.get(edge.from)!,
            shape(edge.from),
            boxes.get(edge.to)!,
            shape(edge.to),
            waypoints
          );
          // Lines through the waypoints, then the arrow for the last piece.
          const segment = (i: number) => ({
            x1: points[i].x,
            y1: points[i].y,
            x2: points[i + 1].x,
            y2: points[i + 1].y,
            options: edgeStyle,
          });
          const lineIds: string[] = [];
          for (let i = 0; i < points.length - 2; i++) {
            lineIds.push(push({ type: "line", data: segment(i) }));
          }
          const arrowId = push({
            type: "arrow",
            data: segment(points.length - 2),
          });
          let labelId: string | undefined;
          if (edge.label) {
            // Beside the middle of the middle piece, off the line.
            const i = Math.floor((points.length - 1) / 2);
            const a = points[i];
            const b = points[i + 1];
            const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
            const horizontal = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y);
            const size = measureText(edge.label, 13);
            labelId = push(
              centredText(
                edge.label,
                horizontal
                  ? { x: mid.x, y: mid.y - 14 }
                  : { x: mid.x + size.width / 2 + 10, y: mid.y },
                13,
                "#52606d"
              )
            );
          }
          edgeIds.push({
            from: edge.from,
            to: edge.to,
            arrowId,
            ...(lineIds.length > 0 ? { lineIds } : {}),
            labelId,
          });
        });
        const items = buildItems(entries);
        addAsAgent(items);
        // Shown whole: panned to, or zoomed out to when it does not fit.
        const view = viewInfo().viewport;
        if (layout.width > view.width || layout.height > view.height) {
          board.fitToContent();
        } else {
          await board.scrollItemsIntoView(items.map((item) => item.getId()));
        }
        return ok({
          nodes: nodeIds,
          edges: edgeIds,
          ids: items.map((item) => item.getId()),
          bounds: roundRect({
            x: ox,
            y: oy,
            width: layout.width,
            height: layout.height,
          }),
          skipped: edgeIds.filter((e) => !e.arrowId).length
            ? "edges from a node to itself are not drawn"
            : undefined,
        });
      },
    },
    {
      name: "draw_grid",
      title: "Draw a grid",
      description:
        "Draw a grid of square cells (e.g. 3 × 3 for tic-tac-toe) with lines, " +
        "in one undo step. (x, y) is its top-left corner; by default the grid " +
        "is centred on the visible board. Only the inner lines are drawn " +
        "unless `border` is true. Returns a `gridId` and every cell's world " +
        "rectangle and centre (row 0 is the top row, col 0 the left column). " +
        "Items later drawn on the grid carry a `gridCell` in get_board and " +
        "wait_for_changes results. Draw marks with draw_mark.",
      inputSchema: {
        type: "object",
        properties: {
          x: { type: "number", description: "Left edge (default: centred)." },
          y: { type: "number", description: "Top edge (default: centred)." },
          size: {
            type: "number",
            description: "Side of one cell in world units (default 120).",
          },
          rows: { type: "integer", minimum: 1, maximum: 50 },
          cols: { type: "integer", minimum: 1, maximum: 50 },
          border: {
            type: "boolean",
            description: "Also draw the outer frame.",
          },
          color: {
            type: "string",
            description: 'Line colour (default "#000000").',
          },
        },
      },
      run: async (input) => {
        const rows = Math.round(num(input.rows, "rows", 3, 1, 50));
        const cols = Math.round(num(input.cols, "cols", 3, 1, 50));
        const size = num(input.size, "size", 120, 10, 10_000);
        const centre = viewInfo().center;
        const x = num(input.x, "x", centre.x - (cols * size) / 2);
        const y = num(input.y, "y", centre.y - (rows * size) / 2);
        const border = input.border === true;
        const stroke =
          typeof input.color === "string" ? input.color : "#000000";
        const options = { stroke, strokeWidth: 3, roughness: 0.8 };
        const lines: { type: string; data: unknown }[] = [];
        for (let c = border ? 0 : 1; c <= (border ? cols : cols - 1); c++) {
          lines.push({
            type: "line",
            data: {
              x1: x + c * size,
              y1: y,
              x2: x + c * size,
              y2: y + rows * size,
              options,
            },
          });
        }
        for (let r = border ? 0 : 1; r <= (border ? rows : rows - 1); r++) {
          lines.push({
            type: "line",
            data: {
              x1: x,
              y1: y + r * size,
              x2: x + cols * size,
              y2: y + r * size,
              options,
            },
          });
        }
        if (lines.length === 0) {
          throw new InputError("a 1 × 1 grid without border has no lines");
        }
        const items = buildItems(lines);
        addAsAgent(items);
        const id = `grid-${++gridCount}`;
        grids.set(id, {
          id,
          x,
          y,
          size,
          rows,
          cols,
          lineIds: items.map((item) => item.getId()),
        });
        await board.scrollItemsIntoView(items.map((item) => item.getId()));
        const cells = [];
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            cells.push({
              row: r,
              col: c,
              rect: roundRect({
                x: x + c * size,
                y: y + r * size,
                width: size,
                height: size,
              }),
              center: {
                x: round(x + (c + 0.5) * size),
                y: round(y + (r + 0.5) * size),
              },
            });
          }
        }
        return ok({
          gridId: id,
          bounds: roundRect({ x, y, width: cols * size, height: rows * size }),
          lineIds: items.map((item) => item.getId()),
          cells,
        });
      },
    },
    {
      name: "draw_mark",
      title: "Draw a mark in a grid cell",
      description:
        'Draw an "X" (two crossing lines) or an "O" (a circle) in a cell of ' +
        "a grid made by draw_grid (the latest one unless `gridId` is given), " +
        "in one undo step. Returns the ids of the mark's items. (Without " +
        "this tool: an X is two `line` items corner to corner, an O a " +
        "`circle` item at the cell centre, about 60% of the cell wide.)",
      inputSchema: {
        type: "object",
        properties: {
          row: { type: "integer", minimum: 0 },
          col: { type: "integer", minimum: 0 },
          mark: { type: "string", enum: ["X", "O"] },
          gridId: { type: "string" },
          color: {
            type: "string",
            description: 'CSS colour (default "#135aa0").',
          },
        },
        required: ["row", "col", "mark"],
      },
      run: async (input) => {
        const grid =
          typeof input.gridId === "string"
            ? grids.get(input.gridId)
            : [...grids.values()].pop();
        if (!grid) {
          throw new InputError("no grid: draw one with draw_grid first");
        }
        const row = Math.round(
          num(input.row, "row", undefined, 0, grid.rows - 1)
        );
        const col = Math.round(
          num(input.col, "col", undefined, 0, grid.cols - 1)
        );
        if (input.mark !== "X" && input.mark !== "O") {
          throw new InputError('mark must be "X" or "O"');
        }
        const stroke =
          typeof input.color === "string" ? input.color : "#135aa0";
        const options = { stroke, strokeWidth: 4, roughness: 0.8 };
        const inset = grid.size * 0.2;
        const x1 = grid.x + col * grid.size + inset;
        const y1 = grid.y + row * grid.size + inset;
        const x2 = x1 + grid.size - inset * 2;
        const y2 = y1 + grid.size - inset * 2;
        const entries =
          input.mark === "X"
            ? [
                { type: "line", data: { x1, y1, x2, y2, options } },
                { type: "line", data: { x1, y1: y2, x2, y2: y1, options } },
              ]
            : [
                {
                  type: "circle",
                  data: {
                    x: (x1 + x2) / 2,
                    y: (y1 + y2) / 2,
                    diameter: grid.size * 0.6,
                    options,
                  },
                },
              ];
        const items = buildItems(entries);
        addAsAgent(items);
        return ok({
          gridId: grid.id,
          row,
          col,
          mark: input.mark,
          ids: items.map((item) => item.getId()),
        });
      },
    },
    {
      name: "center_view",
      title: "Show part of the board",
      description:
        "Pan the view (zoom unchanged) so the user sees something: the items " +
        "in `ids`, or the world point (x, y), placed at the centre of the " +
        "view. `fit: true` instead " +
        "zooms and pans to show every item. Returns the new viewport.",
      inputSchema: {
        type: "object",
        properties: {
          x: { type: "number" },
          y: { type: "number" },
          ids: { type: "array", items: { type: "string" } },
          fit: { type: "boolean" },
        },
      },
      run: async (input) => {
        if (input.fit === true) {
          board.fitToContent();
          return ok(viewInfo());
        }
        let target: Point;
        const ids = stringList(input.ids, "ids");
        if (ids.length > 0) {
          const box = unionOf(
            ids
              .map((id) => board.getItemById(id))
              .map((item) => (item ? boundsOf(item) : null))
              .filter((b): b is BoundingRect => !!b)
          );
          if (!box) {
            throw new InputError("none of these ids is on the board");
          }
          target = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        } else {
          target = { x: num(input.x, "x"), y: num(input.y, "y") };
        }
        const coords = board.getCoordsContext();
        const size = board.getViewSize();
        const offset = coords.getOffset();
        const zoom = coords.getZoom();
        coords.setCoords(
          size.width / 2 - offset.x - target.x * zoom,
          size.height / 2 - offset.y - target.y * zoom
        );
        board.draw();
        return ok(viewInfo());
      },
    },
  ];

  return tools.map((tool) => ({
    ...tool,
    run: async (input, signal) => {
      try {
        return await tool.run(isObject(input) ? input : {}, signal);
      } catch (error) {
        if (error instanceof InputError) {
          return fail(error.message);
        }
        console.error(`WebMCP tool ${tool.name} failed:`, error);
        return fail(error instanceof Error ? error.message : String(error));
      }
    },
  }));
};
