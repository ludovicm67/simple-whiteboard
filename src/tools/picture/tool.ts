import { html, TemplateResult } from "lit";
import { unsafeHTML } from "lit/directives/unsafe-html.js";
import { WhiteboardTool } from "../../lib/tool";
import { getIconSvg } from "../../lib/icons";
import {
  MAX_PICTURE_SRC_LENGTH,
  MAX_PICTURE_ALT_LENGTH,
  PictureItem,
  PICTURE_DATA,
} from "./item";
import { validate } from "../../lib/validate";
import type { Point } from "../../lib/types";
import { whenIdle } from "../../lib/dom";
import { pictureSizeProblem } from "../../lib/pictureSrc";

export const PICTURE_TOOL_NAME = "picture";

/**
 * The longest side, in world units, a tiny picture is shown at least with
 * (when the view leaves room for it), so it can be seen and picked.
 */
const MIN_PICTURE_SIZE = 64;

/**
 * Scale an image down to fit within a maximum width and height (both of them),
 * keeping its aspect ratio, and encode it as a data URL. JPEG photos stay JPEG,
 * which is several times smaller than PNG for them; everything else becomes PNG
 * so transparency is kept. A data URL longer than peers and saved boards take
 * (`MAX_PICTURE_SRC_LENGTH`) is made lossy (WebP, which keeps transparency;
 * PNG where the browser cannot write it), then smaller, until it fits.
 *
 * @param image The decoded image.
 * @param maxWidth The maximum width of the result.
 * @param maxHeight The maximum height of the result.
 * @param type The MIME type of the original file.
 * @returns The resized image, with its size.
 */
const resizeImage = (
  image: HTMLImageElement,
  maxWidth: number,
  maxHeight: number,
  type: string
): { src: string; width: number; height: number } => {
  const scale = Math.min(
    1,
    maxWidth / image.naturalWidth,
    maxHeight / image.naturalHeight
  );
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));

  const canvas = document.createElement("canvas");
  let src = "";
  // The first time as it is, then lossy, then smaller each time.
  for (let i = 0; !src || src.length > MAX_PICTURE_SRC_LENGTH; i++) {
    const factor = 0.7 ** Math.max(0, i - 1);
    canvas.width = Math.max(1, Math.round(width * factor));
    canvas.height = Math.max(1, Math.round(height * factor));
    // Without a context, this throws: the picture is not added.
    canvas
      .getContext("2d")!
      .drawImage(image, 0, 0, canvas.width, canvas.height);
    src = i
      ? canvas.toDataURL("image/webp", 0.8)
      : /^image\/jpe?g$/.test(type)
      ? canvas.toDataURL("image/jpeg", 0.9)
      : canvas.toDataURL("image/png");
  }
  return { src, width, height };
};

/**
 * Read a file as a decoded image.
 *
 * @param file The image file.
 * @returns The decoded image; rejects when the file cannot be read or decoded.
 */
