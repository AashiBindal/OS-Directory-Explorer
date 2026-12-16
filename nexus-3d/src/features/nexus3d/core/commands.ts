import { extensionOf, formatBytes, formatDate, parseSize, plural } from "./format";
import { allPaths, childEntries, getNode, isShared, locateNode, locationNode, locationPath, parentEntries, repairLocation, sizeOf } from "./graph";
import { createNode, linkNode, moveEntry, removeEntry, renameEntry, wouldDestroyContents } from "./operations";
import type { Change } from "./operations";
import { resolveNewPath, resolvePath } from "./path";
import type { Resolved } from "./path";
import { nodeName, rootName } from "./rules";
import { fail, MODES, ok } from "./types";
import type { DirEntry, FsError, FsGraph, Location, Result, StructureMode } from "./types";

/**
 * The command interpreter. It is pure: it reads one filesystem and describes
 * what should change. The terminal and every button in the interface use it.
 */

export interface CommandContext {
  readonly graph: FsGraph;
  readonly mode: StructureMode;
  readonly cwd: Location;
}

/** Requests that only the state store can carry out. */
export type Effect =
  | { readonly type: "clear" | "undo" | "redo" | "reset" | "history" }
  | { readonly type: "mode"; readonly mode: StructureMode };

export interface CommandOutcome {
  readonly lines: readonly string[];
  /** Present when the filesystem changed; recorded as one undoable step. */
  readonly graph?: FsGraph;
  readonly cwd?: Location;
  readonly selectId?: string;
  readonly selectEntryId?: string | null;
  readonly highlightIds?: readonly string[];
  readonly effect?: Effect;
  /** The command needs a yes before running again as `command`. */
  readonly confirm?: { readonly message: string; readonly command: string };
}

export interface CommandHelp {
  readonly name: string;
  readonly usage: string;
  readonly summary: string;
}

export const COMMANDS: readonly CommandHelp[] = [
  { name: "ls", usage: "ls [-l] [path]", summary: "List a directory" },
  { name: "cd", usage: "cd <path>", summary: "Go to a directory (.. is the parent)" },
  { name: "pwd", usage: "pwd", summary: "Show the current path" },
  { name: "mkdir", usage: "mkdir <path>", summary: "Create a directory" },
  { name: "touch", usage: "touch <path> [size]", summary: "Create a file, such as touch a.txt 4KB" },
  { name: "rename", usage: "rename <path> <new-name>", summary: "Rename a file or directory" },
  { name: "move", usage: "move <path> <directory>", summary: "Move a file or directory" },
  { name: "rm", usage: "rm [--all] <path>", summary: "Delete a file (--all removes every link)" },
  { name: "rmdir", usage: "rmdir [-r] <path>", summary: "Delete a directory (-r includes contents)" },
  { name: "link", usage: "link <path> <directory>", summary: "Add a shared reference (graph only)" },
  { name: "unlink", usage: "unlink <path>", summary: "Remove one reference (graph only)" },
  { name: "search", usage: "search <text>", summary: "Find items by name; * and ? match any text" },
  { name: "info", usage: "info <path>", summary: "Show an item's properties and paths" },
  { name: "tree", usage: "tree [path]", summary: "Draw the structure as text" },
  { name: "mode", usage: "mode <single|two-level|tree|graph>", summary: "Switch structure" },
  { name: "undo", usage: "undo", summary: "Undo the last change" },
  { name: "redo", usage: "redo", summary: "Redo the last undone change" },
  { name: "history", usage: "history", summary: "List recent operations" },
  { name: "reset", usage: "reset", summary: "Restore the example data" },
  { name: "clear", usage: "clear", summary: "Clear the terminal" },
  { name: "help", usage: "help", summary: "Show this list" },
];

const ALIASES: Record<string, string> = { mv: "move", ln: "link", ren: "rename", find: "search", stat: "info", del: "rm", dir: "ls", cls: "clear", useradd: "mkdir", userdel: "rmdir" };

