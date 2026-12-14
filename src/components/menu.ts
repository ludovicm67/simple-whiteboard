import { html, css, LitElement } from "lit";
import { property, state } from "lit/decorators.js";
import { unsafeHTML } from "lit/directives/unsafe-html.js";
import { getIconSvg } from "../lib/icons";
import { SimpleWhiteboard } from "../simple-whiteboard";
import { isClickWithoutPointer, notePointerPress } from "../lib/dom";
import { defineElement } from "../lib/dom";

@defineElement("simple-whiteboard-menu")
export class SimpleWhiteboardMenu extends LitElement {
  static styles = css`
    /* The tokens (--sw-*) are inherited from the whiteboard. */
    :host {
      color: var(--sw-text);
    }

    .menu-root {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
    }

    .btn-container {
      box-shadow: var(--sw-highlight), var(--sw-shadow);
      background-color: var(--sw-surface-translucent);
      -webkit-backdrop-filter: var(--sw-glass);
      backdrop-filter: var(--sw-glass);
      border: 1px solid var(--sw-border);
      user-select: none;
      padding: 5px;
      border-radius: var(--sw-radius);
    }

    .menu-button {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      background-color: transparent;
      color: inherit;
      width: 36px;
      height: 36px;
      border-radius: var(--sw-radius-sm);
      padding: 0;
      border: none;
      cursor: pointer;
      transition: background-color 0.15s ease, color 0.15s ease;
    }
    .menu-button svg {
      width: 18px;
      height: 18px;
    }
    .menu-button:hover {
      background-color: var(--sw-hover);
    }
    .menu-button.active {
      background-color: var(--sw-accent-soft);
      color: var(--sw-accent);
    }
    .menu-button:focus-visible,
    .menu-item:focus-visible,
    .submenu-item:focus-visible {
      outline: 2px solid var(--sw-accent);
      outline-offset: -2px;
    }

    /* Dropdown panels (top-level and submenus). */
    .dropdown,
    .submenu {
      list-style-type: none;
      margin: 0;
      padding: 4px;
      background-color: var(--sw-surface-translucent);
      -webkit-backdrop-filter: var(--sw-glass);
      backdrop-filter: var(--sw-glass);
      box-shadow: var(--sw-highlight), var(--sw-shadow);
      border: 1px solid var(--sw-border);
      border-radius: var(--sw-radius);
    }

    .dropdown {
      margin-top: 8px;
      min-width: 200px;
      display: none;
    }
    .dropdown.open {
      display: block;
      animation: menu-pop 0.13s ease;
    }

    /* Menu rows: [icon] [label] [chevron/spacer]. */
    .menu-item,
    .submenu-item {
      width: 100%;
      font: inherit;
      text-align: left;
      background: none;
      border: none;
      display: flex;
      align-items: center;
      gap: 10px;
      font-size: 13.5px;
      padding: 8px 10px;
      cursor: pointer;
      border-radius: var(--sw-radius-sm);
      position: relative;
      white-space: nowrap;
      color: inherit;
    }
    .menu-item:hover,
    .submenu-item:hover,
    .menu-item-wrap.open > .menu-item {
      background-color: var(--sw-hover);
    }

    .menu-item-icon,
    .menu-item-chevron,
    .submenu-check {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: var(--sw-text-muted);
      flex: none;
    }
    .menu-item-label {
      flex: 1;
    }
    .menu-item-chevron {
      margin-left: 6px;
    }
    .submenu-check {
      width: 16px;
    }

    /*
     * Submenus open to the right of their parent row. Opening is driven by
     * state rather than by hover alone, so pointer and keyboard both open
     * them and aria-expanded always tells the truth.
     */
    .submenu {
      position: absolute;
      top: -5px;
      left: calc(100% + 4px);
      min-width: 170px;
      display: none;
    }
    .menu-item-wrap {
      position: relative;
    }
    .menu-item-wrap.open > .submenu {
      display: block;
      animation: menu-pop 0.13s ease;
    }
    .submenu-scroll {
      /* At most the room left below it in the board (see \`updated()\`). */
      max-height: min(260px, var(--sw-submenu-space, 260px));
      box-sizing: border-box;
      overflow-y: auto;
      scrollbar-width: thin;
    }

    /*
     * A narrow board has no room beside the menu: submenus open inside it,
     * below their row, rather than off the edge of the board.
     */
    @container (max-width: 560px) {
      .submenu {
        position: static;
        min-width: 0;
        margin: 2px 0 4px 18px;
        padding: 0 0 0 4px;
        background: none;
        -webkit-backdrop-filter: none;
        backdrop-filter: none;
        box-shadow: none;
        border: none;
        border-left: 1px solid var(--sw-border);
        border-radius: 0;
      }
    }

    .submenu-item.active {
      color: var(--sw-accent);
    }
    .submenu-item.active .submenu-check {
      color: var(--sw-accent);
    }

    @keyframes menu-pop {
      from {
        opacity: 0;
        transform: translateY(-6px) scale(0.98);
      }
      to {
        opacity: 1;
        transform: none;
      }
    }
    /* The board's own rule does not reach into this shadow root. */
    @media (prefers-reduced-motion: reduce) {
      .dropdown,
      .submenu {
        animation: none;
      }
    }
  `;

