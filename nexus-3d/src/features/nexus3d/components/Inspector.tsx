"use client";

import { extensionOf, formatBytes, formatDate, plural } from "../core/format";
import { childEntries, entryById, getNode, isShared, locateEntry, locateNode, locationNode, locationPath, parentEntries, reachable, sizeOf } from "../core/graph";
import { nodeName, roleOf } from "../core/rules";
import { useNexus, useSimulation } from "../state/hooks";
import { store } from "../state/store";
import styles from "../styles/inspector.module.css";
import { Icon } from "./Icon";
import { Operations } from "./Operations";

/** Properties of the selected item, and what can be done with it. */
export function Inspector() {
  const mode = useNexus((state) => state.mode);
  const { graph, cwd, collapsed, selectedId, selectedEntryId } = useSimulation();
  const node = getNode(graph, selectedId);
  const entry = selectedEntryId ? entryById(graph, selectedEntryId) : undefined;
  const directory = node.kind === "directory";
  const name = nodeName(graph, mode, node.id, selectedEntryId);
  const location = entry ? locateEntry(graph, entry) : locateNode(graph, node.id);
  const path = locationPath(graph, location);
  const references = parentEntries(graph, node.id);
  const shared = isShared(graph, node.id);
  const children = childEntries(graph, node.id);
  const inside = reachable(graph, node.id).size - 1;
  const here = locationNode(graph, cwd).id === node.id;

  return (
    <aside className={styles.inspector} aria-label="Selected item">
      <header className={styles.head} data-kind={node.kind} data-shared={shared}>
        <Icon name={directory ? "folder" : "file"} size={30} />
        <div>
          <h2>{name}</h2>
          <p>{directory ? roleOf(graph, mode, node.id) : `${extensionOf(name).toUpperCase() || "Plain"} file`}{shared ? ", shared" : ""}</p>
        </div>
      </header>

      <dl className={styles.properties}>
        <div><dt>Full path</dt><dd className={styles.path}>{path}</dd></div>
        <div><dt>Parent</dt><dd>{entry ? nodeName(graph, mode, entry.parentId) : "None, this is the top"}</dd></div>
        <div><dt>Size</dt><dd>{formatBytes(sizeOf(graph, node.id))}</dd></div>
        {directory && <div><dt>Contains</dt><dd>{children.length === inside ? plural(inside, "item") : `${plural(children.length, "item")}, ${inside} in total`}</dd></div>}
        <div><dt>Created</dt><dd>{formatDate(node.createdAt)}</dd></div>
        <div><dt>Node ID</dt><dd className={styles.path}>{node.id}</dd></div>
      </dl>

      {mode === "graph" && references.length > 0 && (
        <section className={styles.references}>
          <h3>{plural(references.length, "reference")} to one stored copy</h3>
          <ul>
            {references.map((reference) => {
              const target = locationPath(graph, locateEntry(graph, reference));
              return (
                <li key={reference.id} data-active={reference.id === selectedEntryId}>
                  <button type="button" onClick={() => store.select(node.id, reference.id)} title="Show this reference">{target}</button>
                  {shared && (
                    <button type="button" className={styles.unlink} onClick={() => store.execute(`unlink "${target}"`, "interface")} aria-label={`Remove the reference ${target}`} title="Remove this reference">
                      <Icon name="close" size={14} />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section>
        <h3>Operations</h3>
        {directory && (
          <div className={styles.quick}>
            <button type="button" disabled={here} onClick={() => store.execute(`cd "${path}"`, "interface")}>{here ? "You are here" : "Enter"}</button>
            {children.length > 0 && <button type="button" onClick={() => store.toggleCollapsed(node.id)}>{collapsed.includes(node.id) ? "Expand" : "Collapse"}</button>}
          </div>
        )}
        <Operations key={`${node.id}:${selectedEntryId}`} graph={graph} mode={mode} nodeId={node.id} entry={entry ?? null} path={path} name={name} />
      </section>
    </aside>
  );
}
