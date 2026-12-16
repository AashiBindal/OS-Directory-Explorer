"use client";

import { useState } from "react";
import { searchNodes } from "../core/commands";
import { formatBytes, plural } from "../core/format";
import { allPaths, sizeOf } from "../core/graph";
import { nodeName } from "../core/rules";
import { MODES } from "../core/types";
import type { NodeKind, StructureMode } from "../core/types";
import { useNexus } from "../state/hooks";
import { MODE_LABELS, store } from "../state/store";
import styles from "../styles/pages.module.css";
import { Icon } from "./Icon";
import { LookupTrace } from "./LookupTrace";

export function SearchView() {
  const sims = useNexus((state) => state.sims);
  const mode = useNexus((state) => state.mode);
  const [query, setQuery] = useState("notes");
  const [scope, setScope] = useState<StructureMode | "all">("all");
  const [kind, setKind] = useState<NodeKind | "any">("any");
  const [traceMode, setTraceMode] = useState<StructureMode>(mode);
  const [path, setPath] = useState<string | null>(null);

  const results = MODES.filter((item) => scope === "all" || scope === item).flatMap((item) => {
    const { graph } = sims[item];
    return searchNodes(graph, query).filter((id) => kind === "any" || graph.nodes[id].kind === kind).map((id) => ({ mode: item, graph, id }));
  });
  const { graph } = sims[traceMode];
  const deepest = () => Object.keys(graph.nodes).flatMap((id) => allPaths(graph, id, 1)).sort((a, b) => b.split("/").length - a.split("/").length)[0];
  const traced = path ?? deepest();

  return (
    <main className={styles.page}>
      <h1>File search</h1>
      <p className={styles.lead}>Search by part of a name, or use * and ? as wildcards, such as *.pdf.</p>
      <form className={styles.filters} role="search" onSubmit={(event) => event.preventDefault()}>
        <label className={styles.grow}>Name<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} autoComplete="off" spellCheck={false} /></label>
        <label>Structure
          <select value={scope} onChange={(event) => setScope(event.target.value as StructureMode | "all")}>
            <option value="all">All four</option>
            {MODES.map((item) => <option key={item} value={item}>{MODE_LABELS[item]}</option>)}
          </select>
        </label>
        <label>Type
          <select value={kind} onChange={(event) => setKind(event.target.value as NodeKind | "any")}>
            <option value="any">Files and folders</option>
            <option value="file">Files</option>
            <option value="directory">Folders</option>
          </select>
        </label>
      </form>
      <p className={styles.count} role="status">{query.trim() === "" ? "Type a name to search." : results.length === 0 ? `Nothing matches "${query}". Try fewer letters or another structure.` : plural(results.length, "result")}</p>
      <ul className={styles.results}>
        {results.map((result) => {
          const paths = allPaths(result.graph, result.id);
          return (
            <li key={`${result.mode}:${result.id}`}>
              <Icon name={result.graph.nodes[result.id].kind === "directory" ? "folder" : "file"} size={22} />
              <div>
                <strong>{nodeName(result.graph, result.mode, result.id)}</strong>
                {paths.map((item) => <code key={item}>{item}</code>)}
              </div>
              <span>{MODE_LABELS[result.mode]}</span>
              <span>{formatBytes(sizeOf(result.graph, result.id))}</span>
              <button type="button" onClick={() => store.reveal(result.mode, result.id)}>Show in 3D</button>
            </li>
          );
        })}
      </ul>

      <section className={styles.block}>
        <h2>Trace a path</h2>
        <p className={styles.lead}>Searching checks every entry. Following a path only scans the directories along the way. Enter one to compare.</p>
        <form className={styles.filters} onSubmit={(event) => event.preventDefault()}>
          <label>Structure
            <select value={traceMode} onChange={(event) => { setTraceMode(event.target.value as StructureMode); setPath(null); }}>
              {MODES.map((item) => <option key={item} value={item}>{MODE_LABELS[item]}</option>)}
            </select>
          </label>
          <label className={styles.grow}>Path<input value={traced} onChange={(event) => setPath(event.target.value)} autoComplete="off" spellCheck={false} /></label>
        </form>
        <LookupTrace graph={graph} path={traced} />
      </section>
    </main>
  );
}
