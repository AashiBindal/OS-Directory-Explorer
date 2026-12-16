"use client";

import { childEntries, isShared } from "../core/graph";
import { nodeName } from "../core/rules";
import { useNexus, useSimulation } from "../state/hooks";
import { store } from "../state/store";
import styles from "../styles/outline.module.css";
import { Icon } from "./Icon";

/**
 * Text version of the 3D view, and the keyboard route to every item. A shared
 * item appears once under each parent, because that is what a reference means.
 */
export function Outline() {
  const mode = useNexus((state) => state.mode);
  const { graph, collapsed, selectedId, selectedEntryId, cwd } = useSimulation();
  const closed = new Set(collapsed);
  const here = cwd.length ? graph.entries.find((entry) => entry.id === cwd[cwd.length - 1])?.childId : graph.rootId;

  const row = (id: string, name: string, entryId: string | null, depth: number) => {
    const directory = graph.nodes[id].kind === "directory";
    const children = childEntries(graph, id);
    const open = !closed.has(id);
    const selected = id === selectedId && entryId === selectedEntryId;
    return (
      <li key={entryId ?? id}>
        <div className={styles.row} data-selected={selected} style={{ paddingLeft: 6 + Math.min(depth, 6) * 13 }}>
          {directory && children.length > 0 ? (
            <button type="button" className={styles.toggle} data-open={open} aria-expanded={open} aria-label={`${open ? "Collapse" : "Expand"} ${name}`} onClick={() => store.toggleCollapsed(id)}>
              <Icon name="chevron" size={12} />
            </button>
          ) : (
            <span className={styles.toggle} />
          )}
          <button type="button" className={styles.item} aria-pressed={selected} data-kind={directory ? "directory" : "file"} data-shared={isShared(graph, id)} onClick={() => store.select(id, entryId)}>
            <Icon name={directory ? "folder" : "file"} size={15} />
            <span>{name}</span>
            {id === here && <em>here</em>}
            {isShared(graph, id) && <Icon name="link" size={13} />}
          </button>
        </div>
        {directory && open && children.length > 0 && <ul>{children.map((entry) => row(entry.childId, entry.name, entry.id, depth + 1))}</ul>}
      </li>
    );
  };

  return (
    <section className={styles.outline} aria-label="Contents">
      <h2>Contents</h2>
      <ul>{row(graph.rootId, nodeName(graph, mode, graph.rootId), null, 0)}</ul>
    </section>
  );
}
