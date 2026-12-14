import { css } from "lit";

/**
 * The dark theme's tokens, applied with `theme="dark"`, or with
 * `theme="auto"` on a system that prefers dark.
 */
const darkTokens = css`
  color-scheme: dark;
  --sw-board: #141417;
  --sw-surface: #23252c;
  --sw-surface-muted: #2e3139;
  --sw-border: rgba(255, 255, 255, 0.09);
  --sw-text: #e6e8eb;
  --sw-text-muted: #a2a9b4;
  --sw-text-disabled: rgba(255, 255, 255, 0.28);
  --sw-accent: #7ab4ff;
  --sw-accent-soft: rgba(122, 180, 255, 0.16);
  --sw-accent-contrast: #0b1a2e;
  --sw-hover: rgba(255, 255, 255, 0.06);
  --sw-pressed: rgba(255, 255, 255, 0.11);
  --sw-danger: #ff8a80;
  --sw-danger-soft: rgba(255, 138, 128, 0.12);
  --sw-danger-contrast: #2b0b08;
  --sw-tooltip: #e6e8eb;
  --sw-tooltip-text: #1b1d22;
  --sw-swatch-outline: rgba(255, 255, 255, 0.45);
  --sw-checker: #474b55;
  --sw-dots: #34373f;
  --sw-backdrop: rgba(0, 0, 0, 0.5);
  --sw-highlight: inset 0 1px 0 rgba(255, 255, 255, 0.06);
  --sw-shadow: 0 1px 2px rgba(0, 0, 0, 0.3),
    0 4px 12px -2px rgba(0, 0, 0, 0.35),
    0 12px 32px -8px rgba(0, 0, 0, 0.45);
`;

