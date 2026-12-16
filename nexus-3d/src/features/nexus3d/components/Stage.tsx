"use client";

import { useEffect, useMemo, useState } from "react";
import { LESSONS } from "../content/learning";
import { DATASETS } from "../core/datasets";
import { entryById, locateEntry, locateNode, locationNode, locationPath } from "../core/graph";
import { rootName } from "../core/rules";
import type { DirectoryScene } from "../scene/DirectoryScene";
import { useNexus, useSimulation } from "../state/hooks";
import { navigate } from "../state/route";
import { store } from "../state/store";
import appStyles from "../styles/app.module.css";
import styles from "../styles/stage.module.css";
import { Icon } from "./Icon";
import type { IconName } from "./Icon";
import { SceneCanvas } from "./SceneCanvas";

const NARROW = { left: 0, right: 0, top: 96, bottom: 12 };

export function Stage({ wide, panelOpen }: { readonly wide: boolean; readonly panelOpen: boolean }) {
  const mode = useNexus((state) => state.mode);
  const highlight = useNexus((state) => state.highlight);
  const cycle = useNexus((state) => state.cycle);
  const sim = useSimulation();
  const { graph, cwd, collapsed, selectedId, selectedEntryId, past, future, datasetId } = sim;
  const [scene, setScene] = useState<DirectoryScene | null>(null);
  const [panning, setPanning] = useState(false);

  const input = useMemo(() => {
    const entry = selectedEntryId ? entryById(graph, selectedEntryId) : undefined;
    return {
      graph,
      mode,
      collapsed,
      selectedId,
      cwdId: locationNode(graph, cwd).id,
      pathEntryIds: entry ? locateEntry(graph, entry) : locateNode(graph, selectedId),
      highlight,
      cycle,
    };
  }, [graph, mode, collapsed, selectedId, selectedEntryId, cwd, highlight, cycle]);

  const insets = useMemo(() => (wide ? { left: 264, right: 372, top: 148, bottom: panelOpen ? 246 : 64 } : NARROW), [wide, panelOpen]);

  useEffect(() => scene?.setDragMode(panning ? "pan" : "rotate"), [scene, panning]);

  const open = (nodeId: string) => {
    if (nodeId === input.cwdId) store.toggleCollapsed(nodeId);
    else store.execute(`cd "${locationPath(graph, locateNode(graph, nodeId))}"`, "interface");
  };
  const drop = (nodeId: string, directoryId: string, asLink: boolean) => {
    const entry = selectedId === nodeId && selectedEntryId ? entryById(graph, selectedEntryId) : undefined;
    const from = locationPath(graph, entry ? locateEntry(graph, entry) : locateNode(graph, nodeId));
    const to = locationPath(graph, locateNode(graph, directoryId));
    store.execute(`${asLink ? "link" : "move"} "${from}" "${to}"`, "interface");
  };
  const hint = mode === "graph" ? "Drag an item onto a folder to move it. Hold Shift to link it instead." : mode === "single" ? "Drag to rotate, scroll to zoom." : "Drag an item onto a folder to move it. Double-click a folder to enter it.";

  return (
    <section className={styles.stage} aria-label="3D directory view">
      <SceneCanvas
        input={input}
        insets={insets}
        onScene={setScene}
        onSelect={(id) => store.select(id)}
        onOpen={open}
        onDrop={drop}
      />

      <div className={styles.overlay}>
        <div className={styles.locationBar}>
          <nav className={styles.breadcrumb} aria-label="Current directory">
            <button type="button" className={appStyles.iconButton} disabled={cwd.length === 0} onClick={() => store.execute("cd ..", "interface")} aria-label="Go to parent directory" title="Go to parent directory">
              <Icon name="up" size={16} />
            </button>
            <ol>
              {[null, ...cwd].map((entryId, i) => (
                <li key={entryId ?? "root"}>
                  <button type="button" aria-current={i === cwd.length ? "location" : undefined} onClick={() => store.execute(`cd "${locationPath(graph, cwd.slice(0, i))}"`, "interface")}>
                    {entryId ? entryById(graph, entryId)?.name : rootName(mode)}
                  </button>
                </li>
              ))}
            </ol>
          </nav>
          <div className={styles.dataTools}>
            <Tool icon="undo" label="Undo" run={() => store.execute("undo", "interface")} />
            <Tool icon="redo" label="Redo" run={() => store.execute("redo", "interface")} />
            <label>
              <span className={appStyles.srOnly}>Example data</span>
              <select value={datasetId} onChange={(event) => store.loadDataset(event.target.value)}>
                {DATASETS[mode].map((set) => <option key={set.id} value={set.id}>{set.label}</option>)}
              </select>
            </label>
            <button type="button" className={styles.textButton} onClick={() => store.execute("reset", "interface")}>Reset</button>
          </div>
        </div>

        <div className={styles.caption}>
          <h1>{LESSONS[mode].title}</h1>
          <p>
            {LESSONS[mode].short} {CAPTIONS[mode]} <button type="button" onClick={() => navigate.learn(mode)}>Read the lesson</button>
          </p>
        </div>

        {cycle && (
          <div className={styles.alert} role="note">
            <p><strong>Cycle prevented.</strong> The dashed line is the reference you asked for. The red arrows already lead from that item back down to the folder, so adding it would close a loop.</p>
            <button type="button" onClick={store.clearHighlight}>Clear</button>
          </div>
        )}
        {!cycle && highlight && highlight.length > 0 && (
          <div className={styles.alert} data-tone="info">
            <p>{highlight.length === 1 ? "1 match is lit up." : `${highlight.length} matches are lit up.`}</p>
            <button type="button" onClick={store.clearHighlight}>Clear</button>
          </div>
        )}

        <div className={styles.viewTools} role="toolbar" aria-label="View controls">
          <Tool icon="plus" label="Zoom in" run={() => scene?.zoom(0.78)} />
          <Tool icon="minus" label="Zoom out" run={() => scene?.zoom(1.28)} />
          <Tool icon="left" label="Rotate left" run={() => scene?.rotate(-0.4)} />
          <Tool icon="right" label="Rotate right" run={() => scene?.rotate(0.4)} />
          <Tool icon="pan" label="Drag to pan" run={() => setPanning(!panning)} pressed={panning} />
          <Tool icon="fit" label="Fit to view" run={() => scene?.fit()} />
          {mode !== "single" && <Tool icon="expand" label="Expand all folders" run={store.expandAll} />}
          {mode !== "single" && <Tool icon="collapse" label="Collapse all folders" run={store.collapseAll} />}
        </div>
        <p className={styles.hint}>{hint}</p>
        <span className={appStyles.srOnly}>{past.length} changes can be undone, {future.length} can be redone.</span>
      </div>
    </section>
  );
}

interface ToolProps {
  readonly icon: IconName;
  readonly label: string;
  readonly run: () => void;
  readonly pressed?: boolean;
}

function Tool({ icon, label, run, pressed }: ToolProps) {
  return (
    <button type="button" className={appStyles.iconButton} title={label} aria-label={label} aria-pressed={pressed} onClick={run}>
      <Icon name={icon} />
    </button>
  );
}

const CAPTIONS = {
  single: "With many users, names collide and nothing can be grouped.",
  "two-level": "Two users can both own a notes.txt, but nobody can create subfolders.",
  tree: "Each item has exactly one parent, so one absolute path.",
  graph: "Violet items are shared: stored once, listed in several places.",
} as const;
