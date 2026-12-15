import type { Drawable } from "roughjs/bin/core";
import type { RoughGenerator } from "roughjs/bin/generator";
import type { ExportedWhiteboardItem } from "./item";
import { TwoPointItem, type TwoPointItemType } from "./twoPointItem";
import { closestPiece, curvePieces, flattenCurve, pieceAt } from "./curve";
import type { Point, ResizeHandle, RoughCanvasOptions } from "./types";
import {
  arrayOf,
  coordinate,
  number,
  object,
  optional,
  point,
  roughOptions,
  type Validator,
} from "./validate";

/** The most bends a line or an arrow can have. */
export const MAX_BENDS = 100;

/**
 * Data of a line or an arrow. They are turned by moving their points, so
 * they never have a rotation of their own: one would turn their handles away
 * from the points. `points` are the bends between the two ends, which the
 * line curves through, in order.
 */
export const SEGMENT_DATA: Validator = object({
  rotation: optional(number(0, 0)),
  x1: coordinate,
  y1: coordinate,
  x2: coordinate,
  y2: coordinate,
  points: optional(arrayOf(point, MAX_BENDS)),
  options: roughOptions,
});

export interface SegmentItemType extends TwoPointItemType {
  /** The bends between the two ends; none (or left out) for a straight line. */
  points?: Point[];
}

const copy = (points: readonly Point[] = []): Point[] =>
  points.map(({ x, y }) => ({ x, y }));

/**
 * A line or an arrow: from its start to its end, curving through the bends
 * in between when it has some. Each bend has a handle to drag it, and so has
 * the middle of each piece of the line: dragging it adds a bend there. A
 * double-click on the line adds a bend, one on a bend takes it away.
 */
export abstract class SegmentItem<
  T extends SegmentItemType = SegmentItemType