export const styles = css`
  /*
   * Design tokens.
   * These custom properties can be overridden from the outside to theme the
   * whiteboard (e.g. \`simple-whiteboard { --sw-accent: #7c3aed; }\`).
   */
  :host([hidden]) {
    display: none;
  }
  :host {
    /* A block filling its container, as the board always has: a width and
       a height set on the element apply too. */
    display: block;
    height: 100%;
    color-scheme: light;
    --sw-board: #fcfcff;
    --sw-surface: #ffffff;
    /* Frosted, semi-transparent surface used by every floating panel: opaque
       enough that its muted text stays readable over the drawing. */
    --sw-surface-translucent: color-mix(
      in srgb,
      var(--sw-surface) 92%,
      transparent
    );
    --sw-surface-muted: #f2f3f5;
    --sw-border: rgba(15, 23, 42, 0.08);
    --sw-text: #1f2933;
    --sw-text-muted: #59626d;
    --sw-text-disabled: rgba(15, 23, 42, 0.25);
    --sw-accent: #135aa0;
    --sw-accent-soft: rgba(19, 90, 160, 0.12);
    --sw-accent-contrast: #ffffff;
    --sw-hover: rgba(15, 23, 42, 0.05);
    --sw-pressed: rgba(15, 23, 42, 0.09);
    --sw-danger: #b3261e;
    --sw-danger-soft: rgba(179, 38, 30, 0.08);
    --sw-danger-contrast: #ffffff;
    --sw-tooltip: #1f2933;
    --sw-tooltip-text: #ffffff;
    /* A hairline that keeps light swatches visible on the panels. */
    --sw-swatch-outline: rgba(15, 23, 42, 0.5);
    /* The squares of the "no fill" swatch. */
    --sw-checker: #d5d8dd;
    /* The dotted background, drawn on the canvas. */
    --sw-dots: #d7dbe3;
    /* Behind the confirmation dialog. */
    --sw-backdrop: rgba(15, 23, 42, 0.28);
    /* The panels' glass: how the board behind them is blurred, and the light
       catching their top edge. */
    --sw-glass: blur(18px) saturate(180%);
    --sw-highlight: inset 0 1px 0 rgba(255, 255, 255, 0.7);
    --sw-radius: 12px;
    --sw-radius-sm: 8px;
    --sw-shadow: 0 1px 2px rgba(15, 23, 42, 0.05),
      0 4px 12px -2px rgba(15, 23, 42, 0.08),
      0 12px 32px -8px rgba(15, 23, 42, 0.12);

    overflow: hidden;
  }

  :host([theme="dark"]) {
    ${darkTokens}
  }

  @media (prefers-color-scheme: dark) {
    :host([theme="auto"]) {
      ${darkTokens}
    }
  }

  .root {
    height: 100%;
    width: 100%;
    background-color: var(--sw-board);
    color: var(--sw-text);
    position: relative;
    overflow: hidden;
    font-size: 14px;
    line-height: 1.4;
    -webkit-font-smoothing: antialiased;
    /* Narrow-board layouts follow the board's own width, not the window's. */
    container-type: inline-size;
  }

  /*
   * Every floating panel (toolbar, menu, options, footer) shares one look: a
   * frosted surface with a hairline border and a soft, layered shadow.
   */
  .tools,
  .tools-options,
  .footer-tools {
    background-color: var(--sw-surface-translucent);
    -webkit-backdrop-filter: var(--sw-glass);
    backdrop-filter: var(--sw-glass);
    border: 1px solid var(--sw-border);
    border-radius: var(--sw-radius);
    box-shadow: var(--sw-highlight), var(--sw-shadow);
  }

  .button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    background-color: var(--sw-surface-muted);
    border-radius: var(--sw-radius-sm);
    padding: 7px 12px;
    border: 1px solid transparent;
    color: var(--sw-text);
    cursor: pointer;
    font: inherit;
    font-weight: 500;
    font-size: 13px;
    transition:
      background-color 0.15s ease,
      color 0.15s ease,
      border-color 0.15s ease;
  }
  .button:hover {
    background-color: var(--sw-pressed);
  }

  /* Deleting is quiet until hovered, and never relies on colour alone: it
     carries a trash icon. */
  .button-delete {
    margin-top: 14px;
    background-color: transparent;
    border-color: var(--sw-border);
    color: var(--sw-danger);
  }
  .button-delete:hover {
    background-color: var(--sw-danger-soft);
    border-color: color-mix(in srgb, var(--sw-danger) 30%, transparent);
  }

  .width-100-percent {
    width: 100%;
  }

  .hidden {
    display: none;
  }

  /*
   * Available to assistive technology, invisible on screen. Unlike
   * \`display: none\` it stays focusable, which matters for the controls it
   * hides (the file input behind the "select a picture" button) and lets the
   * canvas carry instructions and a live region for what happens on it.
   */
  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: -1px;
    padding: 0;
    border: 0;
    overflow: hidden;
    clip: rect(0 0 0 0);
    clip-path: inset(50%);
    white-space: nowrap;
  }

  /* The visible button has to show the focus its hidden input receives. */
  label.button:has(+ input:focus-visible) {
    outline: 2px solid var(--sw-accent);
    outline-offset: 2px;
  }

  canvas:focus-visible {
    outline: 2px solid var(--sw-accent);
    outline-offset: -2px;
  }

  /* Keyboard focus should always be clearly visible for accessibility. */
  button:focus-visible,
  input:focus-visible {
    outline: 2px solid var(--sw-accent);
    outline-offset: 2px;
  }

  .menu {
    position: absolute;
    z-index: 2;
    top: 16px;
    left: 16px;
    user-select: none;
  }

  /* ------------------------------------------------------------- toolbar */

  .tools {
    display: flex;
    flex-direction: row;
    align-items: center;
    justify-content: start;
    user-select: none;
    gap: 2px;
    padding: 5px;
    /* Centred between gutters that keep it clear of the menu button. */
    position: absolute;
    z-index: 1;
    top: 16px;
    left: 72px;
    right: 72px;
    margin: 0 auto;
    width: max-content;
    max-width: calc(100% - 144px);
    overflow-x: auto;
    white-space: nowrap;
    scrollbar-width: none;
  }
  .tools::-webkit-scrollbar {
    display: none;
  }

  /* Some tools are out of view: the fading edge shows the toolbar scrolls. */
  .tools.tools--more {
    -webkit-mask-image: linear-gradient(
      to right,
      #000 calc(100% - 28px),
      transparent
    );
    mask-image: linear-gradient(to right, #000 calc(100% - 28px), transparent);
  }

  .tools button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    width: 36px;
    height: 36px;
    background-color: transparent;
    color: var(--sw-text);
    border: none;
    cursor: pointer;
    padding: 0;
    border-radius: var(--sw-radius-sm);
    transition:
      background-color 0.15s ease,
      color 0.15s ease,
      box-shadow 0.15s ease;
    position: relative;
  }

  .tools button svg {
    width: 18px;
    height: 18px;
  }

  .tools button:hover {
    background-color: var(--sw-hover);
  }

  .tools button:active {
    background-color: var(--sw-pressed);
  }

  /* The current tool is filled with the accent colour. */
  .tools .tools--active,
  .tools .tools--active:hover {
    background-color: var(--sw-accent);
    color: var(--sw-accent-contrast);
    box-shadow: 0 1px 3px color-mix(in srgb, var(--sw-accent) 45%, transparent);
  }

  /* Divides groups of related tools. */
  .tools-separator {
    flex: none;
    width: 1px;
    height: 20px;
    margin: 0 5px;
    background-color: var(--sw-border);
  }

  #tools-tooltip {
    position: absolute;
    top: 66px;
    z-index: 2;
    display: none;
    background-color: var(--sw-tooltip);
    color: var(--sw-tooltip-text);
    box-shadow: 0 4px 12px rgba(15, 23, 42, 0.18);
    padding: 5px 9px;
    font-size: 12px;
    font-weight: 500;
    border-radius: var(--sw-radius-sm);
    /* One line per line of text: the label, then any keyboard hint, which
       wraps on a board too narrow for it (it stays inside the board). */
    white-space: pre-line;
    max-width: calc(100% - 8px);
    box-sizing: border-box;
    overflow-wrap: anywhere;
  }

  /* -------------------------------------------------------- options panel */

  .tools-options {
    user-select: none;
    position: absolute;
    z-index: 1;
    top: 76px;
    left: 16px;
    width: 240px;
    padding: 14px 16px 16px;
    /* Padding and border included, it ends 6px above the footer. */
    max-height: calc(100% - 172px);
    overflow-y: auto;
    scrollbar-width: thin;
  }

  /* Section labels. */
  .tools-options p {
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--sw-text-muted);
    margin: 0 0 8px;
  }

  .tools-options p:not(:first-child) {
    margin-top: 16px;
  }

  /* Width and height of the selection, side by side. */
  .size-fields {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }
  .size-field {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 12px;
    color: var(--sw-text-muted);
  }
  .size-field input,
  .text-field {
    box-sizing: border-box;
    width: 100%;
    min-width: 0;
    height: 32px;
    padding: 0 8px;
    font: inherit;
    font-size: 13px;
    color: var(--sw-text);
    background-color: var(--sw-surface);
    border: 1px solid var(--sw-swatch-outline);
    border-radius: calc(var(--sw-radius) / 2);
    /* The panel is not selectable, but what is typed here is. */
    -webkit-user-select: text;
    user-select: text;
  }
  /* The angle sits under the size fields, as wide as one of them. */
  .angle-field {
    width: calc(50% - 4px);
    margin-top: 8px;
  }
  /* Why a field put its value back, under it. */
  .field-error {
    margin: 6px 0 0;
    font-size: 12px;
    color: var(--sw-danger);
  }
  .size-field input[aria-invalid="true"] {
    border-color: var(--sw-danger);
  }
  .size-field input:focus-visible,
  .text-field:focus-visible {
    outline: 2px solid var(--sw-accent);
    outline-offset: 1px;
  }
  .size-field input:disabled {
    color: var(--sw-text-disabled);
    border-style: dashed;
  }

  /* A row of colour swatches: the presets, then the custom colour picker. */
  .color-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }

  .tools-options [role="radiogroup"] {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  /*
   * The custom colour picker, drawn as one more swatch: a colour wheel until a
   * custom colour is in use, then that colour, ringed like a chosen swatch.
   * The input's own swatch is hidden so its background shows instead.
   */
  .color-custom {
    -webkit-appearance: none;
    appearance: none;
    display: block;
    box-sizing: border-box;
    width: 24px;
    height: 24px;
    padding: 0;
    margin: 0;
    border: none;
    border-radius: 50%;
    background: conic-gradient(
      #ff1a40,
      #fc8653,
      #ffe084,
      #29b312,
      #8fddff,
      #135aa0,
      #8b3fd9,
      #ff1a40
    );
    box-shadow: inset 0 0 0 1px var(--sw-swatch-outline);
    cursor: pointer;
    transition:
      box-shadow 0.15s ease,
      transform 0.12s ease;
  }

  .color-custom::-webkit-color-swatch-wrapper {
    padding: 0;
  }

  /* Separate rules: a browser drops a whole rule naming a pseudo-element it
     does not know. */
  .color-custom::-webkit-color-swatch {
    opacity: 0;
  }

  .color-custom::-moz-color-swatch {
    opacity: 0;
  }

  .color-custom:hover {
    transform: scale(1.1);
  }

  .color-custom--active {
    background: var(--custom-color);
    box-shadow:
      inset 0 0 0 1px var(--sw-swatch-outline),
      0 0 0 2px var(--sw-surface),
      0 0 0 4px var(--sw-accent);
  }

  .color-custom:focus-visible {
    outline: 2px solid var(--sw-accent);
    outline-offset: 5px;
  }

  /* A slim range slider with a round thumb, following the accent colour. */
  .tools-options input[type="range"] {
    -webkit-appearance: none;
    appearance: none;
    display: block;
    height: 20px;
    margin: 0;
    background: transparent;
    cursor: pointer;
  }
  /* The track shares the swatch outline: at least 3:1 against the panel. */
  .tools-options input[type="range"]::-webkit-slider-runnable-track {
    height: 4px;
    border-radius: 999px;
    background-color: var(--sw-swatch-outline);
  }
  .tools-options input[type="range"]::-moz-range-track {
    height: 4px;
    border-radius: 999px;
    background-color: var(--sw-swatch-outline);
  }
  .tools-options input[type="range"]::-moz-range-progress {
    height: 4px;
    border-radius: 999px;
    background-color: var(--sw-accent);
  }
  .tools-options input[type="range"]::-webkit-slider-thumb {
    -webkit-appearance: none;
    appearance: none;
    width: 16px;
    height: 16px;
    margin-top: -6px;
    border-radius: 50%;
    background-color: var(--sw-surface);
    border: 2px solid var(--sw-accent);
    box-shadow: 0 1px 3px rgba(15, 23, 42, 0.2);
    transition: transform 0.12s ease;
  }
  .tools-options input[type="range"]::-moz-range-thumb {
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background-color: var(--sw-surface);
    border: 2px solid var(--sw-accent);
    box-shadow: 0 1px 3px rgba(15, 23, 42, 0.2);
    transition: transform 0.12s ease;
  }
  .tools-options input[type="range"]:hover::-webkit-slider-thumb {
    transform: scale(1.12);
  }
  .tools-options input[type="range"]:hover::-moz-range-thumb {
    transform: scale(1.12);
  }
  .tools-options input[type="range"]:focus-visible {
    outline-offset: 4px;
    border-radius: 4px;
  }

  /* Stacking-order ("Arrange") controls: one segmented control. */
  .layer-tools {
    display: flex;
    flex-direction: row;
    gap: 2px;
    padding: 3px;
    border-radius: var(--sw-radius-sm);
    background-color: var(--sw-surface-muted);
  }

  .layer-button {
    flex: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    height: 28px;
    background-color: transparent;
    color: var(--sw-text);
    border: none;
    border-radius: 6px;
    padding: 0;
    cursor: pointer;
    transition:
      background-color 0.15s ease,
      color 0.15s ease,
      box-shadow 0.15s ease;
  }

  .layer-button:hover:not([aria-disabled="true"]) {
    background-color: var(--sw-surface);
    color: var(--sw-accent);
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
  }

  .layer-button[aria-disabled="true"] {
    color: var(--sw-text-disabled);
    cursor: default;
  }

  /* --------------------------------------------------------------- footer */

  .footer-tools {
    position: absolute;
    z-index: 1;
    bottom: 16px;
    left: 16px;
    padding: 4px;
    display: flex;
    flex-direction: row;
    align-items: center;
    gap: 4px;
    color: var(--sw-text-muted);
  }

  .history-tools {
    display: flex;
    flex-direction: row;
    align-items: center;
    gap: 2px;
    padding-right: 4px;
    margin-right: 0;
    border-right: 1px solid var(--sw-border);
  }

  .history-button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    background-color: transparent;
    color: var(--sw-text);
    border: none;
    border-radius: var(--sw-radius-sm);
    padding: 0;
    cursor: pointer;
    transition: background-color 0.15s ease;
  }

  .history-button:hover:not([aria-disabled="true"]) {
    background-color: var(--sw-hover);
  }

  .history-button:active:not([aria-disabled="true"]) {
    background-color: var(--sw-pressed);
  }

  .history-button[aria-disabled="true"] {
    color: var(--sw-text-disabled);
    cursor: default;
  }

  .footer-tools pre {
    margin: 0 6px;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }

  /* On a narrow board the toolbar also takes the space on the right. */
  @container (max-width: 560px) {
    .tools {
      right: 16px;
      max-width: calc(100% - 88px);
    }
  }

  @container (max-width: 450px) {
    /* Across the board: kept short (it scrolls), so the board shows below. */
    .tools-options {
      width: auto;
      right: 16px;
      max-height: min(calc(100% - 172px), 40%);
    }
  }

  /* ------------------------------------------------- confirmation dialog */

  /* The right-click menu, placed where the board was clicked. */
  .context-menu {
    position: absolute;
    z-index: 20;
    min-width: 220px;
    /* On a short board, it scrolls rather than being cut off. */
    max-height: calc(100% - 16px);
    box-sizing: border-box;
    overflow-y: auto;
    scrollbar-width: thin;
    padding: 4px;
    display: flex;
    flex-direction: column;
    background-color: var(--sw-surface-translucent);
    -webkit-backdrop-filter: var(--sw-glass);
    backdrop-filter: var(--sw-glass);
    box-shadow: var(--sw-highlight), var(--sw-shadow);
    border: 1px solid var(--sw-border);
    border-radius: var(--sw-radius);
    color: var(--sw-text);
    user-select: none;
    animation: context-menu-pop 0.12s ease;
  }
  .context-menu:focus {
    outline: none;
  }

  .context-menu-item {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 7px 10px;
    border: none;
    border-radius: var(--sw-radius-sm);
    background: none;
    color: inherit;
    font: inherit;
    font-size: 13.5px;
    text-align: left;
    white-space: nowrap;
    cursor: pointer;
  }
  .context-menu-item:hover:not(:disabled),
  .context-menu-item:focus-visible {
    background-color: var(--sw-hover);
  }
  .context-menu-item:focus-visible {
    outline: 2px solid var(--sw-accent);
    outline-offset: -2px;
  }
  .context-menu-item:disabled {
    color: var(--sw-text-disabled);
    cursor: default;
  }
  .context-menu-item.danger:not(:disabled) {
    color: var(--sw-danger);
  }

  .context-menu-icon {
    display: inline-flex;
    flex: none;
    color: var(--sw-text-muted);
  }
  .context-menu-item.danger:not(:disabled) .context-menu-icon {
    color: inherit;
  }
  .context-menu-item:disabled .context-menu-icon {
    color: inherit;
  }

  .context-menu-label {
    flex: 1;
  }

  .context-menu-shortcut {
    margin-left: 16px;
    font: inherit;
    font-size: 12px;
    color: var(--sw-text-muted);
  }
  .context-menu-item:disabled .context-menu-shortcut {
    color: inherit;
  }

  .context-menu-separator {
    height: 1px;
    margin: 4px 6px;
    background-color: var(--sw-border);
  }

  @keyframes context-menu-pop {
    from {
      opacity: 0;
      transform: scale(0.97);
    }
    to {
      opacity: 1;
      transform: none;
    }
  }

  .confirm {
    margin: auto;
    max-width: min(380px, calc(100% - 32px));
    padding: 24px;
    border: 1px solid var(--sw-border);
    border-radius: 16px;
    background-color: var(--sw-surface);
    color: var(--sw-text);
    box-shadow:
      0 2px 6px rgba(15, 23, 42, 0.06),
      0 24px 56px -12px rgba(15, 23, 42, 0.3);
  }

  .confirm[open] {
    animation: confirm-pop 0.16s ease;
  }

  .confirm::backdrop {
    background-color: var(--sw-backdrop);
    -webkit-backdrop-filter: blur(3px);
    backdrop-filter: blur(3px);
  }

  .confirm-title {
    margin: 0;
    font-size: 17px;
    font-weight: 650;
    letter-spacing: -0.01em;
  }

  .confirm-message {
    margin: 8px 0 0;
    font-size: 14px;
    line-height: 1.5;
    color: var(--sw-text-muted);
  }

  .confirm-actions {
    margin-top: 24px;
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }

  .confirm-actions .button {
    padding: 9px 16px;
    font-size: 14px;
    font-weight: 600;
  }

  /* The destructive choice looks like one, and not by colour alone: it is the
     filled button, the safe one stays quiet. */
  .button-danger {
    background-color: var(--sw-danger);
    border-color: var(--sw-danger);
    color: var(--sw-danger-contrast);
  }
  .button-danger:hover {
    background-color: color-mix(in srgb, var(--sw-danger) 82%, #000);
    border-color: color-mix(in srgb, var(--sw-danger) 82%, #000);
  }

  @keyframes confirm-pop {
    from {
      opacity: 0;
      transform: translateY(8px) scale(0.98);
    }
    to {
      opacity: 1;
      transform: none;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    *,
    *::before,
    *::after {
      animation: none !important;
      transition: none !important;
    }
  }

  /*
   * High contrast (forced colours): backgrounds and shadows are replaced by
   * the system's colours, so states shown with them alone would disappear.
   * The active tool and the chosen custom colour get the system highlight.
   */
  @media (forced-colors: active) {
    .tools .tools--active,
    .tools .tools--active:hover {
      forced-color-adjust: none;
      background: Highlight;
      color: HighlightText;
    }

    .color-custom {
      forced-color-adjust: none;
      border: 1px solid CanvasText;
    }

    .color-custom--active {
      box-shadow:
        0 0 0 2px Canvas,
        0 0 0 4px Highlight;
    }
    .color-custom:focus-visible {
      outline-color: CanvasText;
    }

    .tools-options input[type="range"] {
      forced-color-adjust: none;
      --sw-swatch-outline: CanvasText;
      --sw-accent: Highlight;
    }

    .layer-button[aria-disabled="true"],
    .history-button[aria-disabled="true"],
    .size-field input:disabled {
      color: GrayText;
      border-color: GrayText;
    }
  }

  canvas {
    top: 0;
    left: 0;
    position: absolute;
    right: 0;
    bottom: 0;
    width: 100%;
    height: 100%;
    touch-action: none;
  }
`;
