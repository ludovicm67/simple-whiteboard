---
"@ludovicm67/simple-whiteboard": minor
---

Turn an item to any angle without dragging: with a single item selected, the
options panel has a Rotation field (in degrees, clockwise) under its size.
Typing an angle, or stepping it with the arrow keys, turns the item around
its centre, as one undo step, and announces the new angle; a value it refuses
is explained under the field. For a line or an arrow, it is the direction
from its start to its end, so a line added from the keyboard or with a click
can be set to any slope.

New methods: `getSelectionAngle()` and `rotateSelectionTo(degrees)`.
