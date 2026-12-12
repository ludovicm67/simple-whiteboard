import type { ReactiveController, ReactiveControllerHost } from "lit";
import type { Theme } from "../lib/theme";

/**
 * The slice of the whiteboard that the theme controller needs.
 */
export interface ThemeHost extends ReactiveControllerHost {
  readonly theme: Theme;
  draw(): void;
}

/**
 * Resolves the board's `theme` (light, dark, or following the system) and
 * redraws the canvas when the system preference changes while it is followed.
 *
 * The panels follow the theme through CSS alone; the canvas is drawn by script,
 * so it needs to know which theme is in use.
 */
export class ThemeController implements ReactiveController {
  private query?: MediaQueryList;

  private readonly onChange = () => {
    if (this.host.theme === "auto") {
      this.host.draw();
      this.host.requestUpdate();
    }
  };

  constructor(private readonly host: ThemeHost) {
    host.addController(this);
  }

  hostConnected(): void {
    this.query ??= window.matchMedia?.("(prefers-color-scheme: dark)");
    this.query?.addEventListener("change", this.onChange);
  }

  hostDisconnected(): void {
    this.query?.removeEventListener("change", this.onChange);
  }

  /** Whether the board is currently dark. */
  get isDark(): boolean {
    const theme = this.host.theme;
    if (theme === "dark") {
      return true;
    }
    if (theme === "auto") {
      return this.query?.matches ?? false;
    }
    return false;
  }
}
