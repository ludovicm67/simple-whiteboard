import { html, TemplateResult } from "lit";
import { unsafeHTML } from "lit/directives/unsafe-html.js";
import { getIconSvg } from "../lib/icons";
import { WhiteboardItem, WhiteboardItemType } from "../lib/item";
import type { SimpleWhiteboard } from "../simple-whiteboard";
import { arrangeOrder, type Placement } from "../lib/arrange";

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
  return html`<div class="tools-options">${options}${layerControls}</div>`;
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
