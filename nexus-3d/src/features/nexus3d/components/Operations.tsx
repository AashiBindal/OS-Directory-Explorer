"use client";

import { useId, useState } from "react";
import type { FormEvent } from "react";
import { allPaths, getNode, isShared, locateNode, locationPath } from "../core/graph";
import { joinPath } from "../core/path";
import { validateName } from "../core/rules";
import type { DirEntry, FsGraph, StructureMode } from "../core/types";
import { store } from "../state/store";
import styles from "../styles/inspector.module.css";
import { Icon } from "./Icon";
import type { IconName } from "./Icon";

type Form = "mkdir" | "touch" | "rename" | "move" | "link";

interface Props {
  readonly graph: FsGraph;
  readonly mode: StructureMode;
  readonly nodeId: string;
  readonly entry: DirEntry | null;
  readonly path: string;
  readonly name: string;
}

/** Forms build a command line and run it, exactly as if it had been typed. */
export function Operations({ graph, mode, nodeId, entry, path, name }: Props) {
  const [form, setForm] = useState<Form | null>(null);
  const directory = getNode(graph, nodeId).kind === "directory";
  const shared = isShared(graph, nodeId);
  const isRoot = nodeId === graph.rootId;
  const into = directory ? path : entry ? locationPath(graph, locateNode(graph, entry.parentId)) : "/";

  const canMkdir = directory && (mode === "tree" || mode === "graph" || (mode === "two-level" && isRoot));
  const canTouch = directory && (mode !== "two-level" || !isRoot);
  const canMove = !isRoot && mode !== "single" && !(mode === "two-level" && directory);

  const action = (id: Form, icon: IconName, label: string) => (
    <button type="button" aria-expanded={form === id} onClick={() => setForm(form === id ? null : id)}>
      <Icon name={icon} size={16} /> {label}
    </button>
  );
  const done = (command: string) => {
    store.execute(command, "interface");
    setForm(null);
  };

  return (
    <>
      <div className={styles.actions}>
        {canMkdir && action("mkdir", "folder", mode === "two-level" ? "New user" : "New folder")}
        {canTouch && action("touch", "file", "New file")}
        {!isRoot && action("rename", "edit", "Rename")}
        {canMove && action("move", "right", "Move")}
        {!isRoot && mode === "graph" && action("link", "link", "Link")}
        {!isRoot && (
          <button type="button" className={styles.danger} onClick={() => done(`${directory ? "rmdir" : "rm"} "${path}"`)}>
            <Icon name="close" size={16} /> {shared ? "Remove this link" : "Delete"}
          </button>
        )}
        {shared && !directory && (
          <button type="button" className={styles.danger} onClick={() => done(`rm --all "${path}"`)}>
            <Icon name="block" size={16} /> Delete everywhere
          </button>
        )}
      </div>
      {(form === "mkdir" || form === "touch") && <CreateForm key={form} kind={form} into={into} user={mode === "two-level"} onRun={done} />}
      {form === "rename" && <RenameForm current={name} path={path} onRun={done} />}
      {(form === "move" || form === "link") && <DestinationForm key={form} verb={form} graph={graph} path={path} name={name} onRun={done} />}
    </>
  );
}

interface FormProps {
  readonly onRun: (command: string) => void;
}

function CreateForm({ kind, into, user, onRun }: FormProps & { readonly kind: "mkdir" | "touch"; readonly into: string; readonly user: boolean }) {
  const [name, setName] = useState("");
  const [size, setSize] = useState("4");
  const [error, setError] = useState("");
  const id = useId();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const valid = validateName(name);
    if (!valid.ok) return setError(valid.error.message);
    const target = `"${joinPath(into, valid.value)}"`;
    onRun(kind === "mkdir" ? `mkdir ${target}` : `touch ${target} ${Math.max(0, Number(size) || 0)}KB`);
  };
  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <label htmlFor={id}>{kind === "touch" ? "File name" : user ? "User name" : "Folder name"}</label>
      <input id={id} autoFocus value={name} placeholder={kind === "touch" ? "report.txt" : user ? "priya" : "projects"} aria-invalid={error !== ""} aria-describedby={`${id}-note`} autoComplete="off" spellCheck={false} onChange={(event) => { setName(event.target.value); setError(""); }} />
      {kind === "touch" && (
        <label className={styles.inline}>
          Size in KB
          <input type="number" min={0} max={999999} value={size} onChange={(event) => setSize(event.target.value)} />
        </label>
      )}
      <p id={`${id}-note`} className={error ? styles.error : styles.note} role={error ? "alert" : undefined}>{error || `Created in ${into}`}</p>
      <button type="submit">{kind === "touch" ? "Create file" : user ? "Create user" : "Create folder"}</button>
    </form>
  );
}

function RenameForm({ current, path, onRun }: FormProps & { readonly current: string; readonly path: string }) {
  const [name, setName] = useState(current);
  const [error, setError] = useState("");
  const id = useId();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const valid = validateName(name);
    if (!valid.ok) return setError(valid.error.message);
    onRun(`rename "${path}" "${valid.value}"`);
  };
  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <label htmlFor={id}>New name</label>
      <input id={id} autoFocus value={name} aria-invalid={error !== ""} autoComplete="off" spellCheck={false} onFocus={(event) => event.target.select()} onChange={(event) => { setName(event.target.value); setError(""); }} />
      {error && <p className={styles.error} role="alert">{error}</p>}
      <button type="submit">Rename</button>
    </form>
  );
}

function DestinationForm({ verb, graph, path, name, onRun }: FormProps & { readonly verb: "move" | "link"; readonly graph: FsGraph; readonly path: string; readonly name: string }) {
  // Every directory is offered, including invalid ones, so the rules can be tested.
  const directories = Object.values(graph.nodes).filter((node) => node.kind === "directory").map((node) => allPaths(graph, node.id, 1)[0]).sort();
  const [target, setTarget] = useState(directories[0]);
  const [alias, setAlias] = useState(name);
  const [error, setError] = useState("");
  const id = useId();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const valid = validateName(alias);
    if (!valid.ok) return setError(valid.error.message);
    onRun(`${verb} "${path}" "${valid.value === name ? target : joinPath(target, valid.value)}"`);
  };
  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <label htmlFor={id}>{verb === "move" ? "Move to" : "Also list it in"}</label>
      <select id={id} autoFocus value={target} onChange={(event) => setTarget(event.target.value)}>
        {directories.map((directory) => <option key={directory}>{directory}</option>)}
      </select>
      {verb === "link" && (
        <>
          <label htmlFor={`${id}-alias`}>Name there</label>
          <input id={`${id}-alias`} value={alias} autoComplete="off" spellCheck={false} aria-invalid={error !== ""} onChange={(event) => { setAlias(event.target.value); setError(""); }} />
        </>
      )}
      <p className={error ? styles.error : styles.note} role={error ? "alert" : undefined}>{error || (verb === "link" ? "Links that would form a cycle are rejected." : "A folder can't go inside itself.")}</p>
      <button type="submit">{verb === "move" ? "Move" : "Create link"}</button>
    </form>
  );
}
