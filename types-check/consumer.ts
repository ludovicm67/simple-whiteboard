// Type-checks the built package the way an app does: through its name and
// `exports` map, with `skipLibCheck` off. `npm run check:types` runs it under
// `moduleResolution: node16` and `bundler` after `npm run build`.
import SimpleWhiteboard, {
  type CanvasPngExportOptions,
  type ConfirmOptions,
  type DrawingContext,
  type I18nContext,
  type ItemInput,
  type ItemsUpdatedDetail,
  type PictureTool,
  type Theme,
  type ViewRect,
  ItemLib,
} from "@ludovicm67/simple-whiteboard";
import Standalone from "@ludovicm67/simple-whiteboard/standalone";

const board = document.createElement("simple-whiteboard");
const same: SimpleWhiteboard = board;
const standalone: typeof Standalone = SimpleWhiteboard;

// The declarations resolve to real types, not `any`.
// @ts-expect-error not a method of the board
board.notAMethod();

const theme: Theme = board.theme;
const options: CanvasPngExportOptions = { fileName: "board.png" };
const confirmOptions: ConfirmOptions = {
  title: "Delete?",
  message: "This cannot be undone.",
  confirmLabel: "Delete",
  cancelLabel: "Cancel",
};
const i18n: I18nContext = board.getI18nContext();
const view: ViewRect = board.getClearViewRect();
const inputs: ItemInput[] = board.exportItems();
const context: DrawingContext | null = null;

// The documented way to add a picture from the app's own UI.
const pictures: PictureTool | undefined = board.getToolInstance("picture");
declare const file: File;
void pictures?.insertPicture(file);

// The board's events are typed.
board.addEventListener("items-updated", (event) => {
  const detail: ItemsUpdatedDetail = event.detail;
  if (detail.type === "remove") {
    const id: string = detail.itemId;
    void id;
  }
});
board.addEventListener("history-changed", (event) => {
  const canUndo: boolean = event.detail.canUndo;
  void canUndo;
});

// Members the board only uses internally are not part of its declarations.
// @ts-expect-error internal member
board.handleKeyDown(new KeyboardEvent("keydown"));

void [same, standalone, theme, options, confirmOptions, i18n, view, inputs];
void [context, ItemLib];
