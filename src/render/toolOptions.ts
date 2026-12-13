import { html, noChange, nothing, TemplateResult } from "lit";
import { unsafeHTML } from "lit/directives/unsafe-html.js";
import { live } from "lit/directives/live.js";
import { getIconSvg } from "../lib/icons";
import { WhiteboardItem, WhiteboardItemType } from "../lib/item";
import type { SimpleWhiteboard } from "../simple-whiteboard";
import { arrangeOrder, type Placement } from "../lib/arrange";
import { selectionStretchesAlong } from "../lib/group";
import { MAX_COORDINATE } from "../lib/validate";

/**
 * The floating tool-options panel (top-left): the selected tool's own options
 * plus the shared stacking-order ("Arrange") controls.
 *
 * Rendered inside the whiteboard's shadow root, so the component styles apply
 * and the handlers call back into the passed `board` instance.
 */
export function renderToolsOptions(
  board: SimpleWhiteboard
): TemplateResult | null {
  // The whole panel can be hidden (e.g. for a compact embedded board where it
  // would otherwise cover the canvas).
  if (board.hideToolOptions) {
    return null;
  }

  // Several selected items share the panel: how many there are, and the
  // controls that apply to them all.
  const selectedItems = board.getSelectedItems();
  if (selectedItems.length > 1) {
    const i18n = board.getI18nContext();
    const ids = selectedItems.map((item) => item.getId());
    return html`<div class="tools-options">
      <p>${i18n.t("tool-options-selected-count", { count: ids.length })}</p>
      <button
        class="button button-delete width-100-percent"
        @click=${() => {
          board.removeItemsByIds(ids, true);
          board.announce(
            i18n.t("whiteboard-removed-many", { count: ids.length })
          );
          // The button goes with the selection: the focus stays on the board.
          board.getCanvasElement()?.focus({ preventScroll: true });
        }}
      >
        ${unsafeHTML(getIconSvg("Trash2"))}
        <span>${i18n.t("tool-options-delete")}</span>
      </button>
      ${renderSizeControls(board)}
      ${renderGroupLayerControls(board, selectedItems)}
    </div>`;
  }

  const selectedItem = board.getSelectedItem();
  const currentTool = board.getToolInstance(board.getCurrentTool());
  const selectedItemTool = selectedItem
    ? board.getToolInstance(selectedItem.getType())
    : null;
  const tool = selectedItemTool || currentTool;

  const options = tool ? tool.renderToolOptions(selectedItem) : null;
  // Stacking-order controls are shared by every item type, so they are rendered
  // here rather than in each tool.
  const layerControls = selectedItem
    ? renderLayerControls(board, selectedItem)
    : null;

  if (!options && !layerControls) {
    return null;
  }
  const sizeControls = selectedItem ? renderSizeControls(board) : null;
  const angleControl = selectedItem ? renderAngleControl(board) : null;
  return html`<div class="tools-options">
    ${options}${sizeControls}${angleControl}${layerControls}
  </div>`;
}

/**
 * A size being typed, per board: which field, and the selection it is for.
 * While it is pending, the field keeps what was typed through re-renders (a
 * hover, a remote change), and it only applies to that same selection.
 */
const typing = new WeakMap<
  SimpleWhiteboard,
  { side: "width" | "height" | "angle"; selection: string }
>();

/**
 * A value a field refused, per board: the field says why, under it, until
 * something else is typed in it or the selection changes.
 */
const refused = new WeakMap<
  SimpleWhiteboard,
  { field: "width" | "height" | "angle"; selection: string }
>();

/**
 * Boards where an arrow or page key is stepping a field: what each step
 * changes is announced once the key stops, not at every repeat.
 */
const stepping = new WeakSet<SimpleWhiteboard>();
const STEP_KEYS = new Set(["ArrowUp", "ArrowDown", "PageUp", "PageDown"]);

/** Whether a field refused the last value typed in it, for this selection. */
const isRefused = (
  board: SimpleWhiteboard,
  field: "width" | "height" | "angle",
  selection: string
): boolean => {
  const last = refused.get(board);
  return last?.field === field && last.selection === selection;
};

/** Typing again in a field takes back what it said about the last value. */
const typedIn = (
  board: SimpleWhiteboard,
  field: "width" | "height" | "angle",
  selection: string
): void => {
  typing.set(board, { side: field, selection });
  if (refused.get(board)?.field === field) {
    refused.delete(board);
    board.requestUpdate();
  }
};

/** The selected items' ids, to tell a selection from another. */
const selectionKey = (board: SimpleWhiteboard): string =>
  board
    .getSelectedItems()
    .map((item) => item.getId())
    .join(" ");

