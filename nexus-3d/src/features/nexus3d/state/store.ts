import { runCommand } from "../core/commands";
import type { CommandOutcome } from "../core/commands";
import { DATASETS } from "../core/datasets";
import { locateNode, locationPath, repairLocation } from "../core/graph";
import { MODES } from "../core/types";
import type { CycleEvidence, FsGraph, Location, StructureMode } from "../core/types";

export type View = "home" | "workspace" | "search" | "history" | "learn";
export type Theme = "dark" | "light";
export type CommandSource = "terminal" | "interface";

interface Snapshot {
  readonly datasetId: string;
  readonly graph: FsGraph;
  readonly cwd: Location;
  readonly operationId: number;
}

/** Everything that belongs to one structure. Each mode keeps its own. */
export interface Simulation {
  readonly datasetId: string;
  readonly graph: FsGraph;
  readonly cwd: Location;
  readonly collapsed: readonly string[];
  readonly selectedId: string;
  /** Which reference was used to reach the selection, for shared items. */
  readonly selectedEntryId: string | null;
  readonly past: readonly Snapshot[];
  readonly future: readonly Snapshot[];
}

export interface Operation {
  readonly id: number;
  readonly time: string;
  readonly mode: StructureMode;
  readonly command: string;
  readonly message: string;
  readonly status: "done" | "rejected" | "undone";
}

export interface TerminalLine {
  readonly id: number;
  readonly kind: "input" | "output" | "success" | "error" | "question";
  readonly text: string;
  readonly prompt?: string;
}

export interface Notice {
  readonly id: number;
  readonly tone: "success" | "error";
  readonly message: string;
}

export interface PendingConfirm {
  readonly message: string;
  readonly command: string;
  readonly source: CommandSource;
}

export interface NexusState {
  readonly view: View;
  readonly mode: StructureMode;
  readonly theme: Theme;
  readonly sims: Readonly<Record<StructureMode, Simulation>>;
  readonly operations: readonly Operation[];
  readonly terminal: readonly TerminalLine[];
  readonly notice: Notice | null;
  readonly pending: PendingConfirm | null;
  readonly highlight: readonly string[] | null;
  readonly cycle: CycleEvidence | null;
}

const STORAGE_KEY = "nexus3d:v1";
const UNDO_LIMIT = 60;
const LOG_LIMIT = 250;

export const datasetOf = (mode: StructureMode, id: string) => DATASETS[mode].find((set) => set.id === id) ?? DATASETS[mode][0];

function freshSimulation(mode: StructureMode, datasetId = DATASETS[mode][0].id): Simulation {
  const { id, graph } = datasetOf(mode, datasetId);
  return { datasetId: id, graph, cwd: [], collapsed: [], selectedId: graph.rootId, selectedEntryId: null, past: [], future: [] };
}

const initialState = (): NexusState => ({
  view: "home",
  mode: "tree",
  theme: "dark",
  sims: { single: freshSimulation("single"), "two-level": freshSimulation("two-level"), tree: freshSimulation("tree"), graph: freshSimulation("graph") },
  operations: [],
  terminal: [{ id: 0, kind: "output", text: "Type help to see the commands. Tab completes names, and the up arrow recalls earlier commands." }],
  notice: null,
  pending: null,
  highlight: null,
  cycle: null,
});

export class NexusStore {
  private state = initialState();
  private readonly listeners = new Set<() => void>();
  private nextId = 1;
  private saveTimer: ReturnType<typeof setTimeout> | undefined;

  getState = (): NexusState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private set(patch: Partial<NexusState>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener();
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(this.save, 250);
  }

  private setSim(patch: Partial<Simulation>, rest: Partial<NexusState> = {}, mode = this.state.mode): void {
    this.set({ ...rest, sims: { ...this.state.sims, [mode]: { ...this.state.sims[mode], ...patch } } });
  }

  get sim(): Simulation {
    return this.state.sims[this.state.mode];
  }

