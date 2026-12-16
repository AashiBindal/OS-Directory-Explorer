import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { complete, runCommand, tokenize } from "../../src/features/nexus3d/core/commands";
import type { CommandContext, CommandOutcome } from "../../src/features/nexus3d/core/commands";
import { DATASETS, HERO_GRAPHS } from "../../src/features/nexus3d/core/datasets";
import { allPaths, graphStats, parentEntries, topologicalLevels } from "../../src/features/nexus3d/core/graph";
import { layoutGraph } from "../../src/features/nexus3d/core/layout";
import { resolvePath } from "../../src/features/nexus3d/core/path";
import { MODES } from "../../src/features/nexus3d/core/types";
import type { FsErrorCode, StructureMode } from "../../src/features/nexus3d/core/types";

/** A tiny shell over the interpreter, applying each outcome like the store does. */
class Shell {
  context: CommandContext;
  constructor(mode: StructureMode, dataset = 0) {
    this.context = { mode, graph: DATASETS[mode][dataset].graph, cwd: [] };
  }
  run(line: string): CommandOutcome {
    const result = runCommand(this.context, line);
    if (!result.ok) throw new Error(`${line}: ${result.error.message}`);
    this.context = { ...this.context, graph: result.value.graph ?? this.context.graph, cwd: result.value.cwd ?? this.context.cwd };
    return result.value;
  }
  rejects(line: string, code: FsErrorCode): string {
    const before = this.context.graph;
    const result = runCommand(this.context, line);
    assert.equal(result.ok, false, `${line} should be rejected`);
    if (result.ok) return "";
    assert.equal(result.error.code, code, result.error.message);
    assert.equal(this.context.graph, before);
    return result.error.message;
  }
  idOf(path: string): string {
    const found = resolvePath(this.context.graph, [], path);
    assert.ok(found.ok, `${path} should exist`);
    return found.ok ? found.value.nodeId : "";
  }
  has(path: string): boolean {
    return resolvePath(this.context.graph, [], path).ok;
  }
}

describe("names", () => {
  it("rejects empty, reserved, invalid, long and duplicate names", () => {
    const shell = new Shell("single");
    shell.rejects('touch ""', "EMPTY_NAME");
    shell.rejects('touch "   "', "EMPTY_NAME");
    shell.rejects("touch a*b.txt", "INVALID_NAME");
    shell.rejects("touch a:b", "INVALID_NAME");
    shell.rejects("rename notes.txt ..", "INVALID_NAME");
    shell.rejects("rename notes.txt a/b", "INVALID_NAME");
    shell.rejects(`touch ${"x".repeat(65)}`, "INVALID_NAME");
    assert.match(shell.rejects("touch notes.txt", "DUPLICATE_NAME"), /notes-2\.txt/);
  });
  it("keeps quoted text together", () => assert.deepEqual(tokenize('touch "my file.txt" ""'), ["touch", "my file.txt", ""]));
});

describe("single-level", () => {
  it("creates, renames and deletes files, but never directories", () => {
    const shell = new Shell("single");
    shell.run("touch new.txt 4KB");
    shell.run("rename new.txt newer.txt");
    assert.ok(shell.has("/newer.txt"));
    shell.run("rm newer.txt");
    assert.ok(!shell.has("/newer.txt"));
    shell.rejects("mkdir docs", "STRUCTURE_RULE");
    shell.rejects("link notes.txt /", "STRUCTURE_RULE");
  });
});

describe("two-level", () => {
  it("separates users but stops at one level of directories", () => {
    const shell = new Shell("two-level");
    assert.notEqual(shell.idOf("/aashi/notes.txt"), shell.idOf("/rohan/notes.txt"));
    shell.run("mkdir priya");
    shell.run("touch /priya/notes.txt");
    shell.rejects("touch stray.txt", "STRUCTURE_RULE");
    shell.rejects("mkdir /aashi/work", "STRUCTURE_RULE");
    shell.rejects("move /aashi /rohan", "STRUCTURE_RULE");
    shell.rejects("move /aashi/notes.txt /rohan", "DUPLICATE_NAME");
    shell.rejects("mkdir aashi", "DUPLICATE_NAME");
  });
});

describe("tree", () => {
  it("navigates with absolute, relative and parent paths", () => {
    const shell = new Shell("tree");
    shell.run("cd home/aashi/projects");
    assert.deepEqual(shell.run("pwd").lines, ["/home/aashi/projects"]);
    shell.run("cd ../../rohan");
    assert.deepEqual(shell.run("pwd").lines, ["/home/rohan"]);
    shell.run("cd /root/documents");
    assert.deepEqual(shell.run("pwd").lines, ["/documents"]);
    shell.rejects("cd /nowhere", "NOT_FOUND");
    shell.rejects("cd notes.txt", "NOT_A_DIRECTORY");
    shell.rejects("cd notes.txt/deeper", "NOT_A_DIRECTORY");
  });
  it("moves and renames, and refuses to move a folder inside itself", () => {
    const shell = new Shell("tree");
    shell.run("move /downloads/image.png /home/aashi");
    assert.ok(shell.has("/home/aashi/image.png") && !shell.has("/downloads/image.png"));
    shell.run("move /home/aashi/image.png /documents/cover.png");
    assert.ok(shell.has("/documents/cover.png"));
    shell.rejects("move /home /home/aashi/projects", "INTO_ITSELF");
    shell.rejects("move /home /home", "INTO_ITSELF");
    shell.rejects("move /documents/notes.txt /home/rohan", "DUPLICATE_NAME");
    shell.rejects("move /home /documents/notes.txt", "DUPLICATE_NAME");
    shell.rejects("link /documents /home", "STRUCTURE_RULE");
  });
  it("asks before deleting a directory with contents", () => {
    const shell = new Shell("tree");
    shell.run("cd /home/aashi/projects");
    const asked = shell.run("rmdir /home");
    assert.ok(asked.confirm && !asked.graph);
    assert.ok(shell.has("/home/aashi"));
    shell.run(asked.confirm?.command ?? "");
    assert.ok(!shell.has("/home"));
    assert.deepEqual(shell.run("pwd").lines, ["/"]);
    shell.rejects("rmdir /", "ROOT_PROTECTED");
    shell.rejects("rm /documents", "IS_A_DIRECTORY");
    shell.rejects("rmdir /documents/notes.txt", "NOT_A_DIRECTORY");
  });
});

