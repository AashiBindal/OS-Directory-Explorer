import { childEntries, topologicalLevels } from "./graph";
import type { DirEntry, FsGraph, StructureMode } from "./types";

/**
 * Places every visible node on a "deck", one deck per directory level. Decks
 * step down and toward the viewer, so all references point to a lower deck.
 */

export interface Placement {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly level: number;
}

export interface Deck {
  readonly level: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly width: number;
  readonly depth: number;
  readonly label: string;
}

export interface Layout {
  readonly placements: ReadonlyMap<string, Placement>;
  readonly entries: readonly DirEntry[];
  readonly decks: readonly Deck[];
}

const COLUMN = 2.35;
const ROW = 2.8;
const FIRST_ROW = 2.6;
const DROP = 1.75;
const GAP = 0.7;

interface Slot {
  x: number;
  row: number;
  level: number;
}

/** Nodes reachable from the root without passing through a collapsed folder. */
export function visibleGraph(graph: FsGraph, collapsed: ReadonlySet<string>): FsGraph {
  const seen = new Set([graph.rootId]);
  const queue = [graph.rootId];
  const entries: DirEntry[] = [];
  for (let i = 0; i < queue.length; i++) {
    if (collapsed.has(queue[i])) continue;
    for (const entry of childEntries(graph, queue[i])) {
      entries.push(entry);
      if (!seen.has(entry.childId)) {
        seen.add(entry.childId);
        queue.push(entry.childId);
      }
    }
  }
  return { rootId: graph.rootId, nodes: Object.fromEntries(queue.map((id) => [id, graph.nodes[id]])), entries };
}

/** Tidy tree: folders side by side, each folder's files gathered in a block. */
function treeSlots(graph: FsGraph, flat: boolean): Map<string, Slot> {
  const slots = new Map<string, Slot>();
  const split = (id: string) => {
    const children = childEntries(graph, id).map((entry) => entry.childId);
    const files = children.filter((child) => graph.nodes[child].kind === "file");
    const wide = id === graph.rootId ? 2.4 : 1.3;
    const columns = flat || files.length <= 3 ? files.length : Math.ceil(Math.sqrt(files.length * wide));
    return { folders: children.filter((child) => graph.nodes[child].kind === "directory"), files, columns };
  };
  const widths = new Map<string, number>();
  const measure = (id: string): number => {
    const { folders, columns } = split(id);
    const width = Math.max(1, columns + folders.reduce((sum, child) => sum + measure(child), 0));
    widths.set(id, width);
    return width;
  };
  const place = (id: string, left: number, level: number, row: number) => {
    const width = widths.get(id) ?? 1;
    slots.set(id, { x: left + width / 2, row, level });
    const { folders, files, columns } = split(id);
    let cursor = left + (width - (columns + folders.reduce((sum, child) => sum + (widths.get(child) ?? 1), 0))) / 2;
    files.forEach((file, i) => {
      const r = Math.floor(i / columns);
      const inRow = Math.min(columns, files.length - r * columns);
      slots.set(file, { x: cursor + (i % columns) + 0.5 + (columns - inRow) / 2, row: r, level: level + 1 });
    });
    cursor += columns;
    for (const folder of folders) {
      place(folder, cursor, level + 1, 0);
      cursor += widths.get(folder) ?? 1;
    }
  };
  measure(graph.rootId);
  place(graph.rootId, 0, 0, 0);
  return slots;
}

/** Layered graph: level is the longest path from the root, order by barycentre. */
function graphSlots(graph: FsGraph, flat: boolean): Map<string, Slot> {
  const levels = topologicalLevels(graph) ?? new Map<string, number>();
  const rows: string[][] = [];
  for (const id of Object.keys(graph.nodes)) (rows[levels.get(id) ?? 0] ??= []).push(id);
  const at = new Map<string, number>();
  const settle = (row: string[]) => row.forEach((id, i) => at.set(id, i - (row.length - 1) / 2));
  rows.forEach(settle);
  const neighbours = new Map<string, { up: string[]; down: string[] }>();
  for (const id of Object.keys(graph.nodes)) neighbours.set(id, { up: [], down: [] });
  for (const entry of graph.entries) {
    neighbours.get(entry.childId)?.up.push(entry.parentId);
    neighbours.get(entry.parentId)?.down.push(entry.childId);
  }
  const sortBy = (row: string[], side: "up" | "down") => {
    const weight = new Map(
      row.map((id) => {
        const near = neighbours.get(id)?.[side] ?? [];
        return [id, near.length ? near.reduce((sum, other) => sum + (at.get(other) ?? 0), 0) / near.length : (at.get(id) ?? 0)];
      }),
    );
    row.sort((a, b) => (weight.get(a) ?? 0) - (weight.get(b) ?? 0));
    settle(row);
  };
  for (let sweep = 0; sweep < 6; sweep++) {
    for (let i = 1; i < rows.length; i++) sortBy(rows[i], "up");
    if (sweep < 5) for (let i = rows.length - 2; i >= 0; i--) sortBy(rows[i], "down");
  }
  const slots = new Map<string, Slot>();
  rows.forEach((row, level) => {
    const staggered = !flat && row.length > 7;
    const step = staggered ? 0.78 : 1.4;
    row.forEach((id, i) => slots.set(id, { x: (i - (row.length - 1) / 2) * step, row: staggered ? i % 2 : 0, level }));
  });
  return slots;
}

function deckLabel(mode: StructureMode, level: number): string {
  if (mode === "single") return level === 0 ? "The directory" : "Every file";
  if (mode === "two-level") return ["Master file directory", "User file directories", "Files"][level] ?? `Level ${level}`;
  return level === 0 ? "Root" : `Level ${level}`;
}

/** `flat` keeps each level on one row, for 2D diagrams. */
export function layoutGraph(full: FsGraph, mode: StructureMode, collapsed: ReadonlySet<string> = new Set(), flat = false): Layout {
  const graph = visibleGraph(full, collapsed);
  const slots = mode === "graph" ? graphSlots(graph, flat) : treeSlots(graph, flat);
  const all = [...slots.values()];
  const middle = (Math.min(...all.map((slot) => slot.x)) + Math.max(...all.map((slot) => slot.x))) / 2;
  const deepest = Math.max(...all.map((slot) => slot.level));

  const decks: Deck[] = [];
  let front = 0;
  for (let level = 0; level <= deepest; level++) {
    const here = all.filter((slot) => slot.level === level);
    const rows = Math.max(...here.map((slot) => slot.row)) + 1;
    const xs = here.map((slot) => (slot.x - middle) * COLUMN);
    const depth = FIRST_ROW + (rows - 1) * ROW;
    const low = Math.min(...xs) - COLUMN * 0.75;
    const high = Math.max(...xs) + COLUMN * 0.75;
    const width = Math.max(high - low, 6.2);
    decks.push({ level, x: (low + high) / 2, y: -level * DROP, z: front + depth / 2, width, depth, label: deckLabel(mode, level) });
    front += depth + GAP;
  }
  const placements = new Map<string, Placement>();
  for (const [id, slot] of slots) {
    const deck = decks[slot.level];
    placements.set(id, {
      x: (slot.x - middle) * COLUMN,
      y: deck.y,
      z: deck.z - deck.depth / 2 + ROW * slot.row + 1.15,
      level: slot.level,
    });
  }
  return { placements, entries: graph.entries, decks };
}
