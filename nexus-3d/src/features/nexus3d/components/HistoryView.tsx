"use client";

import { useState } from "react";
import { formatDate, formatTime } from "../core/format";
import { MODES } from "../core/types";
import type { StructureMode } from "../core/types";
import { useNexus, useSimulation } from "../state/hooks";
import { navigate } from "../state/route";
import { MODE_LABELS, store } from "../state/store";
import type { Operation } from "../state/store";
import styles from "../styles/pages.module.css";

export function HistoryView() {
  const operations = useNexus((state) => state.operations);
  const mode = useNexus((state) => state.mode);
  const { past, future } = useSimulation();
  const [scope, setScope] = useState<StructureMode | "all">("all");
  const [status, setStatus] = useState<Operation["status"] | "any">("any");
  const shown = operations.filter((item) => (scope === "all" || item.mode === scope) && (status === "any" || item.status === status)).reverse();

  return (
    <main className={styles.page}>
      <h1>Operation history</h1>
      <p className={styles.lead}>Every change and every rejected attempt, newest first. Undo works on the structure you opened last, which is {MODE_LABELS[mode].toLowerCase()}.</p>
      <div className={styles.filters}>
        <label>Structure
          <select value={scope} onChange={(event) => setScope(event.target.value as StructureMode | "all")}>
            <option value="all">All four</option>
            {MODES.map((item) => <option key={item} value={item}>{MODE_LABELS[item]}</option>)}
          </select>
        </label>
        <label>Result
          <select value={status} onChange={(event) => setStatus(event.target.value as Operation["status"] | "any")}>
            <option value="any">Any</option>
            <option value="done">Done</option>
            <option value="rejected">Rejected</option>
            <option value="undone">Undone</option>
          </select>
        </label>
        <div className={styles.filterActions}>
          <button type="button" disabled={past.length === 0} onClick={() => store.execute("undo", "interface")}>Undo last change</button>
          <button type="button" disabled={future.length === 0} onClick={() => store.execute("redo", "interface")}>Redo</button>
          <button type="button" disabled={operations.length === 0} onClick={store.clearOperations}>Clear history</button>
        </div>
      </div>
      {shown.length === 0 ? (
        <div className={styles.empty}>
          <p>{operations.length === 0 ? "No operations yet. Create, move or delete something and it will be recorded here." : "No operations match these filters."}</p>
          {operations.length === 0 && <button type="button" onClick={() => navigate.mode(mode)}>Open the simulator</button>}
        </div>
      ) : (
        <div className={styles.tableWrap} tabIndex={0} role="region" aria-label="Operations">
          <table>
            <thead><tr><th scope="col">Time</th><th scope="col">Structure</th><th scope="col">Result</th><th scope="col">What happened</th><th scope="col">Command</th></tr></thead>
            <tbody>
              {shown.map((item) => (
                <tr key={item.id} data-status={item.status}>
                  <td><time dateTime={item.time} title={formatDate(item.time)}>{formatTime(item.time)}</time></td>
                  <td>{MODE_LABELS[item.mode]}</td>
                  <td><span className={styles.statusTag}>{item.status}</span></td>
                  <td>{item.message}</td>
                  <td><code>{item.command}</code></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