  // Navigation ---------------------------------------------------------------

  setView = (view: View): void => this.set({ view });

  setMode = (mode: StructureMode, view: View = "workspace"): void => {
    if (mode === this.state.mode && view === this.state.view) return;
    this.set({ mode, view, highlight: null, cycle: null, pending: null });
  };

  toggleTheme = (): void => this.set({ theme: this.state.theme === "dark" ? "light" : "dark" });

  // Selection and display ------------------------------------------------------

  select = (nodeId: string, entryId?: string | null): void => {
    const { graph } = this.sim;
    const location = entryId === undefined ? locateNode(graph, nodeId) : null;
    this.setSim({ selectedId: nodeId, selectedEntryId: entryId ?? location?.[location.length - 1] ?? null }, { cycle: null });
  };

  toggleCollapsed = (nodeId: string): void => {
    const { collapsed } = this.sim;
    this.setSim({ collapsed: collapsed.includes(nodeId) ? collapsed.filter((id) => id !== nodeId) : [...collapsed, nodeId] });
  };

  expandAll = (): void => this.setSim({ collapsed: [] });

  collapseAll = (): void => {
    const { graph } = this.sim;
    const collapsed = Object.values(graph.nodes).filter((node) => node.kind === "directory" && node.id !== graph.rootId).map((node) => node.id);
    this.setSim({ collapsed });
  };

  clearHighlight = (): void => this.set({ highlight: null, cycle: null });
  dismissNotice = (): void => this.set({ notice: null });

  /** Open an item found in search: switch structure, reveal it and select it. */
  reveal = (mode: StructureMode, nodeId: string): void => {
    const sim = this.state.sims[mode];
    const location = locateNode(sim.graph, nodeId);
    this.setSim(
      { selectedId: nodeId, selectedEntryId: location[location.length - 1] ?? null, collapsed: expandTo(sim.graph, sim.collapsed, nodeId) },
      { mode, view: "workspace", highlight: [nodeId], cycle: null, pending: null },
      mode,
    );
  };

  // Commands -------------------------------------------------------------------

  /** Run a command line. Buttons call this too, so both behave identically. */
  execute = (line: string, source: CommandSource = "terminal"): void => {
    const text = line.trim();
    if (text === "") return;
    const prompt = this.prompt();
    const { pending } = this.state;
    if (pending && source === "terminal") {
      this.print({ kind: "input", text, prompt: "delete? (y/n)" });
      this.answer(/^y(es)?$/i.test(text));
      return;
    }
    this.print({ kind: "input", text, prompt });
    this.run(text, source);
  };

  /** Answer the question raised by a non-empty directory. */
  answer = (yes: boolean): void => {
    const { pending } = this.state;
    if (!pending) return;
    this.set({ pending: null });
    if (yes) this.run(pending.command, pending.source);
    else this.print({ kind: "output", text: "Nothing was deleted." });
  };

  prompt = (): string => `${this.state.mode}:${locationPath(this.sim.graph, this.sim.cwd)}$`;

  private run(line: string, source: CommandSource): void {
    const { mode } = this.state;
    const sim = this.sim;
    const result = runCommand({ graph: sim.graph, mode, cwd: sim.cwd }, line);
    if (!result.ok) {
      const { message, cycle } = result.error;
      this.print({ kind: "error", text: message });
      this.log(line, message, "rejected");
      if (cycle) {
        const collapsed = [cycle.fromId, cycle.toId].reduce((list, id) => expandTo(sim.graph, list, id), sim.collapsed);
        this.setSim({ collapsed }, { cycle, highlight: null });
      }
      if (source === "interface") this.notify("error", message);
      return;
    }
    this.apply(result.value, line, source);
  }

