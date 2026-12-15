---
"@ludovicm67/simple-whiteboard": minor
---

Curve lines and arrows. Drag the small handle in the middle of a selected line or arrow to bend it: the drag adds a bend there, and each piece between bends gets its own middle handle for more. Double-click a line to add a bend where you clicked, or a bend to take it away. The options panel's new Curve slider bows the line from the keyboard or with a single click. The arrowhead follows the end of the curve. Picking, erasing, the selection outline, moving, turning, resizing in a group and exports all follow the curve.

Bends are stored in the item's optional `points` data (up to 100), so straight lines and existing boards don't change. Custom items can use the new `followingResizeHandle(name)` and `doubleClickOperation(x, y, tolerance)` hooks, and the `kind` of a resize handle (`"bend"` or `"add"`).
