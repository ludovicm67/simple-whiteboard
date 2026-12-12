import { html, nothing, type ReactiveController } from "lit";
import type { WhiteboardTool } from "../lib/tool";
import type { WhiteboardItem, WhiteboardItemType } from "../lib/item";
import { ToolbarTooltip } from "../lib/toolbarTooltip";
import type { SimpleWhiteboard } from "../simple-whiteboard";

type AnyTool = WhiteboardTool<WhiteboardItem<WhiteboardItemType>>;

/**
 * The private parts of the whiteboard that the toolbar needs, on top of its
 * public API.
 */
export interface ToolbarBridge {
  /** The registered tools, in registration order. */
  getTools(): Map<string, AnyTool>;
}

/**
 * How the built-in tools are grouped in the toolbar (a divider separates the
 * groups). Other tools go in a group of their own, after these.
 */
const TOOL_GROUPS: Record<string, string> = {
  move: "navigate",
  pointer: "navigate",
  rect: "shapes",
  circle: "shapes",
  line: "shapes",
  arrow: "shapes",
  pen: "content",
  text: "content",
  sticky: "content",
  picture: "content",
  eraser: "erase",
  clear: "erase",
};

/** Arrow keys and the step they move the toolbar focus by. */
const STEPS: Record<string, number> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
};

/**
 * The toolbar: one button per registered tool (those with an icon), its
 * keyboard navigation, the tooltip under the buttons, and the fade shown when
 * it overflows a narrow board.
 */
export class ToolbarController implements ReactiveController {
  // Manages the little tooltip shown under the toolbar buttons.
  private readonly tooltip: ToolbarTooltip;

  constructor(
    private readonly board: SimpleWhiteboard,
    private readonly bridge: ToolbarBridge,
  ) {
    this.tooltip = new ToolbarTooltip(() => board.shadowRoot);
    board.addController(this);
  }

  // Escape dismisses the tooltip (which may cover the options panel) without
  // moving the pointer away, wherever the focus is.
  private readonly onDocumentKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      this.tooltip.hide();
    }
  };

  hostConnected(): void {
    document.addEventListener("keydown", this.onDocumentKeyDown);
  }

  hostDisconnected(): void {
    document.removeEventListener("keydown", this.onDocumentKeyDown);
  }

  hostUpdated(): void {
    this.updateOverflow();
  }

  /**
   * Mark the toolbar while some of its tools are out of view (a narrow board),
   * so its edge fades to show that it scrolls.
   */
  updateOverflow(): void {
    const toolbar = this.board.shadowRoot?.querySelector<HTMLElement>(".tools");
    if (!toolbar) {
      return;
    }
    const hidden =
      toolbar.scrollLeft + toolbar.clientWidth < toolbar.scrollWidth - 1;
    toolbar.classList.toggle("tools--more", hidden);
  }

  /**
   * Resolve the tooltip label for a tool, falling back to a capitalized version
   * of the tool name when no translation is available.
   */
  private label(toolName: string): string {
    const key = `tool-tooltip-${toolName}`;
    const label = this.board.getI18nContext().t(key);
    if (!label || label === key) {
      return toolName.charAt(0).toLocaleUpperCase() + toolName.slice(1);
    }
    return label;
  }

  /**
   * Move focus between the toolbar buttons with the arrow keys, as a toolbar
   * is expected to behave: the toolbar is a single tab stop, and the arrows
   * (plus Home/End) walk it. Focus moves without activating, so a keyboard
   * user can look around before committing to a tool.
   */
  private handleKeyDown(e: KeyboardEvent): void {
    const isEdge = e.key === "Home" || e.key === "End";
    if (!(e.key in STEPS) && !isEdge) {
      return;
    }

    const toolbar = e.currentTarget as HTMLElement;
    const buttons = Array.from(toolbar.querySelectorAll("button"));
    if (buttons.length === 0) {
      return;
    }

    e.preventDefault();
    const current = buttons.indexOf(
      (this.board.shadowRoot?.activeElement as HTMLButtonElement) ??
        buttons[0],
    );
    let next: number;
    if (e.key === "Home") {
      next = 0;
    } else if (e.key === "End") {
      next = buttons.length - 1;
    } else {
      const from = current < 0 ? 0 : current;
      next = (from + STEPS[e.key] + buttons.length) % buttons.length;
    }
    buttons[next].focus();
  }

  render() {
    const board = this.board;
    const currentTool = board.getCurrentTool();
    const entries = [...this.bridge.getTools()].filter(
      ([, tool]) => tool.getIcon() !== null,
    );

    if (entries.length === 0) {
      return null;
    }

    // Roving tabindex: the toolbar is one tab stop, landing on the active tool.
    const activeIndex = Math.max(
      0,
      entries.findIndex(([toolName]) => toolName === currentTool),
    );

    const tools = entries.map(([toolName, tool], index) => {
      const label = this.label(toolName);
      const isActive = currentTool === toolName;
      // A thin divider between groups of related tools.
      const group = TOOL_GROUPS[toolName] ?? "other";
      const previous = index > 0 ? entries[index - 1][0] : null;
      const separator =
        previous !== null && (TOOL_GROUPS[previous] ?? "other") !== group
          ? html`<span class="tools-separator" aria-hidden="true"></span>`
          : null;
      return html`${separator}<button
          class=${isActive ? "tools--active" : ""}
          aria-label=${label}
          aria-pressed=${tool.isAction?.() ? nothing : isActive}
          tabindex=${index === activeIndex ? 0 : -1}
          @mouseover=${(e: MouseEvent) => this.tooltip.show(e.target, label)}
          @mouseout=${() => this.tooltip.hide()}
          @focus=${(e: FocusEvent) => this.tooltip.show(e.target, label)}
          @blur=${() => this.tooltip.hide()}
          @click=${(e: Event) => {
            e.stopPropagation();
            board.setCurrentTool(toolName);
          }}
        >
          ${tool.getIcon()}
        </button>`;
    });

    return html`<div
      class="tools"
      role="toolbar"
      @scroll=${() => this.updateOverflow()}
      aria-label=${board.getI18nContext().t("toolbar-label")}
      @keydown=${(e: KeyboardEvent) => this.handleKeyDown(e)}
    >
      ${tools}
    </div>`;
  }
}