/**
 * The width and height of the selection, to type or step through: resizing
 * without dragging a handle.
 */
function renderSizeControls(board: SimpleWhiteboard): TemplateResult | null {
  const size = board.getSelectionSize();
  if (!size) {
    return null;
  }
  const i18n = board.getI18nContext();
  const selectedItems = board.getSelectedItems();
  const selection = selectionKey(board);
  const field = (side: "width" | "height") => {
    const value = Math.round(size[side]);
    const axis = side === "width" ? "x" : "y";
    // A horizontal line has no height to set (and a vertical one no width).
    const fixed = !selectionStretchesAlong(selectedItems, axis);
    const pending = typing.get(board);
    const isTyping = pending?.side === side && pending.selection === selection;
    const invalid = isRefused(board, side, selection);
    return html`<label class="size-field">
      <span>${i18n.t(`tool-options-${side}`)}</span>
      <input
        type="number"
        inputmode="numeric"
        min="1"
        max=${MAX_COORDINATE}
        step="1"
        ?disabled=${fixed}
        aria-invalid=${invalid ? "true" : nothing}
        aria-describedby=${invalid ? "tool-options-size-error" : nothing}
        .value=${isTyping ? noChange : live(String(value))}
        @keydown=${(e: KeyboardEvent) => {
          if (STEP_KEYS.has(e.key)) {
            stepping.add(board);
          }
        }}
        @input=${() => typedIn(board, side, selection)}
        @blur=${() => {
          // Left without a change (typed back to the same number).
          if (typing.delete(board)) {
            board.requestUpdate();
          }
        }}
        @change=${(e: Event) => {
          const input = e.currentTarget as HTMLInputElement;
          const typedFor = typing.get(board);
          typing.delete(board);
          const stepped = stepping.delete(board);
          const current = selectionKey(board);
          const now = board.getSelectionSize();
          const actual = now ? Math.round(now[side]) : value;
          const typed = input.valueAsNumber;
          // Typed for a selection that has changed since: dropped.
          if (typedFor && typedFor.selection !== current) {
            input.value = String(actual);
            board.requestUpdate();
            return;
          }
          if (!Number.isFinite(typed) || typed < 1) {
            input.value = String(actual);
            refused.set(board, { field: side, selection: current });
            board.announce(i18n.t("tool-options-size-invalid"));
            board.requestUpdate();
            return;
          }
          refused.delete(board);
          if (
            typed !== actual &&
            board.resizeSelectionTo(
              side === "width" ? typed : null,
              side === "height" ? typed : null
            )
          ) {
            const resized = board.getSelectionSize();
            if (resized) {
              board.announce(
                i18n.t("whiteboard-resized", {
                  width: Math.round(resized.width),
                  height: Math.round(resized.height),
                }),
                stepped
              );
            }
          }
          // Back to the actual size, if it did not change (or was rounded).
          const after = board.getSelectionSize();
          input.value = String(after ? Math.round(after[side]) : actual);
          board.requestUpdate();
        }}
      />
    </label>`;
  };
  const error =
    isRefused(board, "width", selection) ||
    isRefused(board, "height", selection)
      ? html`<p class="field-error" id="tool-options-size-error">
          ${i18n.t("tool-options-size-invalid")}
        </p>`
      : nothing;
  return html`<p>${i18n.t("tool-options-dimensions")}</p>
    <div class="size-fields">${field("width")} ${field("height")}</div>
    ${error}`;
}

/**
 * The angle the selected item is turned by, to type or step through:
 * turning it without dragging its handle (and drawing a line at any angle).
 */
