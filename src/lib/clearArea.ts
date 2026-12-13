/** A rectangle, in pixels of the view. */
export interface ViewRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * The largest part of the view left uncovered by the panels floating over it
 * (toolbar, menu, options, footer): where the board shows what the keyboard
 * reaches, and where the text being typed stays visible.
 *
 * Each panel is taken off from the side that keeps the most room: a toolbar
 * across the top takes the top off, an options column on the left takes the
 * left off, and a panel across a narrow board leaves the part below it.
 *
 * @param view The view.
 * @param panels The panels over it, in the same frame.
 * @param margin Room kept between a panel and what is shown.
 * @param minSize Below this width or height, the area left is too small to
 * be of use, and the whole view is returned instead.
 * @returns The area, never empty.
 */
export function clearArea(
  view: ViewRect,
  panels: readonly ViewRect[],
  margin = 8,
  minSize = 80
): ViewRect {
  let area = { ...view };
  for (const panel of panels) {
    const p = {
      left: panel.left - margin,
      top: panel.top - margin,
      right: panel.right + margin,
      bottom: panel.bottom + margin,
    };
    const overlaps =
      p.left < area.right &&
      p.right > area.left &&
      p.top < area.bottom &&
      p.bottom > area.top;
    if (!overlaps) {
      continue;
    }
    const candidates: ViewRect[] = [
      { ...area, left: Math.max(area.left, p.right) },
      { ...area, right: Math.min(area.right, p.left) },
      { ...area, top: Math.max(area.top, p.bottom) },
      { ...area, bottom: Math.min(area.bottom, p.top) },
    ];
    let best = area;
    let bestSize = -1;
    for (const c of candidates) {
      const size =
        Math.max(0, c.right - c.left) * Math.max(0, c.bottom - c.top);
      if (size > bestSize) {
        best = c;
        bestSize = size;
      }
    }
    area = best;
  }
  if (area.right - area.left < minSize || area.bottom - area.top < minSize) {
    return { ...view };
  }
  return area;
}

/**
 * How far to pan so a box is inside an area: not at all when it already is,
 * just enough to bring it in otherwise, and centred when it does not fit.
 *
 * @param box The box to show, in pixels of the view.
 * @param area Where to show it.
 * @returns The pan to add, in pixels.
 */
export function panToReveal(
  box: ViewRect,
  area: ViewRect
): { dx: number; dy: number } {
  const axis = (from: number, to: number, min: number, max: number) => {
    if (to - from > max - min) {
      return (min + max) / 2 - (from + to) / 2;
    }
    if (from < min) {
      return min - from;
    }
    if (to > max) {
      return max - to;
    }
    return 0;
  };
  return {
    dx: axis(box.left, box.right, area.left, area.right),
    dy: axis(box.top, box.bottom, area.top, area.bottom),
  };
}
