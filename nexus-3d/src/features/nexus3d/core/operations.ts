import { childEntries, findPath, getNode, parentEntries, reachable } from "./graph";
import { checkPlacement, checkUnique, nodeName, SUPPORTS_LINKS, validateName } from "./rules";
import { fail, ok } from "./types";
import type { CycleEvidence, DirEntry, FsGraph, NodeKind, Result, StructureMode } from "./types";

/** Mutations. Each validates first and returns a new graph or an FsError. */

let counter = 0;
export function newId(prefix: "n" | "e"): string {
  counter += 1;
  const random = Math.floor(Math.random() * 0xffffff).toString(36);
  return `${prefix}_${Date.now().toString(36)}_${counter.toString(36)}${random}`;
}

export interface Change {
  readonly graph: FsGraph;
  readonly nodeId: string;
  readonly entryId: string | null;
}

/** Validation shared by everything that puts an entry into a directory. */
function checkEntry(
  graph: FsGraph, mode: StructureMode, parentId: string, kind: NodeKind, rawName: string, ignoreEntry?: string,
): Result<string> {
  if (getNode(graph, parentId).kind !== "directory")
    return fail("NOT_A_DIRECTORY", `"${nodeName(graph, mode, parentId)}" is a file. Only directories can contain other items.`);
  const name = validateName(rawName);
  if (!name.ok) return name;
  const placement = checkPlacement(graph, mode, parentId, kind);
  if (!placement.ok) return placement;
  const unique = checkUnique(graph, parentId, name.value, mode, ignoreEntry);
  return unique.ok ? name : unique;
}

/**
 * Adding parent → child closes a loop exactly when the child can already
 * reach the parent. Returns that existing path as evidence, or null.
 */
export function detectCycle(graph: FsGraph, parentId: string, childId: string): CycleEvidence | null {
  const path = findPath(graph, childId, parentId);
  return path ? { fromId: parentId, toId: childId, entryIds: path.map((entry) => entry.id) } : null;
}

const describeLoop = (graph: FsGraph, mode: StructureMode, cycle: CycleEvidence): string => {
  const names = cycle.entryIds.map((id) => graph.entries.find((entry) => entry.id === id)?.name ?? "?");
  const start = nodeName(graph, mode, cycle.toId);
  return [start, ...names, start].join(" → ");
};

export function createNode(
  graph: FsGraph, mode: StructureMode, parentId: string, kind: NodeKind, rawName: string, size = 0, now = new Date(),
): Result<Change> {
  const name = checkEntry(graph, mode, parentId, kind, rawName);
  if (!name.ok) return name;
  const id = newId("n");
  const entry: DirEntry = { id: newId("e"), parentId, childId: id, name: name.value };
  return ok({
    graph: {
      ...graph,
      nodes: { ...graph.nodes, [id]: { id, kind, size: kind === "file" ? size : 0, createdAt: now.toISOString() } },
      entries: [...graph.entries, entry],
    },
    nodeId: id,
    entryId: entry.id,
  });
}

export function renameEntry(graph: FsGraph, mode: StructureMode, entry: DirEntry, rawName: string): Result<Change> {
  const name = validateName(rawName);
  if (!name.ok) return name;
  if (name.value === entry.name) return fail("DUPLICATE_NAME", `It is already called "${entry.name}". Enter a different name.`);
  const unique = checkUnique(graph, entry.parentId, name.value, mode, entry.id);
  if (!unique.ok) return unique;
  return ok({ graph: replaceEntry(graph, { ...entry, name: name.value }), nodeId: entry.childId, entryId: entry.id });
}

