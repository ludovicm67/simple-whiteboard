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
 *
 * In forced colours (Windows high contrast), the board's background is the
 * system's, whatever the theme: the drawings then follow the system's
 * light or dark preference, so they keep contrasting with it.
 */
export class ThemeController implements ReactiveController {
  private query?: MediaQueryList;
  private forced?: MediaQueryList;

  private readonly onChange = () => {
    this.host.draw();
    this.host.requestUpdate();
  };

  constructor(private readonly host: ThemeHost) {
    host.addController(this);
  }

  hostConnected(): void {
    this.query ??= window.matchMedia?.("(prefers-color-scheme: dark)");
    this.forced ??= window.matchMedia?.("(forced-colors: active)");
    this.query?.addEventListener("change", this.onChange);
    this.forced?.addEventListener("change", this.onChange);
  }

  hostDisconnected(): void {
    this.query?.removeEventListener("change", this.onChange);
    this.forced?.removeEventListener("change", this.onChange);
  }

  /** Whether the board is currently dark. */
  get isDark(): boolean {
    const theme = this.host.theme;
    if (theme === "auto" || this.forced?.matches) {
      return this.query?.matches ?? false;
    }
    return theme === "dark";
  }
}
