import { childEntries, entryById, getNode, locationNode, locationPath } from "./graph";
import { fail, ok } from "./types";
import type { DirEntry, FsGraph, Location, Result } from "./types";

/** One directory scanned while resolving a path: the cost of a lookup. */
export interface LookupStep {
  readonly directoryPath: string;
  readonly wanted: string;
  readonly examined: readonly string[];
  readonly found: boolean;
}

export interface Resolved {
  readonly location: Location;
  readonly nodeId: string;
  /** The last directory entry walked, or null at the root. */
  readonly entry: DirEntry | null;
  readonly steps: readonly LookupStep[];
}

/** Resolve an absolute or relative path by scanning one directory at a time. */
export function resolvePath(graph: FsGraph, cwd: Location, path: string): Result<Resolved> {
  const absolute = path.startsWith("/") || path.startsWith("~");
  let parts = path.replace(/^~/, "").split("/").filter((part) => part !== "" && part !== ".");
  // "/root/home" is accepted as another way to write "/home".
  if (absolute && parts[0] === "root" && !childEntries(graph, graph.rootId).some((entry) => entry.name === "root"))
    parts = parts.slice(1);

  const location: string[] = absolute ? [] : [...cwd];
  const steps: LookupStep[] = [];
  for (const part of parts) {
    if (part === "..") {
      location.pop();
      continue;
    }
    const here = locationNode(graph, location);
    const herePath = locationPath(graph, location);
    if (here.kind === "file")
      return fail("NOT_A_DIRECTORY", `"${herePath}" is a file, so there is nothing inside it called "${part}".`);
    const examined: string[] = [];
    let match: DirEntry | undefined;
    for (const entry of childEntries(graph, here.id)) {
      examined.push(entry.name);
      if (entry.name === part) {
        match = entry;
        break;
      }
    }
    steps.push({ directoryPath: herePath, wanted: part, examined, found: match !== undefined });
    if (!match) return fail("NOT_FOUND", `"${path}" doesn't exist. There is no entry called "${part}" in ${herePath}.`);
    location.push(match.id);
  }
  const last = location[location.length - 1];
  return ok({
    location,
    nodeId: locationNode(graph, location).id,
    entry: last === undefined ? null : (entryById(graph, last) ?? null),
    steps,
  });
}

export interface NewEntryTarget {
  readonly parentId: string;
  readonly parentPath: string;
  readonly name: string;
}

/** Split "a/b/new.txt" into an existing directory and the new name. */
export function resolveNewPath(graph: FsGraph, cwd: Location, path: string): Result<NewEntryTarget> {
  const trimmed = path.length > 1 ? path.replace(/\/+$/, "") : path;
  const slash = trimmed.lastIndexOf("/");
  const parentPath = slash < 0 ? "." : slash === 0 ? "/" : trimmed.slice(0, slash);
  const parent = resolvePath(graph, cwd, parentPath);
  if (!parent.ok) return parent;
  if (getNode(graph, parent.value.nodeId).kind !== "directory")
    return fail("NOT_A_DIRECTORY", `"${parentPath}" is a file. Only directories can contain other items.`);
  return ok({
    parentId: parent.value.nodeId,
    parentPath: locationPath(graph, parent.value.location),
    name: slash < 0 ? trimmed : trimmed.slice(slash + 1),
  });
}

export const joinPath = (dir: string, name: string): string => (dir === "/" ? `/${name}` : `${dir}/${name}`);
