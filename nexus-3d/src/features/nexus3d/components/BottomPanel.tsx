"use client";

import { useState } from "react";
import { formatBytes, formatTime } from "../core/format";
import { graphStats, locationPath } from "../core/graph";
import { useNexus, useSimulation } from "../state/hooks";
import appStyles from "../styles/app.module.css";
import styles from "../styles/panel.module.css";
import { Icon } from "./Icon";
import { Terminal } from "./Terminal";

const TABS = { terminal: "Terminal", log: "Operation log", status: "Simulation status" } as const;
type Tab = keyof typeof TABS;

export function BottomPanel({ open, collapsible, onToggle }: { readonly open: boolean; readonly collapsible: boolean; readonly onToggle: () => void }) {
  const [tab, setTab] = useState<Tab>("terminal");
  const last = useNexus((state) => state.operations[state.operations.length - 1]);
  return (
    <section className={styles.panel} aria-label="Terminal and status">
      <div className={styles.bar}>
        <div role="group" aria-label="Panel view" className={styles.barTabs}>
          {(Object.keys(TABS) as Tab[]).map((id) => (
            <button key={id} type="button" aria-pressed={tab === id} onClick={() => { setTab(id); if (!open) onToggle(); }}>{TABS[id]}</button>
          ))}
        </div>
        {last && <p className={styles.last} data-status={last.status}>{last.message}</p>}
        {collapsible && (
          <button type="button" className={`${appStyles.iconButton} ${styles.fold}`} data-open={open} aria-expanded={open} aria-label={open ? "Hide panel" : "Show panel"} onClick={onToggle}>
            <Icon name="chevron" size={16} />
          </button>
        )}
      </div>
      {open && (
        <div className={styles.body}>
          {tab === "terminal" && <Terminal />}
          {tab === "log" && <OperationLog />}
          {tab === "status" && <Status />}
        </div>
      )}
    </section>
  );
}

function OperationLog() {
  const mode = useNexus((state) => state.mode);
  const operations = useNexus((state) => state.operations).filter((item) => item.mode === mode);
  if (operations.length === 0) return <p className={styles.empty}>Nothing has changed in this structure yet. Create a file to see it logged here.</p>;
  return (
    <ol className={styles.log}>
      {[...operations].reverse().map((item) => (
        <li key={item.id} data-status={item.status}>
          <time dateTime={item.time}>{formatTime(item.time)}</time>
          <span className={styles.badge}>{item.status}</span>
          <span>{item.message}</span>
        </li>
      ))}
    </ol>
  );
}

function Status() {
  const { graph, cwd, past } = useSimulation();
  const stats = graphStats(graph);
  const facts: [string, string][] = [
    ["Directories", String(stats.directories)],
    ["Files", String(stats.files)],
    ["References", String(stats.references)],
    ["Shared items", String(stats.shared)],
    ["Depth", String(stats.depth)],
    ["Stored data", formatBytes(stats.bytes)],
    ["Current directory", locationPath(graph, cwd)],
    ["Undo steps", String(past.length)],
  ];
  return (
    <div className={styles.status}>
      <p data-ok={stats.acyclic}>
        <Icon name={stats.acyclic ? "check" : "block"} size={16} />
        {stats.acyclic ? "No cycles. A topological sort of this structure completes." : "A cycle was found. Use undo to go back."}
      </p>
      <dl>{facts.map(([term, value]) => <div key={term}><dt>{term}</dt><dd>{value}</dd></div>)}</dl>
    </div>
  );
}