> extends TwoPointItem<T> {
  protected bends: Point[];

  /** The flattened curve, kept until the points change. */
  private flat: Point[] | null = null;

  constructor(item: T, id?: string) {
    super(item, id);
    this.bends = copy(item.points);
  }

  /** The bends between the two ends, in order (a copy). */
  public getBends(): Point[] {
    return copy(this.bends);
  }

  /** The two ends with the bends between them, in order. */
  protected allPoints(): Point[] {
    return [
      { x: this.x1, y: this.y1 },
      ...this.bends,
      { x: this.x2, y: this.y2 },
    ];
  }

  /** The line itself: straight, or curving through its bends. */
  protected override segment(): Point[] {
    return (this.flat ??= flattenCurve(this.allPoints()));
  }

  /** The shaft: a straight line, or a curve through the bends. */
  protected shaft(
    generator: RoughGenerator,
    options: RoughCanvasOptions
  ): Drawable {
    return this.bends.length
      ? generator.curve(
          this.allPoints().map(({ x, y }): [number, number] => [x, y]),
          // A curve would be filled like a closed shape.
          { ...options, fill: undefined }
        )
      : generator.line(this.x1, this.y1, this.x2, this.y2, options);
  }

  public override export(): ExportedWhiteboardItem<T> {
    const exported = super.export();
    if (this.bends.length) {
      exported.data.points = copy(this.bends);
    }
    return exported;
  }

  public override partialUpdate(item: Partial<T>): void {
    super.partialUpdate(item);
    this.flat = null;
    if (item.points) {
      this.bends = copy(item.points);
    }
  }

  public override update(item: T): void {
    super.update(item);
    this.flat = null;
    this.bends = copy(item.points);
  }

  protected override mapPoints(map: (point: Point) => Point): Partial<T> {
    const update = super.mapPoints(map);
    if (this.bends.length) {
      update.points = this.bends.map(map);
    }
    return update;
  }

  /**
   * The two ends, each bend (`bend-0`, `bend-1`, …) and, smaller, the middle
   * of each piece of the line between them (`add-0`, `add-1`, …): dragged, it
   * becomes a new bend.
   */
  public override getResizeHandles(): ResizeHandle[] {
    const [start, end] = super.getResizeHandles();
    return [
      start,
      ...this.bends.map(
        ({ x, y }, i): ResizeHandle => ({
          x,
          y,
          name: `bend-${i}`,
          kind: "bend",
        })
      ),
      end,
      ...(this.bends.length < MAX_BENDS
        ? curvePieces(this.allPoints()).map(
            (piece, i): ResizeHandle => ({
              ...pieceAt(piece, 0.5),
              name: `add-${i}`,
              kind: "add",
            })
          )
        : []),
    ];
  }

  /**
   * Move an end, move a bend, or add a bend where the middle of a piece of
   * the line was dragged.
   */
  public override relativeResizeOperation(
    dx: number,
    dy: number,
    name: string
  ): Partial<T> | null {
    const [kind, index] = name.split("-");
    const i = Number(index);
    const points = copy(this.bends);
    if (kind === "bend" && points[i]) {
      points[i] = { x: points[i].x + dx, y: points[i].y + dy };
    } else if (kind === "add" && i <= points.length) {
      const middle = pieceAt(curvePieces(this.allPoints())[i], 0.5);
      points.splice(i, 0, { x: middle.x + dx, y: middle.y + dy });
    } else {
      return super.relativeResizeOperation(dx, dy, name);
    }
    return { points } as Partial<T>;
  }

  /**
   * The middle of the straight line between the ends, the way along it and
   * the way across it (both of length 1), and half its length. `null` when
   * the ends meet.
   */
  private chord() {
    const dx = this.x2 - this.x1;
    const dy = this.y2 - this.y1;
    const length = Math.hypot(dx, dy);
    return length
      ? {
          middle: { x: this.x1 + dx / 2, y: this.y1 + dy / 2 },
          along: { x: dx / length, y: dy / length },
          across: { x: -dy / length, y: dx / length },
          half: length / 2,
        }
      : null;
  }

  /**
   * How far each bend stands out of the straight line between the ends, to
   * one side (positive) or the other, and the farthest of them.
   */
  private bows(points: readonly Point[]) {
    const chord = this.chord()!;
    const { middle, across } = chord;
    const offsets = points.map(
      ({ x, y }) => (x - middle.x) * across.x + (y - middle.y) * across.y
    );
    const most = offsets.reduce(
      (most, offset) => (Math.abs(offset) > Math.abs(most) ? offset : most),
      0
    );
    return { chord, offsets, most };
  }

  /**
   * How far the line bows out of the straight line between its ends, from
   * -100 to 100 (half its length, to one side or the other): what the Curve
   * field of the options panel shows. Its farthest bend counts. `null` when
   * the ends meet.
   */
  public getCurve(): number | null {
    if (!this.chord()) {
      return null;
    }
    const { chord, most } = this.bows(this.bends);
    return Math.round(Math.max(-100, Math.min(100, (most / chord.half) * 100)));
  }

  /**
   * The update that bows the line by `curve` (see `getCurve()`), keeping its
   * bends: each stands out of the straight line between the ends in the same
   * proportion as before, so the shape stays, only more or less bent; at 0
   * they all lie on it. Bends that all lie on it already are lifted into an
   * arc, and a line with none gets one in the middle.
   *
   * @param curve From -100 to 100.
   * @param from The bends to start from, rather than the line's own: those
   * it had before the field was moved, so that going through 0 (where the
   * bends lie flat) and back brings the same shape back.
   */
  public curveOperation(
    curve: number,
    from: readonly Point[] = this.bends
  ): Partial<T> | null {
    if (!this.chord() || !Number.isFinite(curve)) {
      return null;
    }
    const { chord, offsets, most } = this.bows(from);
    const { middle, along, across, half } = chord;
    const target = (Math.max(-100, Math.min(100, curve)) / 100) * half;
    const base = from.length ? from : [middle];
    const points = base.map((p, i) => {
      // An arc: the most in the middle, nothing at the ends.
      const t =
        ((p.x - middle.x) * along.x + (p.y - middle.y) * along.y) / half;
      const shift = most
        ? (offsets[i] * target) / most - offsets[i]
        : target * Math.max(0, 1 - t * t);
      return { x: p.x + across.x * shift, y: p.y + across.y * shift };
    });
    return {
      points: points.length === 1 && !target && !from.length ? [] : points,
    } as Partial<T>;
  }

  /** Once dragged, the middle of a piece is the bend it added. */
  public override followingResizeHandle(name: string): string {
    return name.replace("add-", "bend-");
  }

  /**
   * A double-click on a bend takes it away; one on the line adds a bend
   * there, on the line as it is drawn, ready to be dragged.
   */
  public override doubleClickOperation(
    x: number,
    y: number,
    tolerance: number
  ): Partial<T> | null {
    const near = (p: Point) => Math.hypot(p.x - x, p.y - y) <= tolerance;
    const points = this.bends.filter((p) => !near(p));
    if (points.length < this.bends.length) {
      return { points } as Partial<T>;
    }
    const all = this.allPoints();
    const closest = closestPiece(all, { x, y });
    if (
      points.length >= MAX_BENDS ||
      closest.distance > tolerance + this.halfStrokeWidth() ||
      near(all[closest.index]) ||
      near(all[closest.index + 1])
    ) {
      return null;
    }
    points.splice(closest.index, 0, closest.point);
    return { points } as Partial<T>;
  }
}
