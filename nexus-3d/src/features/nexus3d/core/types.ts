/** Filesystem data model. Nothing in /core imports React or Three.js. */

export type StructureMode = "single" | "two-level" | "tree" | "graph";

export const MODES: readonly StructureMode[] = ["single", "two-level", "tree", "graph"];

export type NodeKind = "directory" | "file";

/**
 * A file or directory object, like a UNIX inode. It deliberately has no name:
 * names live in directory entries, so one node can be listed in many places.
 */
export interface FsNode {
  readonly id: string;
  readonly kind: NodeKind;
  /** Bytes. Always 0 for directories; their size is computed. */
  readonly size: number;
  readonly createdAt: string;
}

/** A directed edge: "directory `parentId` lists `childId` under `name`". */
export interface DirEntry {
  readonly id: string;
  readonly parentId: string;
  readonly childId: string;
  readonly name: string;
}

/** Immutable filesystem. Every operation returns a new graph. */
export interface FsGraph {
  readonly rootId: string;
  readonly nodes: Readonly<Record<string, FsNode>>;
  readonly entries: readonly DirEntry[];
}

/** A location is the chain of entry ids walked from the root. Root is []. */
export type Location = readonly string[];

export type FsErrorCode =
  | "EMPTY_NAME"
  | "INVALID_NAME"
  | "DUPLICATE_NAME"
  | "NOT_FOUND"
  | "NOT_A_DIRECTORY"
  | "IS_A_DIRECTORY"
  | "NOT_EMPTY"
  | "STRUCTURE_RULE"
  | "INTO_ITSELF"
  | "CYCLE"
  | "ALREADY_LINKED"
  | "ROOT_PROTECTED"
  | "USAGE"
  | "UNKNOWN_COMMAND";

/** The path that a rejected link or move would have closed into a loop. */
export interface CycleEvidence {
  readonly fromId: string;
  readonly toId: string;
  readonly entryIds: readonly string[];
}

export interface FsError {
  readonly code: FsErrorCode;
  readonly message: string;
  readonly cycle?: CycleEvidence;
}

export type Result<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: FsError };

export const ok = <T>(value: T): Result<T> => ({ ok: true, value });

export const fail = (
  code: FsErrorCode,
  message: string,
  cycle?: CycleEvidence,
): { readonly ok: false; readonly error: FsError } => ({
  ok: false,
  error: { code, message, cycle },
});
