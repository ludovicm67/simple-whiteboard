import i18next, { i18n, TFunction } from "i18next";

// One file per distinct translation. Regional variants that read exactly like
// their base language (fr-FR, en-US, pt-BR, …) have no file of their own:
// i18next falls back from `fr-FR` to `fr` (then to `en`) by itself. A regional
// file (pt-PT, es-AR) only holds what reads differently from its language.
const locales = import.meta.glob<Record<string, unknown>>(
  "../../locales/*.json",
  { eager: true, import: "default" }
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
        // Everything is rendered as text by Lit, which escapes it already:
        // escaping here too would show "&amp;" for an "&" in an item's text.
        interpolation: { escapeValue: false },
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
      // Latin American Spanish (es-419) also goes to the regions the language
      // menu offers. A `fallbackLng` entry would not do: i18next tries `es`
      // before any fallback, so the Spain wording would win. Each gets its
      // own copy, as a host may add translations to one of them.
      for (const code of locale === "es-419"
        ? "es-419 es-CL es-CO es-MX es-PE".split(" ")
        : [locale]) {
        this.instance.addResourceBundle(code, "translation", { ...content });
      }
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
    if (!this) {
      console.error("Call t() on the I18nContext: board.getI18nContext().t(key)");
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

  /**
   * An item as announced: the name of its kind (see `itemLabel()`), with the
   * first words of what it says, if anything (a text's or a sticky note's
   * content, a picture's `alt`; at most 60 characters), e.g.
   * "Text: Shopping list".
   *
   * @param item The item.
   * @returns The text to announce.
   */
  public itemDescription(item: {
    getType(): string;
    export(): { data: unknown };
  }): string {
    const { content, alt } = item.export().data as Record<string, unknown>;
    const words = String(content || alt || "").replace(/\s+/g, " ").trim();
    const name = this.itemLabel(item.getType());
    return words ? `${name}: ${words.slice(0, 60)}` : name;
  }

  public async setLocale(lng: string): Promise<TFunction> {
    return this.instance.changeLanguage(lng);
  }

  /**
   * The languages the board has translations for (e.g. `fr`, `pt-PT`),
   * including any a host added to the i18next instance.
   */
  public getSupportedLocales(): readonly string[] {
    return Object.keys(this.instance.store.data);
  }

  /** The language asked for, e.g. `fr-FR` (see `getResolvedLocale()`). */
  public getLocale(): string {
    return this.instance.language;
  }

  /**
   * The language the board is shown in: the requested one's closest
   * translation (`fr` for `fr-FR`, `en` for an unknown language).
   */
  public getResolvedLocale(): string {
    return this.instance.resolvedLanguage ?? "en";
  }

  public getInstance(): i18n {
    return this.instance;
  }
}
