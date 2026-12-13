import i18next, { i18n, TFunction } from "i18next";

// One file per distinct translation. Regional variants that read exactly like
// their base language (fr-FR, en-US, pt-BR, …) have no file of their own:
// i18next falls back from `fr-FR` to `fr` (then to `en`) by itself.
const locales = import.meta.glob<{ default: Record<string, unknown> }>(
  "../../locales/*.json",
  { eager: true }
);

export class I18nContext {
  private instance: i18n;
  private _t: TFunction | ((key: string) => string) = (key: string) => key;

  constructor() {
    this.instance = i18next.createInstance(
      {
        lng: "en",
        fallbackLng: "en",
        debug: false,
        resources: {},
      },
      (err, _t) => {
        if (err) {
          console.error(err);
        } else {
          this._t = _t;
        }
      }
    );
    this.init();
  }

  public async init(): Promise<void> {
    for (const [path, content] of Object.entries(locales)) {
      const locale = path.slice(path.lastIndexOf("/") + 1, -".json".length);
      this.instance.addResourceBundle(locale, "translation", content.default);
    }
  }

  /**
   * Translate a key, optionally interpolating values into it (`{{name}}`).
   *
   * @param key The translation key.
   * @param params Values for the placeholders the translation contains.
   * @returns The translated string, or the key itself when unavailable.
   */
  public t(
    key: string,
    params?: Record<string, string | number>
  ): string {
    if (!this || !this._t) {
      console.error(
        "I18nContext is not initialized, please call it the following way: const i18n = whiteboard.getI18nContext(); i18n.t('your_key')"
      );
      return key;
    }
    // The i18next overloads do not describe "key plus interpolation values",
    // which is exactly what this thin wrapper exists to offer.
    const translate = this._t as (
      key: string,
      params?: Record<string, string | number>
    ) => string;
    return translate(key, params);
  }

  /**
   * The name of a tool, which is also the name of its items: its
   * `tool-tooltip-<name>` translation, or the name itself, capitalized, for a
   * custom tool without one.
   *
   * @param name The tool's name (an item's type).
   * @returns The name to show and announce.
   */
  public toolLabel(name: string): string {
    const key = `tool-tooltip-${name}`;
    const label = this.t(key);
    if (!label || label === key) {
      return name.charAt(0).toLocaleUpperCase() + name.slice(1);
    }
    return label;
  }

  /**
   * The name of an item's kind, as announced: its `item-<type>` translation
   * ("Drawing" for a pen stroke, where the tool is "Draw"), or the name of
   * its tool (see `toolLabel()`) for a custom tool without one.
   *
   * @param type The item's type.
   * @returns The name to announce.
   */
  public itemLabel(type: string): string {
    const key = `item-${type}`;
    const label = this.t(key);
    return label && label !== key ? label : this.toolLabel(type);
  }

  public async setLocale(lng: string): Promise<TFunction> {
    return this.instance.changeLanguage(lng);
  }

  /**
   * The languages translations are looked up in for the current locale, most
   * specific first, ending with the fallback (e.g. `["fr", "en"]`): i18next's
   * `languages`. Despite the name, not every locale the board can show.
   */
  public getSupportedLocales(): readonly string[] {
    return [...this.instance.languages];
  }

  public getLocale(): string {
    return this.instance.language;
  }

  public getInstance(): i18n {
    return this.instance;
  }
}