function renderAngleControl(board: SimpleWhiteboard): TemplateResult | null {
  const angle = board.getSelectionAngle();
  if (angle === null) {
    return null;
  }
  const i18n = board.getI18nContext();
  const selection = selectionKey(board);
  // 360 is the same as 0.
  const value = Math.round(angle) % 360;
  const pending = typing.get(board);
  const isTyping = pending?.side === "angle" && pending.selection === selection;
  const invalid = isRefused(board, "angle", selection);
  return html`<label class="size-field angle-field">
      <span>${i18n.t("tool-options-angle")}</span>
      <input
        type="number"
        inputmode="numeric"
        min="-360"
        max="720"
        step="1"
        aria-invalid=${invalid ? "true" : nothing}
        aria-describedby=${invalid ? "tool-options-angle-error" : nothing}
        .value=${isTyping ? noChange : live(String(value))}
        @keydown=${(e: KeyboardEvent) => {
          if (STEP_KEYS.has(e.key)) {
            stepping.add(board);
          }
        }}
        @input=${() => typedIn(board, "angle", selection)}
        @blur=${() => {
          if (typing.delete(board)) {
            board.requestUpdate();
          }
        }}
        @change=${(e: Event) => {
          const input = e.currentTarget as HTMLInputElement;
          const typedFor = typing.get(board);
          typing.delete(board);
          const stepped = stepping.delete(board);
          const typed = input.valueAsNumber;
          const now = board.getSelectionAngle();
          const actual = now === null ? value : Math.round(now) % 360;
          if (typedFor && typedFor.selection !== selectionKey(board)) {
            input.value = String(actual);
            board.requestUpdate();
            return;
          }
          if (!Number.isFinite(typed)) {
            input.value = String(actual);
            refused.set(board, {
              field: "angle",
              selection: selectionKey(board),
            });
            board.announce(i18n.t("tool-options-angle-invalid"));
            board.requestUpdate();
            return;
          }
          refused.delete(board);
          if (board.rotateSelectionTo(typed)) {
            const turned = board.getSelectionAngle();
            board.announce(
              i18n.t("whiteboard-turned-to", {
                angle: Math.round(turned ?? typed) % 360,
              }),
              stepped
            );
          }
          const after = board.getSelectionAngle();
          input.value = String(
            after === null ? actual : Math.round(after) % 360
          );
          board.requestUpdate();
        }}
      /> </label
    >${invalid
      ? html`<p class="field-error" id="tool-options-angle-error">
          ${i18n.t("tool-options-angle-invalid")}
        </p>`
      : nothing}`;
}

/**
 * Render the stacking-order ("Arrange") controls for the selected item.
 */
function renderLayerControls(
  board: SimpleWhiteboard,
  item: WhiteboardItem<WhiteboardItemType>
): TemplateResult {
  const id = item.getId();
  const index = board.getItemIndexById(id) ?? 0;
  const isAtBack = index <= 0;
  const isAtFront = index >= board.getItems().length - 1;

  return layerButtons(board, {
    back: [() => board.sendItemToBack(id, true), isAtBack],
    backward: [() => board.moveItemBackward(id, true), isAtBack],
    forward: [() => board.moveItemForward(id, true), isAtFront],
    front: [() => board.bringItemToFront(id, true), isAtFront],
  });
}

/**
 * Render the stacking-order ("Arrange") controls for several selected items,
 * which move together and keep their order among themselves.
 */
function renderGroupLayerControls(
  board: SimpleWhiteboard,
  items: WhiteboardItem<WhiteboardItemType>[]
): TemplateResult {
  const ids = items.map((item) => item.getId());
  const order = board.getItems().map((item) => item.getId());
  // A move that changes nothing (already at the front, …) is disabled.
  const control = (placement: Placement): [() => void, boolean] => {
    const arranged = arrangeOrder(order, ids, placement);
    return [
      () => board.arrangeItems(ids, placement, true),
      arranged.every((id, index) => id === order[index]),
    ];
  };

  return layerButtons(board, {
    back: control("back"),
    backward: control("backward"),
    forward: control("forward"),
    front: control("front"),
  });
}

/**
 * The four "Arrange" buttons, each with its action and whether it is
 * disabled. Disabled with `aria-disabled` rather than `disabled`: a button
 * that disables itself once used (at the front, …) keeps the focus.
 */
function layerButtons(
  board: SimpleWhiteboard,
  controls: Record<Placement, [() => void, boolean]>
): TemplateResult {
  const i18n = board.getI18nContext();
  const button = (
    icon: string,
    labelKey: string,
    [action, disabled]: [() => void, boolean]
  ) => html`<button
    class="layer-button"
    title=${i18n.t(labelKey)}
    aria-label=${i18n.t(labelKey)}
    aria-disabled=${disabled ? "true" : "false"}
    @click=${() => {
      if (!disabled) {
        action();
        board.announce(i18n.t("whiteboard-arranged"));
      }
    }}
  >
    ${unsafeHTML(getIconSvg(icon))}
  </button>`;

  return html`
    <p>${i18n.t("tool-options-arrange")}</p>
    <div class="layer-tools">
      ${button("ArrowDownToLine", "tool-options-send-to-back", controls.back)}
      ${button("ArrowDown", "tool-options-send-backward", controls.backward)}
      ${button("ArrowUp", "tool-options-bring-forward", controls.forward)}
      ${button("ArrowUpToLine", "tool-options-bring-to-front", controls.front)}
    </div>
  `;
}