/** Split on spaces, keeping quoted text (including "") together. */
export function tokenize(line: string): string[] {
  const tokens: string[] = [];
  const pattern = /((?:[^\s"']+|"[^"]*"|'[^']*')+)/g;
  for (const match of line.matchAll(pattern)) tokens.push(match[1].replace(/"([^"]*)"|'([^']*)'/g, (_, a, b) => a ?? b ?? ""));
  return tokens;
}

const usage = (name: string): { ok: false; error: FsError } =>
  fail("USAGE", `Something is missing. Usage: ${COMMANDS.find((command) => command.name === name)?.usage ?? name}`);

const say = (...lines: string[]): Result<CommandOutcome> => ok({ lines });

const changed = (line: string, change: Change): Result<CommandOutcome> =>
  ok({ lines: [line], graph: change.graph, selectId: change.nodeId, selectEntryId: change.entryId });

export function runCommand(context: CommandContext, line: string): Result<CommandOutcome> {
  const [typed = "", ...args] = tokenize(line);
  const lower = typed.toLowerCase();
  const handler = HANDLERS[ALIASES[lower] ?? lower];
  if (!handler) return fail("UNKNOWN_COMMAND", `"${typed}" isn't a command. Type help to see the list.`);
  return handler(context, args, line);
}

type Handler = (context: CommandContext, args: readonly string[], line: string) => Result<CommandOutcome>;

const flagged = (args: readonly string[], ...flags: string[]) => ({
  flag: args.some((arg) => flags.includes(arg)),
  rest: args.filter((arg) => !flags.includes(arg)),
});

/** Resolve a path to something other than the root. */
function resolveEntry({ graph, cwd, mode }: CommandContext, path: string, action: string): Result<Resolved & { entry: DirEntry }> {
  const found = resolvePath(graph, cwd, path);
  if (!found.ok) return found;
  const { entry } = found.value;
  if (!entry) return fail("ROOT_PROTECTED", `The ${rootName(mode)} can't be ${action}. Everything else is stored below it.`);
  return ok({ ...found.value, entry });
}

/** Interpret a destination: an existing directory, or a new name inside one. */
function destination(context: CommandContext, path: string, currentName: string): Result<{ parentId: string; name: string }> {
  const existing = resolvePath(context.graph, context.cwd, path);
  if (existing.ok) {
    const node = getNode(context.graph, existing.value.nodeId);
    if (node.kind === "directory") return ok({ parentId: node.id, name: currentName });
    const entry = existing.value.entry as DirEntry;
    return ok({ parentId: entry.parentId, name: entry.name });
  }
  if (existing.error.code !== "NOT_FOUND") return existing;
  const fresh = resolveNewPath(context.graph, context.cwd, path);
  if (!fresh.ok) return existing;
  return ok({ parentId: fresh.value.parentId, name: fresh.value.name });
}

const create =
  (kind: "file" | "directory"): Handler =>
  ({ graph, cwd, mode }, args) => {
    const name = kind === "file" ? "touch" : "mkdir";
    if (args.length === 0) return usage(name);
    const size = kind === "file" && args.length === 2 ? parseSize(args[1]) : 0;
    if (size === null) return fail("USAGE", `"${args[1]}" isn't a size. Write it like 512B, 24KB or 3MB. Put quotes around names that contain spaces.`);
    if (args.length > (kind === "file" ? 2 : 1)) return fail("USAGE", `${name} takes one path. Put quotes around names that contain spaces.`);
    const target = resolveNewPath(graph, cwd, args[0]);
    if (!target.ok) return target;
    const result = createNode(graph, mode, target.value.parentId, kind, target.value.name, size);
    if (!result.ok) return result;
    const what = kind === "file" ? `file "${target.value.name.trim()}" (${formatBytes(size)})` : mode === "two-level" ? `user directory "${target.value.name.trim()}"` : `directory "${target.value.name.trim()}"`;
    return changed(`Created ${what} in ${target.value.parentPath}`, result.value);
  };

const HANDLERS: Record<string, Handler> = {
  help: () => {
    const width = Math.max(...COMMANDS.map((command) => command.usage.length));
    return say(...COMMANDS.map((command) => `${command.usage.padEnd(width + 2)}${command.summary}`));
  },

  pwd: ({ graph, cwd }) => say(locationPath(graph, cwd)),

  ls: ({ graph, cwd }, args) => {
    const { flag: long, rest } = flagged(args, "-l", "-la", "-al");
    const found = resolvePath(graph, cwd, rest[0] ?? ".");
    if (!found.ok) return found;
    const node = getNode(graph, found.value.nodeId);
    const list = node.kind === "file" && found.value.entry ? [found.value.entry] : childEntries(graph, node.id);
    if (list.length === 0) return say(`${locationPath(graph, found.value.location)} is empty.`);
    const label = (entry: DirEntry) => entry.name + (getNode(graph, entry.childId).kind === "directory" ? "/" : "");
    if (!long) return ok({ lines: [list.map(label).join("   ")], selectId: node.id, selectEntryId: found.value.entry?.id ?? null });
    return ok({
      lines: [
        "type  links        size  created             name",
        ...list.map((entry) => {
          const child = getNode(graph, entry.childId);
          return [
            (child.kind === "directory" ? "dir" : "file").padEnd(4),
            String(parentEntries(graph, child.id).length).padStart(5),
            formatBytes(sizeOf(graph, child.id)).padStart(10),
            formatDate(child.createdAt).padEnd(18),
            label(entry),
          ].join("  ");
        }),
      ],
      selectId: node.id,
      selectEntryId: found.value.entry?.id ?? null,
    });
  },

  cd: ({ graph, cwd }, args) => {
    const found = resolvePath(graph, cwd, args[0] ?? "/");
    if (!found.ok) return found;
    const path = locationPath(graph, found.value.location);
    if (getNode(graph, found.value.nodeId).kind === "file") return fail("NOT_A_DIRECTORY", `"${path}" is a file. cd only opens directories.`);
    return ok({ lines: [`Now in ${path}`], cwd: found.value.location, selectId: found.value.nodeId, selectEntryId: found.value.entry?.id ?? null });
  },

  mkdir: create("directory"),
  touch: create("file"),

  rename: (context, args) => {
    if (args.length < 2) return usage("rename");
    if (args.length > 2) return fail("USAGE", "rename takes a path and one new name. Put quotes around names that contain spaces.");
    const source = resolveEntry(context, args[0], "renamed");
    if (!source.ok) return source;
    const result = renameEntry(context.graph, context.mode, source.value.entry, args[1]);
    return result.ok ? changed(`Renamed "${source.value.entry.name}" to "${args[1].trim()}"`, result.value) : result;
  },

  move: (context, args) => {
    if (args.length !== 2) return usage("move");
    const source = resolveEntry(context, args[0], "moved");
    if (!source.ok) return source;
    const target = destination(context, args[1], source.value.entry.name);
    if (!target.ok) return target;
    const result = moveEntry(context.graph, context.mode, source.value.entry, target.value.parentId, target.value.name);
    if (!result.ok) return result;
    return changed(`Moved "${source.value.entry.name}" to ${locationPath(result.value.graph, locateNode(result.value.graph, target.value.parentId))}`, result.value);
  },

  rm: (context, args) => {
    const { flag: everywhere, rest } = flagged(args, "--all");
    if (rest.length !== 1) return usage("rm");
    const source = resolveEntry(context, rest[0], "deleted");
    if (!source.ok) return source;
    const { entry } = source.value;
    if (getNode(context.graph, entry.childId).kind === "directory")
      return fail("IS_A_DIRECTORY", `"${entry.name}" is a directory. Use rmdir to delete directories.`);
    return remove(context, entry, everywhere);
  },

  rmdir: (context, args) => {
    const { flag: recursive, rest } = flagged(args, "-r", "--recursive");
    if (rest.length !== 1) return usage("rmdir");
    const source = resolveEntry(context, rest[0], "deleted");
    if (!source.ok) return source;
    const { entry, location } = source.value;
    if (getNode(context.graph, entry.childId).kind === "file")
      return fail("NOT_A_DIRECTORY", `"${entry.name}" is a file. Use rm to delete files.`);
    if (!recursive && wouldDestroyContents(context.graph, entry)) {
      const lost = removeEntry(context.graph, entry).destroyed - 1;
      const items = childEntries(context.graph, entry.childId).length;
      const message =
        lost === items || lost === 0
          ? `"${entry.name}" is not empty. Delete it and the ${plural(items, "item")} inside?`
          : `"${entry.name}" is not empty. Delete it? ${plural(lost, "item")} below it will be deleted too.`;
      return ok({ lines: [message], confirm: { message, command: `rmdir -r "${locationPath(context.graph, location)}"` } });
    }
    return remove(context, entry, false);
  },

  link: (context, args) => {
    if (args.length !== 2) return usage("link");
    const source = resolvePath(context.graph, context.cwd, args[0]);
    if (!source.ok) return source;
    const name = source.value.entry?.name ?? rootName(context.mode);
    const target = destination(context, args[1], name);
    if (!target.ok) return target;
    const result = linkNode(context.graph, context.mode, source.value.nodeId, target.value.parentId, target.value.name);
    if (!result.ok) return result;
    const count = parentEntries(result.value.graph, source.value.nodeId).length;
    return changed(`Linked "${name}" into ${nodeName(context.graph, context.mode, target.value.parentId)}. It now has ${plural(count, "reference")} and still one copy.`, result.value);
  },

  unlink: (context, args) => {
    if (args.length !== 1) return usage("unlink");
    if (context.mode !== "graph") return fail("STRUCTURE_RULE", "Only the acyclic graph has links to remove. Use rm or rmdir here.");
    const source = resolveEntry(context, args[0], "unlinked");
    if (!source.ok) return source;
    const { entry } = source.value;
    if (!isShared(context.graph, entry.childId))
      return fail("STRUCTURE_RULE", `This is the only reference to "${entry.name}". Removing it would delete the item, so use rm or rmdir if you mean that.`);
    return remove(context, entry, false);
  },

  search: ({ graph, mode }, args) => {
    const query = args.join(" ").trim();
    if (!query) return usage("search");
    const matches = searchNodes(graph, query);
    if (matches.length === 0) return ok({ lines: [`Nothing matches "${query}".`], highlightIds: [] });
    return ok({
      lines: [
        `${plural(matches.length, "item")} found after checking ${plural(graph.entries.length, "entry", "entries")}`,
        ...matches.flatMap((id) => allPaths(graph, id).map((path, i) => `${i === 0 ? "" : "  also "}${path}${getNode(graph, id).kind === "directory" ? "/" : ""}`)),
      ],
      highlightIds: matches,
      selectId: matches[0],
      selectEntryId: nodeEntry(graph, mode, matches[0]),
    });
  },

  info: ({ graph, cwd, mode }, args) => {
    const found = resolvePath(graph, cwd, args[0] ?? ".");
    if (!found.ok) return found;
    const node = getNode(graph, found.value.nodeId);
    const name = found.value.entry?.name ?? rootName(mode);
    const type = node.kind === "directory" ? "directory" : extensionOf(name) ? `${extensionOf(name).toUpperCase()} file` : "file";
    const paths = allPaths(graph, node.id);
    return ok({
      lines: [`name      ${name}`, `type      ${type}`, `size      ${formatBytes(sizeOf(graph, node.id))}`, `created   ${formatDate(node.createdAt)}`, `node id   ${node.id}`, ...paths.map((path, i) => `${i === 0 ? "path      " : "also at   "}${path}`)],
      selectId: node.id,
      selectEntryId: found.value.entry?.id ?? null,
    });
  },

  tree: ({ graph, cwd }, args) => {
    const found = resolvePath(graph, cwd, args[0] ?? "/");
    if (!found.ok) return found;
    const lines = [locationPath(graph, found.value.location)];
    const walk = (id: string, indent: string) => {
      const list = childEntries(graph, id);
      list.forEach((entry, i) => {
        const last = i === list.length - 1;
        const directory = getNode(graph, entry.childId).kind === "directory";
        lines.push(`${indent}${last ? "└─ " : "├─ "}${entry.name}${directory ? "/" : ""}${isShared(graph, entry.childId) ? "  (shared)" : ""}`);
        walk(entry.childId, indent + (last ? "   " : "│  "));
      });
    };
    walk(found.value.nodeId, "");
    return say(...lines);
  },

  mode: (_, args) => {
    const wanted = args[0]?.toLowerCase();
    const mode = MODES.find((item) => item === wanted) ?? { two: "two-level" as const, dag: "graph" as const }[wanted ?? ""];
    return mode ? ok({ lines: [], effect: { type: "mode", mode } }) : fail("USAGE", "Choose a structure: mode single, mode two-level, mode tree or mode graph.");
  },

  undo: () => ok({ lines: [], effect: { type: "undo" } }),
  redo: () => ok({ lines: [], effect: { type: "redo" } }),
  reset: () => ok({ lines: [], effect: { type: "reset" } }),
  history: () => ok({ lines: [], effect: { type: "history" } }),
  clear: () => ok({ lines: [], effect: { type: "clear" } }),
};

function remove({ graph, cwd }: CommandContext, entry: DirEntry, everywhere: boolean): Result<CommandOutcome> {
  const result = removeEntry(graph, entry, everywhere);
  const left = result.graph.nodes[entry.childId] ? parentEntries(result.graph, entry.childId).length : 0;
  const line =
    left > 0
      ? `Removed this reference to "${entry.name}". The item still exists with ${plural(left, "reference")}.`
      : result.destroyed > 1
        ? `Deleted "${entry.name}" and ${plural(result.destroyed - 1, "item")} inside it`
        : `Deleted "${entry.name}"`;
  const nextCwd = repairLocation(result.graph, cwd);
  return ok({
    lines: nextCwd === cwd ? [line] : [line, `You were inside it, so you are now in ${locationPath(result.graph, nextCwd)}`],
    graph: result.graph,
    cwd: nextCwd,
    selectId: left > 0 ? entry.childId : entry.parentId in result.graph.nodes ? entry.parentId : result.graph.rootId,
    selectEntryId: null,
  });
}

const nodeEntry = (graph: FsGraph, mode: StructureMode, id: string): string | null => {
  const location = locateNode(graph, id);
  return location[location.length - 1] ?? null;
};

/** Ids of items whose name contains the query, or matches its * and ? pattern. */
export function searchNodes(graph: FsGraph, query: string): string[] {
  const text = query.trim().toLowerCase();
  if (!text) return [];
  const wildcard = /[*?]/.test(text);
  const pattern = new RegExp(
    `^${text.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".")}$`,
  );
  const ids = new Set<string>();
  for (const entry of graph.entries) {
    const name = entry.name.toLowerCase();
    if (wildcard ? pattern.test(name) : name.includes(text)) ids.add(entry.childId);
  }
  return [...ids];
}

/** Tab completion for the last word of a command line. */
export function complete(context: CommandContext, line: string): { line: string; options: string[] } {
  if (!line.includes(" ")) {
    const options = COMMANDS.map((command) => command.name).filter((name) => name.startsWith(line.toLowerCase()));
    return { line: options.length === 1 ? `${options[0]} ` : line, options };
  }
  const start = line.lastIndexOf(" ") + 1;
  const word = line.slice(start);
  const slash = word.lastIndexOf("/");
  const base = word.slice(slash + 1);
  const dir = resolvePath(context.graph, context.cwd, slash < 0 ? "." : word.slice(0, slash + 1));
  if (!dir.ok) return { line, options: [] };
  const matches = childEntries(context.graph, locationNode(context.graph, dir.value.location).id).filter((entry) => entry.name.startsWith(base));
  const options = matches.map((entry) => entry.name + (getNode(context.graph, entry.childId).kind === "directory" ? "/" : ""));
  if (options.length === 0) return { line, options };
  let shared = options[0];
  for (const option of options) while (!option.startsWith(shared)) shared = shared.slice(0, -1);
  return { line: line.slice(0, start) + word.slice(0, slash + 1) + shared, options };
}
