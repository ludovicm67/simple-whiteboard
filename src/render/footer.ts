import { html, TemplateResult } from "lit";
import { unsafeHTML } from "lit/directives/unsafe-html.js";
import { getIconSvg } from "../lib/icons";
import type { SimpleWhiteboard } from "../simple-whiteboard";
import "../components/zoomSelect";

/**
 * The bottom-left footer: undo/redo buttons, the zoom selector, and (in debug
 * mode) the live pointer coordinates.
 *
 * These are plain template helpers rather than methods, but they still render
 * inside the whiteboard's shadow root, so the component's styles apply and the
 * event handlers can call back into the passed `board` instance.
 */
export function renderFooterTools(board: SimpleWhiteboard): TemplateResult {
  return html`<div class="footer-tools">
    ${renderHistoryControls(board)} ${renderZoomSelect(board)}
    ${renderDebug(board)}
  </div>`;
}

function renderHistoryControls(board: SimpleWhiteboard): TemplateResult {
  const i18n = board.getI18nContext();
  // Disabled with `aria-disabled` rather than `disabled`, so the button keeps
  // the focus when it runs out of steps. Named by its title alone: the same
  // text as an `aria-label` too would be read again, as its description.
  return html`<div class="history-tools">
    <button
      class="history-button"
      aria-disabled=${board.canUndo() ? "false" : "true"}
      title=${i18n.t("history-undo")}
      @click=${() => {
        if (board.canUndo()) {
          board.undo();
          board.announce(i18n.t("whiteboard-undone"));
        }
      }}
    >
      ${unsafeHTML(getIconSvg("Undo2"))}
    </button>
    <button
      class="history-button"
      aria-disabled=${board.canRedo() ? "false" : "true"}
      title=${i18n.t("history-redo")}
      @click=${() => {
        if (board.canRedo()) {
          board.redo();
          board.announce(i18n.t("whiteboard-redone"));
        }
      }}
    >
      ${unsafeHTML(getIconSvg("Redo2"))}
    </button>
  </div>`;
}

function renderZoomSelect(board: SimpleWhiteboard): TemplateResult {
  return html`<simple-whiteboard-zoom-select
    .instance=${board}
    .zoom=${board.getCoordsContext().getZoom()}
    .locale=${board.getI18nContext().getResolvedLocale()}
  ></simple-whiteboard-zoom-select>`;
}

function renderDebug(board: SimpleWhiteboard): TemplateResult | null {
  if (!board.debug) {
    return null;
  }

  const { x, y } = board.getMouseCoords();
  return html`<pre>
${Math.round(x * 100) / 100}x${Math.round(y * 100) / 100}</pre
  >`;
}