  private apply(outcome: CommandOutcome, line: string, source: CommandSource): void {
    const sim = this.sim;
    if (outcome.effect) {
      this.applyEffect(outcome.effect, source);
      return;
    }
    if (outcome.confirm) {
      this.print({ kind: "question", text: source === "terminal" ? `${outcome.confirm.message} Type y or n.` : outcome.confirm.message });
      this.set({ pending: { ...outcome.confirm, source } });
      return;
    }
    const graph = outcome.graph ?? sim.graph;
    const selectedId = outcome.selectId ?? sim.selectedId;
    const location = locateNode(graph, selectedId);
    const steps = outcome.graph
      ? { past: [...sim.past, { datasetId: sim.datasetId, graph: sim.graph, cwd: sim.cwd, operationId: this.log(line, outcome.lines[0] ?? line, "done") }].slice(-UNDO_LIMIT), future: [] }
      : {};
    const patch: Partial<Simulation> = {
      ...steps,
      graph,
      cwd: repairLocation(graph, outcome.cwd ?? sim.cwd),
      collapsed: expandTo(graph, sim.collapsed, selectedId, outcome.cwd !== undefined && !outcome.graph),
      selectedId,
      selectedEntryId: outcome.selectEntryId ?? location[location.length - 1] ?? null,
    };
    const tone = outcome.graph ? "success" : "output";
    this.setSim(patch, { cycle: null, highlight: outcome.highlightIds ?? (outcome.graph ? null : this.state.highlight) });
    for (const text of outcome.lines) this.print({ kind: tone, text });
    if (source === "interface" && outcome.graph) this.notify("success", outcome.lines[0]);
  }

  private applyEffect(effect: NonNullable<CommandOutcome["effect"]>, source: CommandSource): void {
    switch (effect.type) {
      case "clear":
        this.set({ terminal: [] });
        return;
      case "undo":
        this.step("undo", source);
        return;
      case "redo":
        this.step("redo", source);
        return;
      case "reset":
        this.loadDataset(this.sim.datasetId, source);
        return;
      case "mode":
        this.setMode(effect.mode, this.state.view);
        this.print({ kind: "success", text: `Switched to the ${MODE_LABELS[effect.mode].toLowerCase()} structure` });
        return;
      case "history": {
        const recent = this.state.operations.slice(-15);
        if (recent.length === 0) this.print({ kind: "output", text: "No operations yet." });
        for (const item of recent) this.print({ kind: "output", text: `${item.status.padEnd(9)} ${item.mode.padEnd(10)} ${item.command}` });
      }
    }
  }

  // History --------------------------------------------------------------------

  private step(direction: "undo" | "redo", source: CommandSource): void {
    const sim = this.sim;
    const from = direction === "undo" ? sim.past : sim.future;
    const target = from[from.length - 1];
    if (!target) {
      const message = `There is nothing to ${direction} in this structure.`;
      this.print({ kind: "error", text: message });
      if (source === "interface") this.notify("error", message);
      return;
    }
    const current: Snapshot = { datasetId: sim.datasetId, graph: sim.graph, cwd: sim.cwd, operationId: target.operationId };
    const operation = this.state.operations.find((item) => item.id === target.operationId);
    const selectedId = target.graph.nodes[sim.selectedId] ? sim.selectedId : target.graph.rootId;
    const location = locateNode(target.graph, selectedId);
    this.setSim(
      {
        datasetId: target.datasetId,
        graph: target.graph,
        cwd: target.cwd,
        collapsed: sim.collapsed.filter((id) => target.graph.nodes[id]),
        selectedId,
        selectedEntryId: location[location.length - 1] ?? null,
        past: direction === "undo" ? sim.past.slice(0, -1) : [...sim.past, current],
        future: direction === "undo" ? [...sim.future, current] : sim.future.slice(0, -1),
      },
      {
        cycle: null,
        highlight: null,
        operations: this.state.operations.map((item) =>
          item.id === target.operationId ? { ...item, status: direction === "undo" ? ("undone" as const) : ("done" as const) } : item,
        ),
      },
    );
    const message = `${direction === "undo" ? "Undid" : "Redid"}: ${operation?.message ?? "the last change"}`;
    this.print({ kind: "success", text: message });
    if (source === "interface") this.notify("success", message);
  }

