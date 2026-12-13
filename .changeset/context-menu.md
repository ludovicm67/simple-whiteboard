---
"@ludovicm67/simple-whiteboard": minor
---

A right-click menu, clipboard and stacking-order shortcuts.

- Right-clicking an item selects it and opens a menu to edit its text, cut,
  copy, paste, duplicate, arrange or delete it. Inside a multiple selection,
  the menu acts on all the selected items. On the empty board, it offers
  Paste (where it was opened) and Select all. The context menu key and
  `Shift`+`F10` open it from the keyboard, and it is navigated with the arrow
  keys. Its actions are announced to screen readers like their shortcuts,
  and keys pressed in it stay in it. It stays inside a short board and
  scrolls, as the zoom list and the language list do, and opened from the
  keyboard with every entry disabled, it still takes the focus, so Escape
  closes it.
- New shortcuts: `Ctrl`/`Cmd`+`C`, `X`, `V` and `D` copy, cut, paste and
  duplicate the selection; `Ctrl`/`Cmd`+`]` and `[` bring it forward or send
  it backward, all the way with `Shift`. Copied items can be pasted into
  another board (see the system clipboard entry for other tabs). They do
  nothing while the context menu or the confirmation dialog is open.
- Double-clicking a text or a sticky note edits it.
- The right mouse button no longer draws with the drawing tools, and the
  browser's own context menu no longer opens over the board (its
  `contextmenu` event is cancelled).

New methods: `copySelection()`, `cutSelection()`, `canPaste()`, `paste(at?)`,
`duplicateSelection()`, `canEditItem(id)`, `editItem(id)` and
`getItemAt(x, y)`. Tools can implement `canEditItem(item)` and
`editItem(item)` to make their items editable from the menu and with a
double-click.
