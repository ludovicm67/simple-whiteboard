import { html, css, LitElement } from "lit";
import { property, state } from "lit/decorators.js";
import { unsafeHTML } from "lit/directives/unsafe-html.js";
import { getIconSvg } from "../lib/icons";
import { SimpleWhiteboard } from "../simple-whiteboard";
import { isClickWithoutPointer, notePointerPress } from "../lib/dom";
import { defineElement } from "../lib/dom";
import { dropdownStyles, listStep } from "./dropdown";

/** Zoom levels offered by the picker, as ratios (1 = 100%). */
const ZOOM_LEVELS = [0.25, 0.5, 0.75, 1, 1.5, 2, 4];

/**
 * How close the current zoom has to be to a level for that level to be shown
 * as the active one. Wheel and pinch zooming are continuous, so an exact match
 * is not something we can rely on.
 */
const ACTIVE_TOLERANCE = 0.005;

/**
 * The zoom picker shown in the footer.
 *
 * A native `<select>` cannot be styled consistently across browsers and
 * platforms, so this is a custom dropdown built from the same pieces as the
 * rest of the app (frosted panel, accent highlight, check mark on the active
 * row). Unlike a `<select>`, it can also display the exact current zoom level
 * — including the in-between values produced by wheel or pinch zooming.
 */
@defineElement("simple-whiteboard-zoom-select")
export class SimpleWhiteboardZoomSelect extends LitElement {
  static styles = [
    dropdownStyles,
    css`
    :host {
      /* The tokens (--sw-*) are inherited from the whiteboard. */
      position: relative;
      display: inline-block;
      color: var(--sw-text);
      user-select: none;
    }

    .zoom-button {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      height: 32px;
      background-color: transparent;
      color: var(--sw-text);
      border: none;
      border-radius: var(--sw-radius-sm);
      padding: 0 8px 0 10px;
      font-size: 13px;
      font-weight: 500;
      font: inherit;
      font-variant-numeric: tabular-nums;
      cursor: pointer;
      transition: background-color 0.15s ease, color 0.15s ease;
    }
    .zoom-button:hover {
      background-color: var(--sw-hover);
    }
    .zoom-button.open {
      background-color: var(--sw-accent-soft);
      color: var(--sw-accent);
    }
    .zoom-button:focus-visible,
    .zoom-item:focus-visible {
      outline: 2px solid var(--sw-accent);
      outline-offset: 2px;
    }

    .zoom-value {
      min-width: 4ch;
      text-align: right;
    }

    .zoom-chevron {
      display: inline-flex;
      transition: transform 0.15s ease;
    }
    .zoom-button.open .zoom-chevron {
      transform: rotate(180deg);
    }

    /* The footer sits at the bottom of the board, so the list opens upwards. */
    .dropdown {
      position: absolute;
      bottom: calc(100% + 10px);
      left: -4px;
      min-width: 100%;
      display: none;
      /* The room above the button, in the board (see \`updated()\`). */
      max-height: var(--sw-zoom-list-space, none);
      box-sizing: border-box;
      overflow-y: auto;
      scrollbar-width: thin;
    }
    .dropdown.open {
      display: block;
      animation: zoom-pop 0.13s ease;
    }

    .zoom-item {
      gap: 8px;
      font-variant-numeric: tabular-nums;
      padding: 7px 10px;
    }
    .zoom-item:hover {
      background-color: var(--sw-hover);
    }
    .zoom-item.active {
      color: var(--sw-accent);
    }

    .zoom-fit .zoom-check {
      color: inherit;
    }
    .zoom-separator {
      height: 1px;
      margin: 4px 6px;
      background-color: var(--sw-border);
    }

    .zoom-check {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 16px;
      flex: none;
      color: var(--sw-accent);
    }

    @keyframes zoom-pop {
      from {
        opacity: 0;
        transform: translateY(6px) scale(0.98);
      }
      to {
        opacity: 1;
        transform: none;
      }
    }

    /* High contrast: the chosen level is marked by more than its colour
       (and by its focus ring, once focused). */
    @media (forced-colors: active) {
      .zoom-item.active:not(:focus-visible) {
        outline: 2px solid Highlight;
        outline-offset: -2px;
      }
    }
  `,
  ];

  @property()
  instance: SimpleWhiteboard | null = null;

  /**
   * The current zoom level. It is passed in (rather than read from the
   * whiteboard) so that the picker re-renders whenever the board zooms, wheel
   * and pinch gestures included.
   */
  @property({ type: Number })
  zoom = 1;

  /**
   * The board's language, passed in like the zoom so the labels follow it.
   */
  @property()
  locale = "en";

  @state()
  isOpen = false;

  // Close the dropdown when clicking anywhere outside of it.
  private readonly onDocumentPointerDown = (e: Event) => {
    if (this.isOpen && !e.composedPath().includes(this)) {
      this.isOpen = false;
    }
  };