const decodeImageFile = (file: File): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      // Drawing it, even scaled down, decodes all of it: a file small on
      // disk can hold far more pixels than the tab can take.
      const problem = pictureSizeProblem(
        image.naturalWidth,
        image.naturalHeight
      );
      if (problem) {
        reject(
          new Error(
            `The picture "${file.name}" is not inserted, as ${problem}.`
          )
        );
        return;
      }
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Could not decode the picture "${file.name}".`));
    };
    image.src = url;
  });

export class PictureTool extends WhiteboardTool<PictureItem> {
  public override validateData(data: unknown): string | null {
    return validate(data, PICTURE_DATA);
  }

  private maxWidth: number = 1200;
  private maxHeight: number = 1200;

  /**
   * Insert a picture from a file, centred in the part of the view the panels
   * leave clear and at most 80% of it. The item is only added once the image has decoded, so a
   * file that cannot be read leaves nothing behind, and the insertion is a
   * single undo step.
   *
   * @param file The image file.
   * @param at Where to centre the picture, in world coordinates; the middle
   * of the clear part of the view when not given.
   */
  public async insertPicture(file: File, at?: Point): Promise<void> {
    const whiteboard = this.getSimpleWhiteboardInstance();
    const canvas = whiteboard.getCanvasElement();
    if (!canvas) {
      return;
    }

    let resized: { src: string; width: number; height: number };
    try {
      const image = await decodeImageFile(file);
      // Scaled down first, so the board never holds a huge picture in memory.
      resized = resizeImage(image, this.maxWidth, this.maxHeight, file.type);
    } catch (error) {
      console.error(error);
      whiteboard.announce(
        whiteboard.getI18nContext().t("whiteboard-picture-failed")
      );
      return;
    }
    // Decoding takes a while: not in the middle of a gesture, and not on a
    // board that is gone.
    if (!(await whenIdle(whiteboard))) {
      return;
    }

    // Fit within 80% of the part of the view the panels leave clear, in
    // world units, so the result does not depend on the current zoom. A tiny
    // picture is shown larger, to be seen at all.
    const coords = whiteboard.getCoordsContext();
    const area = whiteboard.getClearViewRect();
    const from = coords.convertFromCanvas(area.left, area.top);
    const to = coords.convertFromCanvas(area.right, area.bottom);
    const view = {
      x: from.x,
      y: from.y,
      width: to.x - from.x,
      height: to.y - from.y,
    };
    const scale = Math.min(
      Math.max(1, MIN_PICTURE_SIZE / Math.max(resized.width, resized.height)),
      (view.width * 0.8) / resized.width,
      (view.height * 0.8) / resized.height
    );
    const width = resized.width * scale;
    const height = resized.height * scale;
    const center = at ?? {
      x: view.x + view.width / 2,
      y: view.y + view.height / 2,
    };
    const x1 = center.x - width / 2;
    const y1 = center.y - height / 2;

    const newItem = this.newItem({
      x1,
      y1,
      x2: x1 + width,
      y2: y1 + height,
      src: resized.src,
    });
    whiteboard.addItem(newItem);
    whiteboard.setCurrentTool(whiteboard.getDefaultToolName() ?? "");
    whiteboard.setSelectedItemId(newItem.getId());
    if (!at) {
      // Clear of the options panel that the selection opens, too.
      void whiteboard.scrollItemsIntoView([newItem.getId()]);
    }
    const i18n = whiteboard.getI18nContext();
    whiteboard.announce(
      i18n.t("whiteboard-added", { name: i18n.itemLabel(PICTURE_TOOL_NAME) })
    );
  }

  /** A pasted picture (the first one, if there are several) is inserted. */
  public override pasteFiles(files: File[], at?: Point): boolean {
    const picture = files.find((file) => file.type.startsWith("image/"));
    if (!picture) {
      return false;
    }
    void this.insertPicture(picture, at);
    return true;
  }

  /**
   * Set the maximum width of the image to be uploaded.
   *
   * @param maxWidth Maximum width of the image to be uploaded.
   */
  public setMaxWidth(maxWidth: number) {
    this.maxWidth = maxWidth;
  }

  /**
   * Set the maximum height of the image to be uploaded.
   *
   * @param maxHeight Maximum height of the image to be uploaded.
   */
  public setMaxHeight(maxHeight: number) {
    this.maxHeight = maxHeight;
  }

  /**
   * Get the icon of the tool.
   * Return `null` if the tool does not have an icon.
   *
   * @returns The icon of the tool.
   */
  public override getIcon(): TemplateResult | null {
    return html`<label
        for="picture-src"
        style="position: absolute; top: 0; left: 0; right: 0; bottom: 0; padding-top: 8px; cursor: pointer;"
        >${unsafeHTML(getIconSvg("Image"))}</label
      ><span style="display: block; height: 19px; width: 16.5px;"></span>`;
  }

  /**
   * Get the name of the tool.
   * It's the name that will be used to identify the tool internally.
   * It should be unique.
   * It is also the type of the items the tool draws.
   *
   * @returns The name of the tool.
   */
  public override getName(): string {
    return PICTURE_TOOL_NAME;
  }

  public override renderToolOptions(item: PictureItem | null) {
    const whiteboard = this.getSimpleWhiteboardInstance();
    const i18n = whiteboard.getI18nContext();

    // Case: no item selected = new item
    if (!item) {
      return html`
        <label
          for="picture-src"
          class="button"
          style="display: block; text-align: center;"
        >
          ${i18n.t("tool-options-select-picture")}
        </label>
        <input
          id="picture-src"
          class="visually-hidden"
          type="file"
          accept="image/*"
          @change=${(e: Event) => {
            const input = e.target as HTMLInputElement;
            const file = input.files?.[0];
            // Reset the input so picking the same file again still fires.
            input.value = "";
            if (file) {
              void this.insertPicture(file);
            }
          }}
        />
      `;
    }

    // Case: item selected
    return html`<p>
        <label for="picture-alt">${i18n.t("tool-options-alt")}</label>
      </p>
      <input
        id="picture-alt"
        class="text-field width-100-percent"
        maxlength=${MAX_PICTURE_ALT_LENGTH}
        .value=${item.export().data.alt ?? ""}
        @change=${(e: Event) =>
          whiteboard.partialItemUpdateById(item.getId(), {
            alt: (e.target as HTMLInputElement).value.trim(),
          })}
      />
      ${this.renderDeleteButton(item)}`;
  }
}