export function moveEntry(
  graph: FsGraph, mode: StructureMode, entry: DirEntry, newParentId: string, rawName = entry.name,
): Result<Change> {
  const child = getNode(graph, entry.childId);
  if (entry.parentId === newParentId && rawName === entry.name)
    return fail("DUPLICATE_NAME", `"${entry.name}" is already in that directory, so there is nothing to move.`);
  const cycle = detectCycle(graph, newParentId, entry.childId);
  if (cycle && child.kind === "directory") {
    const message =
      cycle.entryIds.length === 0
        ? `"${entry.name}" can't be moved into itself.`
        : `"${entry.name}" can't be moved inside its own subdirectory. It would be cut off from the root in a loop: ${describeLoop(graph, mode, cycle)}.`;
    return fail("INTO_ITSELF", message, cycle);
  }
  if (
    entry.parentId !== newParentId &&
    childEntries(graph, newParentId).some((sibling) => sibling.childId === entry.childId)
  )
    return fail("ALREADY_LINKED", `"${nodeName(graph, mode, newParentId)}" already references this same item. Remove this link instead of moving it.`);
  const name = checkEntry(graph, mode, newParentId, child.kind, rawName, entry.id);
  if (!name.ok) return name;
  return ok({
    graph: replaceEntry(graph, { ...entry, parentId: newParentId, name: name.value }),
    nodeId: entry.childId,
    entryId: entry.id,
  });
}

export function linkNode(
  graph: FsGraph, mode: StructureMode, targetId: string, parentId: string, rawName: string,
): Result<Change> {
  if (!SUPPORTS_LINKS[mode])
    return fail("STRUCTURE_RULE", "This structure gives every item exactly one parent, so it can't hold a second reference. Switch to the acyclic graph to share items.");
  if (targetId === graph.rootId)
    return fail("ROOT_PROTECTED", "The root can't be linked. Every directory is below it, so any link to it would form a cycle.");
  const cycle = detectCycle(graph, parentId, targetId);
  if (cycle) {
    const why =
      cycle.entryIds.length === 0
        ? "a directory can't contain itself"
        : `this would create the loop ${describeLoop(graph, mode, cycle)}`;
    return fail("CYCLE", `Link rejected: ${why}. Following it would never end, so the graph must stay acyclic.`, cycle);
  }
  if (childEntries(graph, parentId).some((entry) => entry.childId === targetId))
    return fail("ALREADY_LINKED", `"${nodeName(graph, mode, parentId)}" already references this item.`);
  const name = checkEntry(graph, mode, parentId, getNode(graph, targetId).kind, rawName);
  if (!name.ok) return name;
  const entry: DirEntry = { id: newId("e"), parentId, childId: targetId, name: name.value };
  return ok({ graph: { ...graph, entries: [...graph.entries, entry] }, nodeId: targetId, entryId: entry.id });
}

/**
 * Remove one reference, or all of them. A node is destroyed only when its last
 * reference goes; anything no longer reachable from the root goes with it.
 */
export function removeEntry(graph: FsGraph, entry: DirEntry, everywhere = false): Change & { readonly destroyed: number } {
  const entries = graph.entries.filter((item) => (everywhere ? item.childId !== entry.childId : item.id !== entry.id));
  const pruned: FsGraph = { ...graph, entries };
  const alive = reachable(pruned, graph.rootId);
  const next: FsGraph = {
    ...graph,
    nodes: Object.fromEntries(Object.entries(graph.nodes).filter(([id]) => alive.has(id))),
    entries: entries.filter((item) => alive.has(item.parentId)),
  };
  return {
    graph: next,
    nodeId: entry.childId,
    entryId: null,
    destroyed: Object.keys(graph.nodes).length - alive.size,
  };
}

/** True when removing this entry would destroy a directory that has contents. */
export const wouldDestroyContents = (graph: FsGraph, entry: DirEntry): boolean =>
  getNode(graph, entry.childId).kind === "directory" &&
  childEntries(graph, entry.childId).length > 0 &&
  parentEntries(graph, entry.childId).length === 1;

const replaceEntry = (graph: FsGraph, next: DirEntry): FsGraph => ({
  ...graph,
  entries: graph.entries.map((entry) => (entry.id === next.id ? next : entry)),
});
