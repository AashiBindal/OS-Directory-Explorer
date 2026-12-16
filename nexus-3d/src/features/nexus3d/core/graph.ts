import type { DirEntry, FsGraph, FsNode, Location } from "./types";

/** Read-only queries over the graph. Indexes are cached per immutable graph. */

interface GraphIndex {
  readonly children: ReadonlyMap<string, readonly DirEntry[]>;
  readonly parents: ReadonlyMap<string, readonly DirEntry[]>;
  readonly byId: ReadonlyMap<string, DirEntry>;
}

const NONE: readonly DirEntry[] = [];
const indexCache = new WeakMap<FsGraph, GraphIndex>();

function indexOf(graph: FsGraph): GraphIndex {
  const cached = indexCache.get(graph);
  if (cached) return cached;
  const children = new Map<string, DirEntry[]>();
  const parents = new Map<string, DirEntry[]>();
  const byId = new Map<string, DirEntry>();
  const push = (map: Map<string, DirEntry[]>, key: string, entry: DirEntry) => {
    const list = map.get(key);
    if (list) list.push(entry);
    else map.set(key, [entry]);
  };
  for (const entry of graph.entries) {
    push(children, entry.parentId, entry);
    push(parents, entry.childId, entry);
    byId.set(entry.id, entry);
  }
  const index: GraphIndex = { children, parents, byId };
  indexCache.set(graph, index);
  return index;
}

export const childEntries = (graph: FsGraph, dirId: string): readonly DirEntry[] =>
  indexOf(graph).children.get(dirId) ?? NONE;

/** Incoming references. More than one means the node is shared. */
export const parentEntries = (graph: FsGraph, nodeId: string): readonly DirEntry[] =>
  indexOf(graph).parents.get(nodeId) ?? NONE;

export const entryById = (graph: FsGraph, id: string): DirEntry | undefined =>
  indexOf(graph).byId.get(id);

export const isShared = (graph: FsGraph, nodeId: string): boolean =>
  parentEntries(graph, nodeId).length > 1;

export const getNode = (graph: FsGraph, id: string): FsNode => {
  const node = graph.nodes[id];
  if (!node) throw new Error(`Filesystem node ${id} is missing`);
  return node;
};

export const locationNode = (graph: FsGraph, location: Location): FsNode => {
  const last = location[location.length - 1];
  const entry = last === undefined ? undefined : entryById(graph, last);
  return getNode(graph, entry ? entry.childId : graph.rootId);
};

export const locationPath = (graph: FsGraph, location: Location): string =>
  "/" + location.map((id) => entryById(graph, id)?.name ?? "?").join("/");

/** Keep the longest prefix of a location that still exists. */
export function repairLocation(graph: FsGraph, location: Location): Location {
  const valid: string[] = [];
  let at = graph.rootId;
  for (const id of location) {
    const entry = entryById(graph, id);
    if (!entry || entry.parentId !== at) break;
    valid.push(id);
    at = entry.childId;
  }
  return valid.length === location.length ? location : valid;
}

/**
 * Depth-first search for a directed path. Returns the entries walked, [] when
 * the two nodes are the same, or null when `toId` cannot be reached.
 */
export function findPath(graph: FsGraph, fromId: string, toId: string): DirEntry[] | null {
  const visited = new Set<string>();
  const walk = (id: string): DirEntry[] | null => {
    if (id === toId) return [];
    visited.add(id);
    for (const entry of childEntries(graph, id)) {
      if (visited.has(entry.childId)) continue;
      const rest = walk(entry.childId);
      if (rest) return [entry, ...rest];
    }
    return null;
  };
  return walk(fromId);
}

/** One location that reaches this node (the first reference found). */
export const locateNode = (graph: FsGraph, nodeId: string): Location =>
  (findPath(graph, graph.rootId, nodeId) ?? []).map((entry) => entry.id);

/** A location that arrives through one specific directory entry. */
export const locateEntry = (graph: FsGraph, entry: DirEntry): Location => [
  ...locateNode(graph, entry.parentId),
  entry.id,
];

/** Every absolute path that reaches a node. A tree has one; a graph may have many. */
export function allPaths(graph: FsGraph, nodeId: string, limit = 24): string[] {
  const paths: string[] = [];
  const climb = (id: string, suffix: string) => {
    if (paths.length >= limit) return;
    if (id === graph.rootId) {
      paths.push(suffix === "" ? "/" : suffix);
      return;
    }
    for (const entry of parentEntries(graph, id)) climb(entry.parentId, `/${entry.name}${suffix}`);
  };
  climb(nodeId, "");
  return paths;
}

/** Nodes reachable from `startId`, including itself, each counted once. */
export function reachable(graph: FsGraph, startId: string): Set<string> {
  const seen = new Set<string>([startId]);
  const stack = [startId];
  for (let id = stack.pop(); id !== undefined; id = stack.pop()) {
    for (const entry of childEntries(graph, id)) {
      if (!seen.has(entry.childId)) {
        seen.add(entry.childId);
        stack.push(entry.childId);
      }
    }
  }
  return seen;
}

/** Bytes used. A shared file inside a directory is counted once. */
export function sizeOf(graph: FsGraph, nodeId: string): number {
  let total = 0;
  for (const id of reachable(graph, nodeId)) total += getNode(graph, id).size;
  return total;
}

/**
 * Longest distance from the root, computed with Kahn's topological sort.
 * Returns null if the sort cannot finish, which only happens with a cycle.
 */
export function topologicalLevels(graph: FsGraph): Map<string, number> | null {
  const waiting = new Map<string, number>();
  for (const id of Object.keys(graph.nodes)) waiting.set(id, parentEntries(graph, id).length);
  const levels = new Map<string, number>();
  const queue = [...waiting].filter(([, count]) => count === 0).map(([id]) => id);
  for (const id of queue) levels.set(id, 0);
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i];
    const level = levels.get(id) ?? 0;
    for (const entry of childEntries(graph, id)) {
      levels.set(entry.childId, Math.max(levels.get(entry.childId) ?? 0, level + 1));
      const left = (waiting.get(entry.childId) ?? 0) - 1;
      waiting.set(entry.childId, left);
      if (left === 0) queue.push(entry.childId);
    }
  }
  return queue.length === waiting.size ? levels : null;
}

export interface GraphStats {
  readonly directories: number;
  readonly files: number;
  readonly references: number;
  readonly shared: number;
  readonly depth: number;
  readonly bytes: number;
  readonly acyclic: boolean;
}

const statsCache = new WeakMap<FsGraph, GraphStats>();

export function graphStats(graph: FsGraph): GraphStats {
  const cached = statsCache.get(graph);
  if (cached) return cached;
  const nodes = Object.values(graph.nodes);
  const levels = topologicalLevels(graph);
  const stats: GraphStats = {
    directories: nodes.filter((node) => node.kind === "directory").length,
    files: nodes.filter((node) => node.kind === "file").length,
    references: graph.entries.length,
    shared: nodes.filter((node) => isShared(graph, node.id)).length,
    depth: levels ? Math.max(0, ...levels.values()) : 0,
    bytes: nodes.reduce((sum, node) => sum + node.size, 0),
    acyclic: levels !== null,
  };
  statsCache.set(graph, stats);
  return stats;
}