  @property()
  instance: SimpleWhiteboard | null = null;

  @state()
  isMenuOpen = false;

  /** Which submenu is currently open, if any. */
  @state()
  openSubmenu: string | null = null;

  // Close the menu when clicking anywhere outside of it.
  private readonly onDocumentPointerDown = (e: Event) => {
    if (this.isMenuOpen && !e.composedPath().includes(this)) {
      this.isMenuOpen = false;
      this.openSubmenu = null;
    }
  };

  private readonly onLanguageChanged = () => this.requestUpdate();

  // Close the menu when pressing Escape.
  private readonly onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "Escape") {
      return;
    }
    // Escape closes the open submenu first, then the menu itself.
    if (this.openSubmenu) {
      const parent = this.submenuParent(this.openSubmenu);
      const inside = this.shadowRoot?.activeElement?.closest(".submenu");
      this.openSubmenu = null;
      if (inside) {
        parent?.focus();
      }
      return;
    }
    if (this.isMenuOpen) {
      this.closeMenu();
    }
  };

  /**
   * Close the menu. Focus inside it (on an entry about to be hidden) goes back
   * to the menu button, rather than being dropped to the page.
   */
  private closeMenu(): void {
    const focused = this.shadowRoot?.activeElement;
    this.isMenuOpen = false;
    this.setSubmenu(null);
    if (focused?.closest(".dropdown")) {
      this.shadowRoot
        ?.querySelector<HTMLButtonElement>(".menu-button")
        ?.focus();
    }
  }

  connectedCallback(): void {
    if (!this.instance) {
      throw new Error("SimpleWhiteboard instance is required");
    }

    const i18nContext = this.instance.getI18nContext();
    const i18n = i18nContext.getInstance();
    i18n.on("languageChanged", this.onLanguageChanged);

    document.addEventListener("pointerdown", this.onDocumentPointerDown);
    document.addEventListener("keydown", this.onKeyDown);

    super.connectedCallback();
  }

  disconnectedCallback(): void {
    if (this.instance) {
      const i18nContext = this.instance.getI18nContext();
      const i18n = i18nContext.getInstance();
      // Only remove our own listener: the instance is shared with the board.
      i18n.off("languageChanged", this.onLanguageChanged);
    }
    document.removeEventListener("pointerdown", this.onDocumentPointerDown);
    document.removeEventListener("keydown", this.onKeyDown);
    super.disconnectedCallback();
  }

  /**
   * Open a submenu (and close any other), or close it again.
   */
  private setSubmenu(id: string | null): void {
    this.openSubmenu = id;
  }

  /** The entry that opens a submenu. */
  private submenuParent(id: string): HTMLElement | null {
    return (
      this.shadowRoot?.querySelector<HTMLElement>(
        `[data-submenu="${id}"] > .menu-item`
      ) ?? null
    );
  }

  /** Focus an entry once the menu is rendered (it may just be opening). */
  private focusAfterUpdate(selector: string): void {
    void this.updateComplete.then(() =>
      this.shadowRoot?.querySelector<HTMLElement>(selector)?.focus()
    );
  }

  /** Open a submenu and focus its first entry (from the keyboard). */
  private enterSubmenu(id: string): void {
    this.setSubmenu(id);
    this.focusAfterUpdate(`[data-submenu="${id}"] .submenu button`);
  }

  /**
   * The menu's keyboard: the arrow keys, Home and End move between the
   * entries of a level, Right (or Enter) opens a submenu and Left closes it,
   * Tab leaves the menu (closing it). Escape is handled on the document.
   */
  private handleMenuKeyDown(e: KeyboardEvent): void {
    const active = this.shadowRoot?.activeElement as HTMLElement | null;
    const submenu = active?.closest(".submenu");
    const level = [
      ...(submenu
        ? submenu.querySelectorAll<HTMLElement>(":scope > li > button")
        : this.shadowRoot?.querySelectorAll<HTMLElement>(
            ".dropdown > li > .menu-item"
          ) ?? []),
    ];
    const index = active ? level.indexOf(active) : -1;
    if (index < 0) {
      return;
    }
    let next: number | null = null;
    switch (e.key) {
      case "ArrowDown":
        next = (index + 1) % level.length;
        break;
      case "ArrowUp":
        next = (index - 1 + level.length) % level.length;
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = level.length - 1;
        break;
      case "ArrowRight": {
        const id = active?.parentElement?.dataset.submenu;
        if (submenu || !id) {
          return;
        }
        this.enterSubmenu(id);
        break;
      }
      case "ArrowLeft": {
        const id = submenu?.parentElement?.dataset.submenu;
        if (!id) {
          return;
        }
        this.setSubmenu(null);
        this.submenuParent(id)?.focus();
        break;
      }
      case "Tab":
        this.isMenuOpen = false;
        this.setSubmenu(null);
        return;
      default:
        return;
    }
    e.preventDefault();
    // The board's own arrow keys (nudging, panning) stay out of it.
    e.stopPropagation();
    if (next !== null) {
      level[next].focus();
    }
  }

  /**
   * Render a Lucide icon by name.
   */
  private icon(name: string, size = 16) {
    return unsafeHTML(getIconSvg(name, { width: size, height: size }));
  }

  renderLocaleSelect() {
    if (!this.instance || this.instance.hideLocalePicker) {
      return null;
    }

    const i18nContext = this.instance.getI18nContext();

    const locales = [
      { value: "cs-CZ", label: "Čeština (CZ)" },
      { value: "cs", label: "Čeština" },
      { value: "de-DE", label: "Deutsch (DE)" },
      { value: "de", label: "Deutsch" },
      { value: "en-US", label: "English (US)" },
      { value: "en", label: "English" },
      { value: "es-AR", label: "Español (AR)" },
      { value: "es-CL", label: "Español (CL)" },
      { value: "es-CO", label: "Español (CO)" },
      { value: "es-ES", label: "Español (ES)" },
      { value: "es-MX", label: "Español (MX)" },
      { value: "es-PE", label: "Español (PE)" },
      { value: "es", label: "Español" },
      { value: "fr-FR", label: "Français (FR)" },
      { value: "fr", label: "Français" },
      { value: "it-IT", label: "Italiano (IT)" },
      { value: "it", label: "Italiano" },
      { value: "pl-PL", label: "Polski (PL)" },
      { value: "pl", label: "Polski" },
      { value: "pt-BR", label: "Português (BR)" },
      { value: "pt-PT", label: "Português (PT)" },
      { value: "pt", label: "Português" },
      { value: "tr-TR", label: "Türkçe (TR)" },
      { value: "tr", label: "Türkçe" },
    ];

    const currentLocale = i18nContext.getLocale();

    return html`
      <li
        role="none"
        data-submenu="language"
        class="menu-item-wrap ${this.openSubmenu === "language" ? "open" : ""}"
        @mouseenter=${() => this.setSubmenu("language")}
        @mouseleave=${() => this.setSubmenu(null)}
      >
        <button
          type="button"
          class="menu-item"
          role="menuitem"
          aria-haspopup="true"
          aria-expanded=${this.openSubmenu === "language"}
          @pointerdown=${notePointerPress}
          @click=${(e: MouseEvent) =>
            isClickWithoutPointer(e)
              ? this.enterSubmenu("language")
              : this.setSubmenu("language")}
        >
          <span class="menu-item-icon">${this.icon("Languages")}</span>
          <span class="menu-item-label">${i18nContext.t("menu-language")}</span>
          <span class="menu-item-chevron">${this.icon("ChevronRight")}</span>
        </button>
        <ul class="submenu submenu-scroll" role="menu">
          ${locales.map((locale) => {
            const isActive = currentLocale === locale.value;
            return html`<li role="none">
              <button
                type="button"
                class="submenu-item ${isActive ? "active" : ""}"
                role="menuitemradio"
                aria-checked=${isActive}
                @click=${() => {
                  i18nContext.setLocale(locale.value);
                  this.closeMenu();
                }}
              >
                <span class="submenu-check"
                  >${isActive ? this.icon("Check", 15) : null}</span
                >
                <span class="menu-item-label" lang=${locale.value}
                  >${locale.label}</span
                >
              </button>
            </li>`;
          })}
        </ul>
      </li>
    `;
  }

  private exportFileName(suffix = ""): string {
    const dateTime = new Date().toISOString().replace(/:/g, "-");
    return `whiteboard${suffix}-${dateTime}.png`;
  }

  exportCurrentCanvasAsPng() {
    if (this.instance) {
      this.instance.downloadCurrentCanvasAsPng({
        fileName: this.exportFileName(),
      });
    }
    this.closeMenu();
  }

  exportFullViewAsPng() {
    if (this.instance) {
      void this.instance.downloadFullViewAsPng({
        fileName: this.exportFileName("-full"),
      });
    }
    this.closeMenu();
  }

  exportSelectedAreaAsPng() {
    if (this.instance) {
      // Enters area-selection mode; the export happens once the user drags a
      // rectangle on the canvas.
      this.instance.startAreaExport({
        fileName: this.exportFileName("-area"),
      });
    }
    this.isMenuOpen = false;
    this.setSubmenu(null);
    // The area is picked on the board: from the keyboard, Enter there
    // exports the selection or the view.
    this.instance?.getCanvasElement()?.focus({ preventScroll: true });
  }

  /**
   * Fit the open language list in the room below it, inside the board, so a
   * short board (or a big zoom of the page) scrolls it rather than cutting it
   * off.
   */
  protected updated(): void {
    const entry = this.shadowRoot?.querySelector('[data-submenu="language"]');
    if (this.openSubmenu !== "language" || !this.instance || !entry) {
      return;
    }
    const board = this.instance.getBoundingClientRect();
    // The list starts level with its row beside it, or below it when it
    // opens inside the menu (on a narrow board).
    const row = entry.querySelector(".menu-item") as HTMLElement | null;
    const list = entry.querySelector(".submenu");
    const below =
      list !== null && getComputedStyle(list).position === "static";
    const top =
      entry.getBoundingClientRect().top +
      (below && row ? row.offsetHeight + 2 : 0);
    const room = board.bottom - top - 8;
    this.style.setProperty(
      "--sw-submenu-space",
      `${Math.max(80, Math.floor(room))}px`
    );
  }

  render() {
    if (!this.instance) {
      return null;
    }

    const i18nContext = this.instance.getI18nContext();

    return html`
      <div class="menu-root">
        <div class="btn-container">
          <button
            class="menu-button ${this.isMenuOpen ? "active" : ""}"
            aria-label=${i18nContext.t("menu-label")}
            aria-haspopup="true"
            aria-expanded=${this.isMenuOpen}
            @pointerdown=${notePointerPress}
            @click=${(e: MouseEvent) => {
              this.isMenuOpen = !this.isMenuOpen;
              // Opened from the keyboard (or assistive technology): the focus
              // goes into the menu.
              if (this.isMenuOpen && isClickWithoutPointer(e)) {
                this.focusAfterUpdate(".dropdown > li > .menu-item");
              }
            }}
            @keydown=${(e: KeyboardEvent) => {
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                e.stopPropagation();
                this.isMenuOpen = true;
                this.focusAfterUpdate(
                  e.key === "ArrowDown"
                    ? ".dropdown > li:first-child > .menu-item"
                    : ".dropdown > li:last-child > .menu-item"
                );
              }
            }}
          >
            ${this.icon("Menu", 18)}
          </button>
        </div>

        <ul
          class="dropdown ${this.isMenuOpen ? "open" : ""}"
          role="menu"
          @keydown=${(e: KeyboardEvent) => this.handleMenuKeyDown(e)}
        >
          <li
            role="none"
            data-submenu="export"
            class="menu-item-wrap ${this.openSubmenu === "export" ? "open" : ""}"
            @mouseenter=${() => this.setSubmenu("export")}
            @mouseleave=${() => this.setSubmenu(null)}
          >
            <button
              type="button"
              class="menu-item"
              role="menuitem"
              aria-haspopup="true"
              aria-expanded=${this.openSubmenu === "export"}
              @pointerdown=${notePointerPress}
              @click=${(e: MouseEvent) =>
                isClickWithoutPointer(e)
                  ? this.enterSubmenu("export")
                  : this.setSubmenu("export")}
            >
              <span class="menu-item-icon">${this.icon("Download")}</span>
              <span class="menu-item-label"
                >${i18nContext.t("menu-export")}</span
              >
              <span class="menu-item-chevron">${this.icon("ChevronRight")}</span>
            </button>
            <ul class="submenu" role="menu">
              <li role="none">
                <button
                  type="button"
                  class="submenu-item"
                  role="menuitem"
                  @click=${() => this.exportCurrentCanvasAsPng()}
                >
                <span class="menu-item-icon">${this.icon("ImageDown")}</span>
                <span class="menu-item-label"
                  >${i18nContext.t("menu-export-current-view-png")}</span
                >
              </button>
              </li>
              <li role="none">
                <button
                  type="button"
                  class="submenu-item"
                  role="menuitem"
                  @click=${() => this.exportFullViewAsPng()}
                >
                <span class="menu-item-icon">${this.icon("Maximize")}</span>
                <span class="menu-item-label"
                  >${i18nContext.t("menu-export-full-view-png")}</span
                >
              </button>
              </li>
              <li role="none">
                <button
                  type="button"
                  class="submenu-item"
                  role="menuitem"
                  @click=${() => this.exportSelectedAreaAsPng()}
                >
                <span class="menu-item-icon">${this.icon("Crop")}</span>
                <span class="menu-item-label"
                  >${i18nContext.t("menu-export-selected-area-png")}</span
                >
              </button>
              </li>
            </ul>
          </li>
          ${this.renderLocaleSelect()}
        </ul>
      </div>
    `;
  }
}

export default SimpleWhiteboardMenu;
