/**
 * Pure helpers behind the demo page's `draw_diagram` WebMCP tool: a simple
 * layered layout for a flowchart (longest-path layering, one barycentre pass
 * to reduce crossings), and where an arrow between two nodes starts and ends.
 *
 * Demo only: this module is not part of the published package. It has no DOM
 * or board dependency, so it is unit-tested with `node --test`.
 */

/** A point in world coordinates. */
export interface LayoutPoint {
  x: number;
  y: number;
}

/** A node to place: its id and the size of its shape, in world units. */
export interface LayoutNode {
  id: string;
  width: number;
  height: number;
}

/** A directed edge between two node ids. */
export interface LayoutEdge {
  from: string;
  to: string;
}

/** A placed node: its box (top-left corner and size) and its layer. */
export interface PlacedNode extends LayoutNode {
  x: number;
  y: number;
  layer: number;
}

/** Options for `layoutDiagram`. */
export interface LayoutOptions {
  /** "LR": layers are columns, left to right; "TB": rows, top to bottom. */
  direction?: "LR" | "TB";
  /** Room between two layers, in world units. */
  layerGap?: number;
  /** Room between two nodes of the same layer, in world units. */
  nodeGap?: number;
}

/**
 * The layer of each node: 0 for nodes nothing points to, otherwise one more
 * than the deepest node pointing to it (longest path). Edges that close a
 * cycle (found by a depth-first search in input order) are left out, so the
 * layering always ends.
 *
 * @param ids The node ids, in input order.
 * @param edges The edges; those naming unknown ids or a node itself are ignored.
 */
export const assignLayers = (
  ids: readonly string[],
  edges: readonly LayoutEdge[]
): Map<string, number> => {
  const known = new Set(ids);
  const next = new Map<string, string[]>(ids.map((id) => [id, []]));
  for (const { from, to } of edges) {
    if (known.has(from) && known.has(to) && from !== to) {
      next.get(from)!.push(to);
    }
  }

  // Depth-first search: an edge to a node still on the stack closes a cycle.
  const state = new Map<string, "open" | "done">();
  const kept = new Map<string, string[]>(ids.map((id) => [id, []]));
  const visit = (id: string) => {
    state.set(id, "open");
    for (const to of next.get(id)!) {
      const seen = state.get(to);
      if (seen === "open") {
        continue;
      }
      kept.get(id)!.push(to);
      if (!seen) {
        visit(to);
      }
    }
    state.set(id, "done");
  };
  ids.forEach((id) => state.has(id) || visit(id));

  // Longest path over the acyclic edges, in topological order (Kahn).
  const indegree = new Map<string, number>(ids.map((id) => [id, 0]));
  kept.forEach((tos) =>
    tos.forEach((to) => indegree.set(to, indegree.get(to)! + 1))
  );
  const layer = new Map<string, number>(ids.map((id) => [id, 0]));
  const queue = ids.filter((id) => indegree.get(id) === 0);
  while (queue.length > 0) {
    const id = queue.shift()!;
    for (const to of kept.get(id)!) {
      layer.set(to, Math.max(layer.get(to)!, layer.get(id)! + 1));
      indegree.set(to, indegree.get(to)! - 1);
      if (indegree.get(to) === 0) {
        queue.push(to);
      }
    }
  }
  return layer;
};

/**
 * Place the nodes of a flowchart in layers. The result's boxes start at
 * (0, 0) (top-left of the whole diagram); add an origin to move it.
 *
 * An edge that spans several layers gets a waypoint in each layer it crosses
 * (a "dummy node" that takes room in that layer), so it runs between the
 * nodes there instead of through them.
 *
 * @returns The placed nodes (in input order), each edge's waypoints (by
 * index in `edges`, from `from` to `to`; empty for a direct edge) and the
 * diagram's size.
 */
