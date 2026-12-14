---
"@ludovicm67/simple-whiteboard": minor
---

Languages and accessibility polish.

Languages:

- Portuguese from Portugal (`pt-PT`) and Latin American Spanish (`es-CL`,
  `es-CO`, `es-MX`, `es-PE`) get their own wording instead of Brazilian and
  Spain Spanish. Argentinian Spanish now keeps to vos throughout and says
  Enter, as Argentinian keyboards do.
- Translation fixes: Polish "Kolor", Czech "Šířka", the line options of
  shapes (no longer "border" in Spanish, Czech, Polish and Turkish), "Fill"
  as a noun, "selection cleared" no longer read as erased in French, Spanish,
  Portuguese and Polish, consistent German, Turkish and French wording.
- The zoom list follows a language change, and shows its levels in the
  board's language ("100 %" in French, "%100" in Turkish).
- Key names follow the language in the board's description and the context
  menu ("Strg+A" in German).
- The board's `lang` is the language it is shown in (`en` for an untranslated
  `ja`), removing the `locale` attribute goes back to English, and the
  language menu checks the closest entry for a language it does not list
  (English for `en-GB`).
- Exported files are named in the board's language, with the local time.
- `I18nContext` gains `getResolvedLocale()` and `itemDescription(item)`, and
  `getSupportedLocales()` lists the languages the board has translations for.

Accessibility:

- Texts and sticky notes are announced with their first words when they are
  selected or deleted from the keyboard, and pictures with a description: a
  selected picture's options panel has an Alt text field, kept in the
  picture's optional `alt`.
- The main menu's submenus stay open while the pointer crosses the gap to
  them, and Tab out of the menu or the zoom list no longer drops the focus to
  the page in Firefox.
- Undo, Redo, the layer buttons and the custom colour picker no longer read
  their name a second time as a description, the custom colour picker holds
  the colour in use, and hidden tooltips stay out of screen reader browsing.
- Reduced motion also stops the menu's and the zoom list's animations.
- Windows high-contrast mode: the focused colour swatch stands out from the
  chosen one, the size slider's track shows, and a disabled size field looks
  disabled (it does in every theme now).
- The options panel no longer runs under the footer, and the text and sticky
  note tools show the size and colour new items will get.
