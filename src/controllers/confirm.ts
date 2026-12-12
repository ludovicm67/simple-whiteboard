import { html, type ReactiveControllerHost } from "lit";

/**
 * The wording of a confirmation dialog.
 */
export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
}

/**
 * The slice of the whiteboard that the confirmation dialog needs.
 */
export type ConfirmHost = ReactiveControllerHost & {
  readonly shadowRoot: ShadowRoot | null;
};

/**
 * The modal confirmation dialog rendered inside the whiteboard, which tools use
 * before doing something destructive. See `SimpleWhiteboard.confirm()`.
 */
export class ConfirmController {
  // The confirmation currently being asked, if any.
  private pending: (ConfirmOptions & {
    resolve: (confirmed: boolean) => void;
  }) | null = null;

  // Whether the press that may become a click started on the dialog backdrop.
  // Releasing outside only dismisses when the press started outside too, so
  // dragging a text selection out of the dialog does not cancel it.
  private pressedBackdrop = false;

  constructor(private readonly host: ConfirmHost) {}

  /** Whether a confirmation is currently being asked. */
  get isOpen(): boolean {
    return this.pending !== null;
  }

  /**
   * Ask the user to confirm an action.
   *
   * @returns A promise resolving to `true` when confirmed, `false` when the
   * user cancelled (including with Escape or by dismissing the dialog).
   */
  ask(options: ConfirmOptions): Promise<boolean> {
    // A second request would strand the first promise: settle it as cancelled.
    this.pending?.resolve(false);

    return new Promise<boolean>((resolve) => {
      this.pending = { ...options, resolve };
      this.host.requestUpdate();
      // The dialog only exists once Lit has rendered it.
      this.host.updateComplete.then(() => {
        this.host.shadowRoot?.querySelector("dialog")?.showModal();
      });
    });
  }

  /**
   * Dismiss the confirmation when the click landed on the backdrop rather than
   * on the dialog itself.
   *
   * A modal dialog's backdrop is part of the dialog element, so a click on it
   * arrives here with the dialog as its target; the dialog's own box (padding
   * included) is what counts as inside.
   */
  private handleClick(e: MouseEvent): void {
    const dialog = e.currentTarget as HTMLDialogElement;
    const startedOutside = this.pressedBackdrop;
    this.pressedBackdrop = false;

    if (!startedOutside || e.target !== dialog) {
      return;
    }

    const { left, right, top, bottom } = dialog.getBoundingClientRect();
    const inside =
      e.clientX >= left &&
      e.clientX <= right &&
      e.clientY >= top &&
      e.clientY <= bottom;
    if (!inside) {
      this.settle(false);
    }
  }

  /**
   * Settle the pending confirmation and close its dialog. Called by the
   * dialog's buttons and by its native `close` event, so dismissing it with
   * Escape resolves too.
   */
  private settle(confirmed: boolean): void {
    const pending = this.pending;
    if (!pending) {
      return;
    }
    this.pending = null;
    this.host.requestUpdate();
    const dialog = this.host.shadowRoot?.querySelector("dialog");
    if (dialog?.open) {
      dialog.close();
    }
    pending.resolve(confirmed);
  }

  /**
   * The dialog. A native `<dialog>` opened with `showModal()`, so the focus
   * trap, the Escape key, the backdrop and the dialog semantics come from the
   * platform rather than being re-implemented here.
   */
  render() {
    const pending = this.pending;
    if (!pending) {
      return null;
    }

    return html`<dialog
      class="confirm"
      aria-labelledby="confirm-title"
      aria-describedby="confirm-message"
      @mousedown=${(e: MouseEvent) => {
        this.pressedBackdrop = e.target === e.currentTarget;
      }}
      @click=${(e: MouseEvent) => this.handleClick(e)}
      @close=${() => this.settle(false)}
    >
      <h2 id="confirm-title" class="confirm-title">${pending.title}</h2>
      <p id="confirm-message" class="confirm-message">${pending.message}</p>
      <div class="confirm-actions">
        <button
          class="button"
          type="button"
          autofocus
          @click=${() => this.settle(false)}
        >
          ${pending.cancelLabel}
        </button>
        <button
          class="button button-danger"
          type="button"
          @click=${() => this.settle(true)}
        >
          ${pending.confirmLabel}
        </button>
      </div>
    </dialog>`;
  }
}