export const layoutDiagram = (
  nodes: readonly LayoutNode[],
  edges: readonly LayoutEdge[],
  options: LayoutOptions = {}
): {
  nodes: PlacedNode[];
  routes: LayoutPoint[][];
  width: number;
  height: number;
} => {
  const direction = options.direction ?? "LR";
  const layerGap = options.layerGap ?? 120;
  const nodeGap = options.nodeGap ?? 50;
  /** Room a waypoint takes across its layer. */
  const lane = 16;
  const layers = assignLayers(
    nodes.map((node) => node.id),
    edges
  );

  // Nodes per layer, in input order to start with.
  const count = Math.max(0, ...layers.values()) + 1;
  const byLayer: LayoutNode[][] = Array.from({ length: count }, () => []);
  nodes.forEach((node) => byLayer[layers.get(node.id)!].push(node));

  // Waypoints of the edges that skip layers, and the links between adjacent
  // layers that ordering looks at (edges and edge pieces, lower layer first).
  const links: [string, string][] = [];
  const waypointIds: string[][] = edges.map((edge, e) => {
    const a = layers.get(edge.from);
    const b = layers.get(edge.to);
    if (a === undefined || b === undefined || a === b) {
      return [];
    }
    const step = a < b ? 1 : -1;
    const chain = [edge.from];
    const ids: string[] = [];
    for (let l = a + step; l !== b; l += step) {
      const id = `\u0000${e}:${l}`;
      byLayer[l].push({ id, width: lane, height: lane });
      layers.set(id, l);
      chain.push(id);
      ids.push(id);
    }
    chain.push(edge.to);
    for (let i = 1; i < chain.length; i++) {
      links.push(
        step > 0 ? [chain[i - 1], chain[i]] : [chain[i], chain[i - 1]]
      );
    }
    return ids;
  });

  // One barycentre pass: order each layer by the mean position of what links
  // to it in the layer before, which untangles most crossings.
  const position = new Map<string, number>();
  byLayer[0]?.forEach((node, i) => position.set(node.id, i));
  for (let l = 1; l < count; l++) {
    const weight = (node: LayoutNode, fallback: number) => {
      const from = links
        .filter(([, to]) => to === node.id)
        .map(([from]) => position.get(from))
        .filter((p): p is number => p !== undefined);
      return from.length > 0
        ? from.reduce((a, b) => a + b, 0) / from.length
        : fallback;
    };
    const weights = new Map(
      byLayer[l].map((node, i) => [node.id, weight(node, i)])
    );
    byLayer[l].sort((a, b) => weights.get(a.id)! - weights.get(b.id)!);
    byLayer[l].forEach((node, i) => position.set(node.id, i));
  }

  // Main axis: along the layers (x for LR); cross axis: within a layer.
  const main = (n: LayoutNode) => (direction === "LR" ? n.width : n.height);
  const cross = (n: LayoutNode) => (direction === "LR" ? n.height : n.width);
  const layerSize = byLayer.map((layer) => Math.max(0, ...layer.map(main)));
  const layerSpan = byLayer.map(
    (layer) =>
      layer.reduce((sum, n) => sum + cross(n), 0) +
      nodeGap * Math.max(0, layer.length - 1)
  );
  const span = Math.max(0, ...layerSpan);

  const placed = new Map<string, PlacedNode>();
  let along = 0;
  byLayer.forEach((layer, l) => {
    let across = (span - layerSpan[l]) / 2;
    for (const node of layer) {
      const m = along + (layerSize[l] - main(node)) / 2;
      placed.set(node.id, {
        ...node,
        layer: l,
        x: direction === "LR" ? m : across,
        y: direction === "LR" ? across : m,
      });
      across += cross(node) + nodeGap;
    }
    along += layerSize[l] + layerGap;
  });
  const length = Math.max(0, along - layerGap);

  return {
    nodes: nodes.map((node) => placed.get(node.id)!),
    routes: waypointIds.map((ids) =>
      ids.map((id) => {
        const p = placed.get(id)!;
        return { x: p.x + p.width / 2, y: p.y + p.height / 2 };
      })
    ),
    width: direction === "LR" ? length : span,
    height: direction === "LR" ? span : length,
  };
};

/** The shape of a node, for where an arrow meets its outline. */
export type NodeShape = "box" | "circle";

/**
 * Where the line from the centre of a box towards `towards` leaves the box's
 * outline (a rectangle, or the circle inscribed in it).
 */
export const outlinePoint = (
  box: { x: number; y: number; width: number; height: number },
  shape: NodeShape,
  towards: LayoutPoint
): LayoutPoint => {
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const dx = towards.x - cx;
  const dy = towards.y - cy;
  const length = Math.hypot(dx, dy);
  if (length === 0) {
    return { x: cx, y: cy };
  }
  if (shape === "circle") {
    const r = Math.min(box.width, box.height) / 2;
    return { x: cx + (dx / length) * r, y: cy + (dy / length) * r };
  }
  const t = Math.min(
    dx === 0 ? Infinity : box.width / 2 / Math.abs(dx),
    dy === 0 ? Infinity : box.height / 2 / Math.abs(dy)
  );
  return { x: cx + dx * t, y: cy + dy * t };
};

/**
 * The points of an arrow from one node to another, through `waypoints`: it
 * starts on the first node's outline, heading to the first waypoint (or the
 * other node's centre), and ends on the other node's outline, both ends
 * pulled back by `gap` world units.
 */
export const edgePath = (
  from: { x: number; y: number; width: number; height: number },
  fromShape: NodeShape,
  to: { x: number; y: number; width: number; height: number },
  toShape: NodeShape,
  waypoints: readonly LayoutPoint[] = [],
  gap = 6
): LayoutPoint[] => {
  const centre = (b: typeof from) => ({
    x: b.x + b.width / 2,
    y: b.y + b.height / 2,
  });
  const first = waypoints[0] ?? centre(to);
  const last = waypoints[waypoints.length - 1] ?? centre(from);
  const pull = (p: LayoutPoint, towards: LayoutPoint): LayoutPoint => {
    const dx = towards.x - p.x;
    const dy = towards.y - p.y;
    const length = Math.hypot(dx, dy);
    return length <= gap * 2
      ? p
      : { x: p.x + (dx / length) * gap, y: p.y + (dy / length) * gap };
  };
  const start = outlinePoint(from, fromShape, first);
  const end = outlinePoint(to, toShape, last);
  return [pull(start, first), ...waypoints, pull(end, last)];
};
