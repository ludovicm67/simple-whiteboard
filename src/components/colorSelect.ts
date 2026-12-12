import { html, css, LitElement } from "lit";
import { customElement, property } from "lit/decorators.js";

@customElement("color-select")
export class ColorSelect extends LitElement {
  static styles = css`
    :host {
      display: inline-flex;
    }

    button {
      display: inline-block;
      width: 24px;
      height: 24px;
      padding: 0;
      margin: 0;
      border: none;
      border-radius: 50%;
      background-color: var(--bg-color, #fff);
      background-image: var(--bg-image, none);
      cursor: pointer;
      /* A hairline keeps light colours (and white) visible on the panel. */
      box-shadow: inset 0 0 0 1px
        var(--sw-swatch-outline, rgba(15, 23, 42, 0.45));
      transition:
        box-shadow 0.15s ease,
        transform 0.12s ease;
    }

    button.transparent {
      background-color: var(--sw-surface, #fff);
      background-image: linear-gradient(
          45deg,
          var(--sw-checker, #d5d8dd) 25%,
          transparent 25%
        ),
        linear-gradient(-45deg, var(--sw-checker, #d5d8dd) 25%, transparent 25%),
        linear-gradient(45deg, transparent 75%, var(--sw-checker, #d5d8dd) 75%),
        linear-gradient(-45deg, transparent 75%, var(--sw-checker, #d5d8dd) 75%);
      background-size: 8px 8px;
      background-position:
        0 0,
        0 4px,
        4px -4px,
        -4px 0;
    }

    button:hover {
      transform: scale(1.1);
    }

    /* The chosen colour sits in an accent ring, set apart by a gap. */
    button[aria-checked="true"] {
      box-shadow:
        inset 0 0 0 1px var(--sw-swatch-outline, rgba(15, 23, 42, 0.45)),
        0 0 0 2px var(--sw-surface, #fff),
        0 0 0 4px var(--sw-accent, #135aa0);
    }

    button:focus-visible {
      outline: 2px solid var(--sw-accent, #135aa0);
      outline-offset: 5px;
    }

    @media (prefers-reduced-motion: reduce) {
      button {
        transition: none;
      }
    }

    /*
     * High contrast (forced colours): a swatch keeps its own colour (it is
     * the whole point), with a system border, and the chosen one is marked
     * with the system highlight rather than a shadow (which is dropped).
     */
    @media (forced-colors: active) {
      button {
        forced-color-adjust: none;
        border: 1px solid CanvasText;
      }
      button[aria-checked="true"] {
        outline: 2px solid Highlight;
        outline-offset: 3px;
      }
    }
  `;

  @property({ type: String })
  color = "#000000";

  @property({ type: Boolean })
  selected = false;

  /** The colour's name, for assistive technology and the tooltip. */
  @property({ type: String })
  label = "";

  /**
   * Whether this swatch is the one Tab reaches in its group: the group is a
   * single tab stop, and the arrow keys move between its swatches.
   */
  @property({ type: Boolean })
  tabbable = true;

  /** Focus the swatch's button. */
  override focus(options?: FocusOptions): void {
    this.shadowRoot?.querySelector("button")?.focus(options);
  }

  updated(changedProperties: Map<string | number | symbol, unknown>) {
    if (changedProperties.has("color")) {
      this.style.setProperty("--bg-color", this.color);
      if (this.color === "transparent") {
        this.style.setProperty("--bg-image", "var(--transparent-grid)");
        this.shadowRoot?.querySelector("button")?.classList.add("transparent");
      } else {
        this.style.setProperty("--bg-image", "none");
        this.shadowRoot?.querySelector("button")?.classList.remove("transparent");
      }
    }

  }

  handleClick() {
    this.dispatchEvent(
      new CustomEvent("color-click", {
        detail: { color: this.color },
        bubbles: true,
        composed: true,
      })
    );
  }

  render() {
    const name = this.label || this.color;
    return html`<button
      type="button"
      role="radio"
      aria-checked=${this.selected ? "true" : "false"}
      tabindex=${this.tabbable ? 0 : -1}
      aria-label=${name}
      title=${name}
      @click="${this.handleClick}"
    ></button>`;
  }
}
