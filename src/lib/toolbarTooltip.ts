/**
 * Small helper that manages the toolbar tooltip: the little label shown under a
 * tool button while it is hovered.
 *
 * It is kept out of the main component so the render code stays readable. The
 * tooltip DOM element (`#tools-tooltip`) lives in the component's shadow root
 * and is resolved lazily the first time it is needed.
 */
export class ToolbarTooltip {
  private getRoot: () => ShadowRoot | null;
  private element: HTMLElement | null = null;
  private currentTarget: HTMLElement | null = null;
  // A pending `hideSoon()`, if any.
  private hideTimer: ReturnType<typeof setTimeout> | null = null;

  /**
   * @param getRoot A getter returning the shadow root that contains the
   * `#tools-tooltip` element.
   */
  constructor(getRoot: () => ShadowRoot | null) {
    this.getRoot = getRoot;
  }

  /**
   * Lazily resolve (and cache) the tooltip element.
   */
  private getElement(): HTMLElement | null {
    if (!this.element) {
      this.element =
        this.getRoot()?.querySelector<HTMLElement>("#tools-tooltip") ?? null;
      // The pointer can move onto the tooltip without it going away.
      this.element?.addEventListener("mouseenter", () => this.cancelHide());
      this.element?.addEventListener("mouseleave", () => this.hideSoon());
    }
    return this.element;
  }

  private cancelHide(): void {
    if (this.hideTimer !== null) {
      clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
  }

  /**
   * Hide the tooltip once the pointer has left its button, unless it moves
   * onto the tooltip in the meantime (to read it, or to zoom on it).
   */
  public hideSoon(delay = 300): void {
    this.cancelHide();
    this.hideTimer = setTimeout(() => this.hide(), delay);
  }

  /**
   * Resolve the closest button element for a given event target.
   *
   * @param eventTarget The target of the triggering event.
   * @returns The related button element, or `null` if there is none.
   */
  private resolveButton(eventTarget: EventTarget | null): HTMLElement | null {
    let target = eventTarget as Element | null;
    if (
      target &&
      !(target instanceof HTMLButtonElement) &&
      typeof target.closest === "function"
    ) {
      target = target.closest("button");
    }
    return target instanceof HTMLElement ? target : null;
  }

  /**
   * Show the tooltip for the button related to the given event target.
   *
   * @param eventTarget The target of the `mouseover` (or `focus`) event.
   * @param text The text to display in the tooltip.
   */
  public show(eventTarget: EventTarget | null, text: string): void {
    this.cancelHide();
    const tooltip = this.getElement();
    if (!tooltip) {
      return;
    }

    const target = this.resolveButton(eventTarget);
    if (!target) {
      this.hide();
      return;
    }

    // Nothing to do if we are already showing the tooltip for this button.
    if (this.currentTarget === target) {
      return;
    }
    this.currentTarget = target;

    tooltip.textContent = text;

    // Center the tooltip horizontally below the hovered button, in the
    // board it is placed in (which need not be at the page's left edge), and
    // keep it inside the board.
    const rect = target.getBoundingClientRect();
    tooltip.style.display = "block";
    // Measured from the left edge, where it has the whole board to fill (at
    // most the board's width, wrapping past it).
    tooltip.style.left = "0px";
    const width = tooltip.offsetWidth;
    const board = tooltip.offsetParent as HTMLElement | null;
    const origin = board?.getBoundingClientRect().left ?? 0;
    const room = board?.clientWidth ?? Infinity;
    const left = rect.left - origin + rect.width / 2 - width / 2;
    tooltip.style.left = `${Math.max(4, Math.min(left, room - width - 4))}px`;
  }

  /**
   * Hide the tooltip.
   */
  public hide(): void {
    this.cancelHide();
    this.currentTarget = null;
    if (this.element) {
      this.element.textContent = "";
      this.element.style.display = "none";
    }
  }
}