  /** Load example data. This is an ordinary change, so it can be undone. */
  loadDataset = (datasetId: string, source: CommandSource = "interface"): void => {
    const { mode } = this.state;
    const sim = this.sim;
    const isReset = datasetId === sim.datasetId;
    const next = freshSimulation(mode, datasetId);
    const message = isReset ? `Reset to "${datasetOf(mode, datasetId).label}"` : `Loaded "${datasetOf(mode, datasetId).label}"`;
    const operationId = this.log(isReset ? "reset" : `load ${datasetId}`, message, "done");
    this.setSim({ ...next, past: [...sim.past, { datasetId: sim.datasetId, graph: sim.graph, cwd: sim.cwd, operationId }].slice(-UNDO_LIMIT) }, { highlight: null, cycle: null, pending: null });
    this.print({ kind: "success", text: message });
    if (source === "interface") this.notify("success", message);
  };

  clearOperations = (): void => this.set({ operations: [] });

  // Output ---------------------------------------------------------------------

  private print(line: Omit<TerminalLine, "id">): void {
    this.set({ terminal: [...this.state.terminal, { ...line, id: this.nextId++ }].slice(-LOG_LIMIT) });
  }

  private notify(tone: Notice["tone"], message: string): void {
    this.set({ notice: { id: this.nextId++, tone, message } });
  }

  private log(command: string, message: string, status: Operation["status"]): number {
    const id = this.nextId++;
    const operation: Operation = { id, time: new Date().toISOString(), mode: this.state.mode, command, message, status };
    this.set({ operations: [...this.state.operations, operation].slice(-LOG_LIMIT) });
    return id;
  }

  // Persistence ----------------------------------------------------------------

  private save = (): void => {
    const { mode, theme, sims, operations } = this.state;
    const compact = Object.fromEntries(MODES.map((key) => [key, { ...sims[key], past: [], future: [] }]));
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ mode, theme, sims: compact, operations }));
    } catch {
      // Storage can be full or blocked. The simulation still works in memory.
    }
  };

  /** Restore the last session. Anything unreadable falls back to the examples. */
  restore = (): void => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as Partial<Pick<NexusState, "mode" | "theme" | "sims" | "operations">>;
      const sims = { ...this.state.sims };
      for (const mode of MODES) {
        const sim = saved.sims?.[mode];
        if (sim && sim.graph.nodes[sim.graph.rootId] && sim.graph.entries.every((entry) => sim.graph.nodes[entry.parentId] && sim.graph.nodes[entry.childId]))
          sims[mode] = { ...freshSimulation(mode), ...sim, past: [], future: [] };
      }
      const operations = Array.isArray(saved.operations) ? saved.operations : [];
      this.nextId = Math.max(this.nextId, ...operations.map((item) => item.id + 1));
      this.set({ sims, operations, mode: MODES.find((mode) => mode === saved.mode) ?? "tree", theme: saved.theme === "light" ? "light" : "dark" });
    } catch {
      // Ignore damaged data and keep the examples.
    }
  };
}

/** Uncollapse every folder on the way to a node (and the node itself if asked). */
function expandTo(graph: FsGraph, collapsed: readonly string[], nodeId: string, includeSelf = false): readonly string[] {
  const open = new Set<string>(includeSelf ? [nodeId] : []);
  for (const entryId of locateNode(graph, nodeId)) {
    const entry = graph.entries.find((item) => item.id === entryId);
    if (entry) open.add(entry.parentId);
  }
  const next = collapsed.filter((id) => !open.has(id) && graph.nodes[id]);
  return next.length === collapsed.length ? collapsed : next;
}

export const MODE_LABELS: Record<StructureMode, string> = {
  single: "Single-level",
  "two-level": "Two-level",
  tree: "Tree",
  graph: "Acyclic graph",
};

export const store = new NexusStore();