  // Close the dropdown when pressing Escape.
  private readonly onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape" && this.isOpen) {
      this.close();
    }
  };

  /**
   * Close the dropdown. Focus inside it (on a level about to be hidden) goes
   * back to the button, rather than being dropped to the page.
   */
  private close(): void {
    const focused = this.shadowRoot?.activeElement;
    this.isOpen = false;
    if (focused?.closest(".dropdown")) {
      this.shadowRoot
        ?.querySelector<HTMLButtonElement>(".zoom-button")
        ?.focus();
    }
  }

  connectedCallback(): void {
    document.addEventListener("pointerdown", this.onDocumentPointerDown);
    document.addEventListener("keydown", this.onKeyDown);
    super.connectedCallback();
  }

  disconnectedCallback(): void {
    document.removeEventListener("pointerdown", this.onDocumentPointerDown);
    document.removeEventListener("keydown", this.onKeyDown);
    super.disconnectedCallback();
  }

  /** Focus a level once the list is rendered (it may just be opening). */
  private focusLevel(which: "active" | "last"): void {
    void this.updateComplete.then(() => {
      const items = [
        ...(this.shadowRoot?.querySelectorAll<HTMLElement>(".zoom-item") ??
          []),
      ];
      const target =
        which === "last"
          ? items[items.length - 1]
          : items.find((item) => item.classList.contains("active")) ??
            items[0];
      target?.focus();
    });
  }

  /**
   * The list's keyboard: the arrow keys, Home and End move between the
   * levels, Tab leaves the list (closing it). Escape is handled on the
   * document.
   */
  private handleListKeyDown(e: KeyboardEvent): void {
    const items = [
      ...(this.shadowRoot?.querySelectorAll<HTMLElement>(".zoom-item") ?? []),
    ];
    const index = items.indexOf(this.shadowRoot?.activeElement as HTMLElement);
    if (index < 0) {
      return;
    }
    const next = listStep(e.key, index, items.length);
    if (next === undefined) {
      if (e.key === "Tab") {
        // Closed now, before the browser moves the focus on, from the
        // button: Firefox drops the focus of a hidden level to the page.
        this.isOpen = false;
        this.performUpdate();
        this.shadowRoot?.querySelector<HTMLElement>(".zoom-button")?.focus();
      }
      return;
    }
    e.preventDefault();
    // The board's own arrow keys (nudging, panning) stay out of it.
    e.stopPropagation();
    items[next].focus();
  }

  private select(level: number): void {
    this.instance?.setZoom(level);
    this.close();
  }

  private label(level: number): string {
    return new Intl.NumberFormat(this.locale, { style: "percent" }).format(
      level
    );
  }

  /**
   * Fit the open list in the room above its button, inside the board, so a
   * short board (or a big zoom of the page) scrolls it rather than cutting it
   * off.
   */
  protected updated(): void {
    const button = this.shadowRoot?.querySelector(".zoom-button");
    if (!this.isOpen || !this.instance || !button) {
      return;
    }
    const board = this.instance.getBoundingClientRect();
    const room = button.getBoundingClientRect().top - board.top - 18;
    this.style.setProperty(
      "--sw-zoom-list-space",
      `${Math.max(80, Math.floor(room))}px`
    );
  }

  render() {
    const i18n = this.instance?.getI18nContext();
    // No title: next to the label, it would be read again, as the button's
    // description.
    return html`
      <button
        class="zoom-button ${this.isOpen ? "open" : ""}"
        aria-label=${`${i18n?.t("footer-zoom") ?? "Zoom"} ${this.label(
          this.zoom
        )}`}
        aria-haspopup="true"
        aria-expanded=${this.isOpen}
        @pointerdown=${notePointerPress}
        @click=${(e: MouseEvent) => {
          this.isOpen = !this.isOpen;
          // Opened from the keyboard (or assistive technology): the focus
          // goes to the current level.
          if (this.isOpen && isClickWithoutPointer(e)) {
            this.focusLevel("active");
          }
        }}
        @keydown=${(e: KeyboardEvent) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            e.stopPropagation();
            this.isOpen = true;
            this.focusLevel(e.key === "ArrowDown" ? "active" : "last");
          }
        }}
      >
        <span class="zoom-value">${this.label(this.zoom)}</span>
        <span class="zoom-chevron"
          >${unsafeHTML(getIconSvg("ChevronDown", { width: 14, height: 14 }))}</span
        >
      </button>

      <ul
        class="dropdown ${this.isOpen ? "open" : ""}"
        role="menu"
        @keydown=${(e: KeyboardEvent) => this.handleListKeyDown(e)}
      >
        <li role="none">
          <button
            type="button"
            class="zoom-item zoom-fit"
            role="menuitem"
            @click=${() => {
              this.instance?.fitToContent();
              this.close();
            }}
          >
            <span class="zoom-check"
              >${unsafeHTML(getIconSvg("Maximize", { width: 15, height: 15 }))}</span
            >
            <span>${i18n?.t("footer-zoom-fit") ?? "Fit to content"}</span>
          </button>
        </li>
        <li role="separator" class="zoom-separator"></li>
        ${ZOOM_LEVELS.map((level) => {
          const isActive = Math.abs(level - this.zoom) < ACTIVE_TOLERANCE;
          return html`<li role="none">
            <button
              type="button"
              class="zoom-item ${isActive ? "active" : ""}"
              role="menuitemradio"
              aria-checked=${isActive}
              @click=${() => this.select(level)}
            >
              <span class="zoom-check"
                >${isActive
                  ? unsafeHTML(getIconSvg("Check", { width: 15, height: 15 }))
                  : null}</span
              >
              <span>${this.label(level)}</span>
            </button>
          </li>`;
        })}
      </ul>
    `;
  }
}

export default SimpleWhiteboardZoomSelect;
