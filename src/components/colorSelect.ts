import { html, css, LitElement, unsafeCSS } from "lit";
import { property } from "lit/decorators.js";
import { parseColor } from "../lib/theme";
import { defineElement } from "../lib/dom";

/** A check mark (the Lucide "Check" icon), as a mask. */
const CHECK_MASK = `url("data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="black" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>'
)}")`;

/**
 * The check mark's colour on a swatch: black or white, whichever contrasts
 * more with it; the text colour on a transparent swatch (or one this cannot
 * read), which shows the panel through.
 */
const checkColor = (color: string): string => {
  const rgba = parseColor(color);
  if (!rgba || rgba[3] < 0.5) {
    return "var(--sw-text, #0f172a)";
  }
  const linear = (c: number) =>
    c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  const luminance =
    0.2126 * linear(rgba[0]) +
    0.7152 * linear(rgba[1]) +
    0.0722 * linear(rgba[2]);
  // Contrast with black, (L + 0.05) / 0.05, against white, 1.05 / (L + 0.05).
  return (luminance + 0.05) ** 2 > 0.0525 ? "#000" : "#fff";
};

@defineElement("simple-whiteboard-color-select")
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
      position: relative;
      /* A hairline keeps light colours (and white) visible on the panel. */
      box-shadow: inset 0 0 0 1px
        var(--sw-swatch-outline, rgba(15, 23, 42, 0.5));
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

    /*
     * The chosen colour sits in an accent ring, set apart by a gap, and
     * carries a check mark (in black or white, whichever shows on it): the
     * focus ring alone, further out, cannot be mistaken for it.
     */
    button[aria-checked="true"] {
      box-shadow:
        inset 0 0 0 1px var(--sw-swatch-outline, rgba(15, 23, 42, 0.5)),
        0 0 0 2px var(--sw-surface, #fff),
        0 0 0 4px var(--sw-accent, #135aa0);
    }
    button[aria-checked="true"]::after {
      content: "";
      position: absolute;
      inset: 0;
      background-color: var(--check-color, #fff);
      -webkit-mask: ${unsafeCSS(CHECK_MASK)} center / 62% no-repeat;
      mask: ${unsafeCSS(CHECK_MASK)} center / 62% no-repeat;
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
     * the whole point), with a system border, and the chosen one gets a
     * ring in the system highlight, inside the focus outline.
     */
    @media (forced-colors: active) {
      button {
        forced-color-adjust: none;
        border: 1px solid CanvasText;
      }
      button[aria-checked="true"] {
        box-shadow:
          0 0 0 2px Canvas,
          0 0 0 4px Highlight;
      }
      button:focus-visible {
        outline-color: CanvasText;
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
      this.style.setProperty("--check-color", checkColor(this.color));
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
      // Listened to on the swatch itself: it stays in the board.
      new CustomEvent("color-click", { detail: { color: this.color } })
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
