import { html, css, LitElement } from "lit";
import { customElement, property } from "lit/decorators.js";

/**
 * Human-readable names for the palette, so a swatch announces "Red" rather
 * than "#ff1a40". Anything outside the palette falls back to its value.
 */
const COLOR_NAMES: Record<string, string> = {
  transparent: "No fill",
  // Stroke palette
  "#000000": "Black",
  "#ff1a40": "Red",
  "#29b312": "Green",
  "#135aa0": "Blue",
  "#fc8653": "Orange",
  "#8b3fd9": "Violet",
  // Fill palette
  "#ff8dad": "Pink",
  "#9bff8c": "Light green",
  "#8fddff": "Light blue",
  "#ffc7a9": "Peach",
  "#d3b8ff": "Lavender",
  // Sticky-note paper
  "#ffe084": "Yellow",
  "#ffc2d1": "Pink",
  "#b8f2c9": "Mint",
  "#a9d5ff": "Sky blue",
  "#ffd7a8": "Peach",
  "#dccbff": "Lavender",
};

const colorName = (color: string): string =>
  COLOR_NAMES[color.toLowerCase()] ?? color;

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
      box-shadow: inset 0 0 0 1px var(--sw-swatch-outline, rgba(15, 23, 42, 0.14));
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
        inset 0 0 0 1px var(--sw-swatch-outline, rgba(15, 23, 42, 0.14)),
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
  `;

  @property({ type: String })
  color = "#000000";

  @property({ type: Boolean })
  selected = false;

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
    const name = colorName(this.color);
    return html`<button
      type="button"
      role="radio"
      aria-checked=${this.selected ? "true" : "false"}
      aria-label=${name}
      title=${name}
      @click="${this.handleClick}"
    ></button>`;
  }
}
