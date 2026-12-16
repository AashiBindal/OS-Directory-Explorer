import { childEntries, entryById, locateNode } from "./graph";
import { fail, ok } from "./types";
import type { FsGraph, NodeKind, Result, StructureMode } from "./types";

export const MAX_NAME_LENGTH = 64;
const FORBIDDEN = /[/\\:*?"<>|]/g;

/** Returns the trimmed name, or an explanation of why it cannot be used. */
export function validateName(raw: string): Result<string> {
  const name = raw.trim();
  if (name === "") return fail("EMPTY_NAME", "The name is empty. Every directory entry needs a name to be found by.");
  if (name === "." || name === "..")
    return fail("INVALID_NAME", `"${name}" is reserved: "." means this directory and ".." means its parent.`);
  if ([...name].some((char) => char.charCodeAt(0) < 32))
    return fail("INVALID_NAME", "The name contains a control character. Use visible characters only.");
  const bad = name.match(FORBIDDEN);
  if (bad)
    return fail(
      "INVALID_NAME",
      `"${name}" contains ${[...new Set(bad)].join(" ")}. The characters / \\ : * ? " < > | are reserved for paths and search patterns.`,
    );
  if (name.length > MAX_NAME_LENGTH)
    return fail("INVALID_NAME", `The name has ${name.length} characters. The limit is ${MAX_NAME_LENGTH}.`);
  return ok(name);
}

/** "notes.txt" becomes "notes-2.txt", skipping names already taken. */
export function suggestName(graph: FsGraph, dirId: string, name: string): string {
  const taken = new Set(childEntries(graph, dirId).map((entry) => entry.name));
  const dot = name.lastIndexOf(".");
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const extension = dot > 0 ? name.slice(dot) : "";
  let n = 2;
  while (taken.has(`${stem}-${n}${extension}`)) n++;
  return `${stem}-${n}${extension}`;
}

export function checkUnique(graph: FsGraph, dirId: string, name: string, mode: StructureMode, ignoreEntry?: string): Result<null> {
  const clash = childEntries(graph, dirId).some((entry) => entry.name === name && entry.id !== ignoreEntry);
  if (!clash) return ok(null);
  const reason =
    mode === "single"
      ? "All users share this one directory, so each name can be used only once."
      : "Names must be unique within a directory, or a path would be ambiguous.";
  return fail("DUPLICATE_NAME", `"${name}" already exists here. ${reason} Try "${suggestName(graph, dirId, name)}".`);
}

/** Structure rules: what each of the four designs allows inside a directory. */
export function checkPlacement(graph: FsGraph, mode: StructureMode, parentId: string, kind: NodeKind): Result<null> {
  const atRoot = parentId === graph.rootId;
  if (mode === "single" && kind === "directory")
    return fail("STRUCTURE_RULE", "A single-level system has exactly one directory, so it can't contain another. Switch to the tree structure to nest folders.");
  if (mode === "two-level") {
    if (atRoot && kind === "file")
      return fail("STRUCTURE_RULE", "The master file directory lists users, not files. Open a user's directory first, then create the file there.");
    if (!atRoot && kind === "directory")
      return fail("STRUCTURE_RULE", "A two-level system stops at user directories, so a user can't have subfolders. Switch to the tree structure to nest folders.");
  }
  return ok(null);
}

export const SUPPORTS_LINKS: Record<StructureMode, boolean> = {
  single: false,
  "two-level": false,
  tree: false,
  graph: true,
};

/** Human label for a directory's role in the structure. */
export function roleOf(graph: FsGraph, mode: StructureMode, nodeId: string): string {
  const isRoot = nodeId === graph.rootId;
  if (graph.nodes[nodeId]?.kind === "file") return "File";
  if (mode === "single") return "The only directory";
  if (mode === "two-level") return isRoot ? "Master file directory (MFD)" : "User file directory (UFD)";
  if (isRoot) return "Root directory";
  const depth = locateNode(graph, nodeId).length;
  return depth === 1 ? "Directory" : "Subdirectory";
}

export function rootName(mode: StructureMode): string {
  if (mode === "single") return "directory";
  return mode === "two-level" ? "MFD" : "root";
}

export const nodeName = (graph: FsGraph, mode: StructureMode, nodeId: string, entryId?: string | null): string => {
  if (nodeId === graph.rootId) return rootName(mode);
  const preferred = entryId ? entryById(graph, entryId) : undefined;
  if (preferred?.childId === nodeId) return preferred.name;
  return graph.entries.find((entry) => entry.childId === nodeId)?.name ?? "unknown";
};
