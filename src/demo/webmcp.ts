/**
 * WebMCP on the demo page: exposes the board to an AI agent running in the
 * browser, as tools it can call (read the board, look at a region, draw,
 * wait for the user to draw). Loaded by `app.html` only: this is not part of
 * the published package, and does nothing in browsers without WebMCP.
 *
 * The API, as of the W3C Web Machine Learning Community Group draft:
 *
 *   await document.modelContext.registerTool(
 *     { name, title?, description, inputSchema?, execute, annotations? },
 *     { signal } // aborting it unregisters the tool
 *   );
 *
 * `execute(input, { signal })` returns a promise; its value is serialized to
 * JSON for the agent. The spec does not define a result format: the tools
 * here return MCP-style `{ content: [...] }`, with an `image` entry for
 * snapshots, which MCP-aware agents read as an image. A rejected promise only
 * reaches the agent as a generic error, so errors are returned as results
 * (`isError: true`) with their message.
 *
 * Earlier drafts and Chrome builds (up to Chrome 149) put the API on
 * `navigator.modelContext`, where `registerTool` returned nothing and
 * `unregisterTool(name)` removed a tool; both places are detected.
 *
 * Sources:
 * - Spec: https://webmachinelearning.github.io/webmcp/
 * - Explainer: https://github.com/webmachinelearning/webmcp
 * - Chrome guide: https://developer.chrome.com/docs/modern-web-guidance/guides/webmcp/webmcp
 */
import type { SimpleWhiteboard } from "../simple-whiteboard";
import { createWhiteboardTools, type DemoTool } from "./whiteboardTools";

// --- Adapter: the only code that knows the WebMCP API ------------------------

/** A tool as `registerTool` takes it. */
interface ModelContextTool {
  name: string;
  title?: string;
  description: string;
  inputSchema?: object;
  execute: (input: object, options?: unknown) => Promise<unknown>;
  annotations?: { readOnlyHint?: boolean };
}

/** The part of `ModelContext` used here (old and current shapes). */
interface ModelContextLike {
  registerTool(
    tool: ModelContextTool,
    options?: { signal?: AbortSignal }
  ): unknown;
  unregisterTool?(name: string): void;
}

/** The page's WebMCP entry point, or `null` when the browser has none. */
export const getModelContext = (): ModelContextLike | null => {
  const candidates = [
    (document as { modelContext?: unknown }).modelContext,
    (navigator as { modelContext?: unknown }).modelContext,
  ];
  for (const candidate of candidates) {
    if (
      candidate &&
      typeof (candidate as ModelContextLike).registerTool === "function"
    ) {
      return candidate as ModelContextLike;
    }
  }
  return null;
};

/**
 * Register tools with WebMCP; aborting `signal` unregisters them.
 *
 * @returns The names of the tools that were registered.
 */
export const registerTools = async (
  modelContext: ModelContextLike,
  tools: DemoTool[],
  signal: AbortSignal
): Promise<string[]> => {
  const registered: string[] = [];
  for (const tool of tools) {
    const descriptor: ModelContextTool = {
      name: tool.name,
      title: tool.title,
      description: tool.description,
      inputSchema: tool.inputSchema,
      // The second argument is `{ signal }` in the current spec (an older
      // "client" object before): only a real AbortSignal is used.
      execute: (input, options) => {
        const abort = (options as { signal?: unknown } | undefined)?.signal;
        return tool.run(
          (input ?? {}) as Record<string, unknown>,
          abort instanceof AbortSignal ? abort : undefined
        );
      },
      ...(tool.annotations ? { annotations: tool.annotations } : {}),
    };
    try {
      const handle = await modelContext.registerTool(descriptor, { signal });
      registered.push(tool.name);
      signal.addEventListener("abort", () => {
        // Older shapes: a handle with `unregister()`, or `unregisterTool()`.
        try {
          const unregister = (handle as { unregister?: () => void } | undefined)
            ?.unregister;
          if (typeof unregister === "function") {
            unregister.call(handle);
          } else if (
            modelContext !==
            (document as { modelContext?: unknown }).modelContext
          ) {
            modelContext.unregisterTool?.(tool.name);
          }
        } catch {
          // Already gone.
        }
      });
    } catch (error) {
      console.warn(`WebMCP: could not register "${tool.name}"`, error);
    }
  }
  return registered;
};

// --- The demo page -------------------------------------------------------------

/** Wait until the board and its tools are ready to be used. */
const whenBoardReady = async (board: SimpleWhiteboard): Promise<void> => {
  await customElements.whenDefined("simple-whiteboard");
  await board.updateComplete;
  // Tools register themselves on their element's first update.
  const elements = [...board.querySelectorAll("*")].filter(
    (el): el is HTMLElement & { updateComplete: Promise<unknown> } =>
      el.localName.startsWith("simple-whiteboard--tool-") &&
      "updateComplete" in el
  );
  await Promise.all(elements.map((el) => el.updateComplete));
};

const start = async (): Promise<void> => {
  const modelContext = getModelContext();
  const board = document.querySelector<SimpleWhiteboard>("simple-whiteboard");
  if (!modelContext || !board) {
    return;
  }
  const ready = whenBoardReady(board);
  const tools = createWhiteboardTools(board).map((tool) => ({
    ...tool,
    run: async (input: Record<string, unknown>, signal?: AbortSignal) => {
      await ready;
      return tool.run(input, signal);
    },
  }));
  const controller = new AbortController();
  // A hot reload in development runs this module again: drop the old tools.
  import.meta.hot?.dispose(() => controller.abort());
  const names = await registerTools(modelContext, tools, controller.signal);
  if (names.length === 0) {
    return;
  }
  console.info(
    `WebMCP: ${names.length} whiteboard tools registered for browser agents:`,
    names.join(", ")
  );
  const note = document.getElementById("webmcp-note");
  if (note) {
    note.hidden = false;
  }
};

void start();
