import { html, nothing, type ReactiveController } from "lit";
import type { WhiteboardTool } from "../lib/tool";
import type { WhiteboardItem, WhiteboardItemType } from "../lib/item";
import { ToolbarTooltip } from "../lib/toolbarTooltip";
import type { SimpleWhiteboard } from "../simple-whiteboard";
import { isClickWithoutPointer, notePointerPress } from "../lib/dom";

type AnyTool = WhiteboardTool<WhiteboardItem<WhiteboardItemType>>;

/**
 * The private parts of the whiteboard that the toolbar needs, on top of its
 * public API.
 */
export interface ToolbarBridge {
  /** The registered tools, in registration order. */
  getTools(): Map<string, AnyTool>;
  /** Draw with the current tool in the middle of the view, if it can. */
  drawWithKeyboard(): boolean;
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

  /** The tooltip label of a tool (see `I18nContext.toolLabel()`). */
  private label(toolName: string): string {
    return this.board.getI18nContext().toolLabel(toolName);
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

  /**
   * Whether a tool can draw from the keyboard (see `keyboardGesture()` and
   * `keyboardStroke()`).
   */
  private drawsFromKeyboard(tool: AnyTool): boolean {
    return (
      !!tool.keyboardStroke?.() || tool.keyboardGesture?.({ x: 0, y: 0 }) != null
    );
  }

  /**
   * A tool button pressed from the keyboard (Enter or Space). The first press
   * picks the tool; on the tool already picked, a drawing tool adds its item
   * in the middle of the view, and the focus goes to the board to go on with
   * it (move, resize, type).
   */
  private activateFromKeyboard(
    button: HTMLElement,
    toolName: string,
    tool: AnyTool,
  ): void {
    const board = this.board;
    if (board.getCurrentTool() !== toolName) {
      board.setCurrentTool(toolName);
      if (this.drawsFromKeyboard(tool)) {
        // Say what the next press does, now that it does it.
        this.tooltip.hide();
        void board.updateComplete.then(() => {
          if (board.shadowRoot?.activeElement === button) {
            this.tooltip.show(button, this.focusLabel(toolName, tool));
          }
        });
      }
      return;
    }
    // An action tool is never the active one: it runs on every press, above.
    if (!this.drawsFromKeyboard(tool)) {
      return;
    }
    // Focused first: a text editor takes the focus over once it is drawn.
    board.getCanvasElement()?.focus();
    this.bridge.drawWithKeyboard();
  }

  /** What Enter does next with a tool that draws from the keyboard. */
  private drawHint(tool: AnyTool | undefined): string {
    return this.board
      .getI18nContext()
      .t(tool?.keyboardStroke?.() ? "toolbar-stroke-hint" : "toolbar-draw-hint");
  }

  /** The tooltip shown while a tool button has the focus. */
  private focusLabel(toolName: string, tool: AnyTool): string {
    const label = this.label(toolName);
    if (
      this.board.getCurrentTool() !== toolName ||
      !this.drawsFromKeyboard(tool)
    ) {
      return label;
    }
    return `${label}\n${this.drawHint(tool)}`;
  }

  /**
   * A vertical wheel over a toolbar that does not fit scrolls it sideways:
   * a mouse wheel has no other way to reach the hidden tools.
   */
  private scrollWithWheel(e: WheelEvent): void {
    const toolbar = e.currentTarget as HTMLElement;
    if (
      toolbar.scrollWidth <= toolbar.clientWidth ||
      Math.abs(e.deltaY) <= Math.abs(e.deltaX)
    ) {
      return;
    }
    e.preventDefault();
    // Lines (Firefox) are about 16 pixels.
    const step = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1;
    toolbar.scrollLeft += e.deltaY * step;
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
      const drawHint = isActive && this.drawsFromKeyboard(tool);
      return html`${separator}<button
          class=${isActive ? "tools--active" : ""}
          aria-label=${label}
          aria-describedby=${drawHint ? "toolbar-draw-hint" : nothing}
          aria-pressed=${tool.isAction?.() ? nothing : isActive}
          tabindex=${index === activeIndex ? 0 : -1}
          @mouseover=${(e: MouseEvent) => this.tooltip.show(e.target, label)}
          @mouseout=${() => this.tooltip.hideSoon()}
          @focus=${(e: FocusEvent) =>
            this.tooltip.show(e.target, this.focusLabel(toolName, tool))}
          @blur=${() => this.tooltip.hide()}
          @pointerdown=${notePointerPress}
          @click=${(e: MouseEvent) => {
            e.stopPropagation();
            // A click without a pointer comes from the keyboard (or from
            // assistive technology).
            if (isClickWithoutPointer(e)) {
              const button = e.currentTarget as HTMLElement;
              this.activateFromKeyboard(button, toolName, tool);
              // The control of a label in the button (the picture tool's
              // file field, shown once the tool is picked) is pressed too,
              // as a click on the label does.
              const label = button.querySelector("label");
              if (label) {
                void board.updateComplete.then(() => label.control?.click());
              }
              return;
            }
            board.setCurrentTool(toolName);
          }}
        >
          ${tool.getIcon()}
        </button>`;
    });

    // The draw hint is `hidden`: it describes the active tool's button
    // (a description can come from hidden text), rather than being read out
    // on its own when browsing the page.
    return html`<div
      class="tools"
      role="toolbar"
      @scroll=${() => this.updateOverflow()}
      @wheel=${(e: WheelEvent) => this.scrollWithWheel(e)}
      aria-label=${board.getI18nContext().t("toolbar-label")}
      @keydown=${(e: KeyboardEvent) => this.handleKeyDown(e)}
    >
      ${tools}
      <span id="toolbar-draw-hint" hidden
        >${this.drawHint(board.getToolInstance(currentTool))}</span
      >
    </div>`;
  }
}