describe("graph", () => {
  it("shares one node through many references", () => {
    const shell = new Shell("graph");
    const id = shell.idOf("/aashi/os-project");
    assert.equal(shell.idOf("/rohan/shared-project"), id);
    assert.equal(shell.idOf("/rohan/shared-project/scheduler.c"), shell.idOf("/aashi/os-project/scheduler.c"));
    const nodes = Object.keys(shell.context.graph.nodes).length;
    shell.run("link /aashi/os-project /faculty");
    assert.equal(Object.keys(shell.context.graph.nodes).length, nodes);
    assert.equal(parentEntries(shell.context.graph, id).length, 3);
    assert.equal(allPaths(shell.context.graph, id).length, 3);
    shell.run("touch /faculty/os-project/feedback.txt");
    assert.ok(shell.has("/aashi/os-project/feedback.txt"));
  });
  it("rejects every link or move that would form a cycle", () => {
    const shell = new Shell("graph");
    assert.match(shell.rejects("link /aashi /aashi/os-project/results", "CYCLE"), /aashi → os-project → results → aashi/);
    shell.rejects("link /aashi /aashi", "CYCLE");
    shell.rejects("link /rohan /aashi/os-project", "CYCLE");
    shell.rejects("link / /aashi", "ROOT_PROTECTED");
    shell.rejects("move /aashi /rohan/shared-project", "INTO_ITSELF");
    shell.rejects("link /aashi/os-project /rohan", "ALREADY_LINKED");
  });
  it("deletes an item only when its last reference goes", () => {
    const shell = new Shell("graph");
    shell.run("rmdir /aashi/os-project");
    assert.ok(shell.has("/rohan/shared-project/scheduler.c"));
    shell.rejects("unlink /rohan/shared-project", "STRUCTURE_RULE");
    const asked = shell.run("rmdir /rohan/shared-project");
    shell.run(asked.confirm?.command ?? "");
    assert.ok(shell.has("/faculty/to-grade.docx"), "shared report survives through its other reference");
    shell.run("rm --all /faculty/textbook.pdf");
    assert.ok(!shell.has("/aashi/textbook.pdf") && !shell.has("/rohan/textbook.pdf"));
  });
  it("stays acyclic and connected through 4000 random operations", () => {
    const shell = new Shell("graph");
    let seed = 7;
    const random = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
    for (let i = 0; i < 4000; i++) {
      const { graph } = shell.context;
      const paths = Object.keys(graph.nodes).flatMap((id) => allPaths(graph, id, 4));
      const any = () => paths[random(paths.length)];
      const ops = [() => `mkdir "${any()}/d${i}"`, () => `touch "${any()}/f${i}"`, () => `link ${any()} ${any()}`, () => `link ${any()} ${any()}`, () => `move ${any()} ${any()}`, () => `rmdir -r ${any()}`, () => `rm ${any()}`];
      const pick = paths.length > 40 ? 5 + random(2) : random(ops.length);
      const result = runCommand(shell.context, ops[pick]());
      if (!result.ok || !result.value.graph) continue;
      const next = result.value.graph;
      assert.ok(topologicalLevels(next), "acyclic");
      for (const id of Object.keys(next.nodes)) if (id !== next.rootId) assert.ok(parentEntries(next, id).length > 0, "no orphans");
      for (const entry of next.entries) assert.ok(next.nodes[entry.childId] && next.nodes[entry.parentId], "no dangling entries");
      const names = next.entries.map((entry) => `${entry.parentId}/${entry.name}`);
      assert.equal(new Set(names).size, names.length, "unique names");
      shell.context = { ...shell.context, graph: next, cwd: [] };
    }
  });
});

describe("search, completion and layout", () => {
  it("finds by text and by wildcard", () => {
    const shell = new Shell("tree");
    assert.equal(shell.run("search notes").highlightIds?.length, 2);
    assert.equal(shell.run("search *.c").highlightIds?.length, 1);
    assert.equal(shell.run("search zzz").highlightIds?.length, 0);
  });
  it("completes commands and paths", () => {
    const { context } = new Shell("tree");
    assert.equal(complete(context, "mkd").line, "mkdir ");
    assert.equal(complete(context, "cd ho").line, "cd home/");
    assert.equal(complete(context, "cd /home/a").line, "cd /home/aashi/");
  });
  it("lays out every dataset with all arrows pointing down and no overlap", () => {
    for (const mode of MODES)
      for (const graph of [...DATASETS[mode].map((set) => set.graph), HERO_GRAPHS[mode]]) {
        assert.ok(graphStats(graph).acyclic);
        const { placements, entries } = layoutGraph(graph, mode);
        assert.equal(placements.size, Object.keys(graph.nodes).length);
        for (const entry of entries) assert.ok((placements.get(entry.parentId)?.level ?? 0) < (placements.get(entry.childId)?.level ?? 0));
        const spots = [...placements.values()];
        for (const a of spots) for (const b of spots) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) > 1.6, `${mode} overlap`);
      }
  });
});
