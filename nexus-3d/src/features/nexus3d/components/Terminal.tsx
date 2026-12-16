"use client";

import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { complete } from "../core/commands";
import { locationPath } from "../core/graph";
import { useNexus, useSimulation } from "../state/hooks";
import { store } from "../state/store";
import styles from "../styles/panel.module.css";

export function Terminal() {
  const lines = useNexus((state) => state.terminal);
  const pending = useNexus((state) => state.pending);
  const mode = useNexus((state) => state.mode);
  const { graph, cwd } = useSimulation();
  const [value, setValue] = useState("");
  const [recall, setRecall] = useState(-1);
  const [options, setOptions] = useState<readonly string[]>([]);
  const scroll = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    scroll.current?.scrollTo({ top: scroll.current.scrollHeight });
  }, [lines, options]);

  const reset = (next: string, index = -1) => {
    setValue(next);
    setRecall(index);
    setOptions([]);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      store.execute(value, "terminal");
      reset("");
    } else if (event.key === "Tab" && !event.shiftKey && value !== "") {
      event.preventDefault();
      const result = complete({ graph, mode, cwd }, value);
      setValue(result.line);
      setOptions(result.options.length > 1 ? result.options : []);
    } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      const typed = lines.filter((line) => line.kind === "input").map((line) => line.text).reverse();
      const next = Math.max(-1, Math.min(typed.length - 1, recall + (event.key === "ArrowUp" ? 1 : -1)));
      reset(next < 0 ? "" : typed[next], next);
    } else if (event.key === "l" && event.ctrlKey) {
      event.preventDefault();
      store.execute("clear");
    }
  };

  return (
    <div className={styles.terminal} ref={scroll} onClick={() => { if (!window.getSelection()?.toString()) input.current?.focus({ preventScroll: true }); }}>
      <div role="log" aria-label="Terminal output">
        {lines.map((line) => (
          <pre key={line.id} data-kind={line.kind}>
            {line.prompt && <span>{line.prompt} </span>}
            {line.text}
          </pre>
        ))}
      </div>
      {options.length > 0 && <pre data-kind="output">{options.join("   ")}</pre>}
      <label className={styles.prompt}>
        <span>{pending?.source === "terminal" ? "delete? (y/n)" : `${mode}:${locationPath(graph, cwd)}$`}</span>
        <input ref={input} value={value} onChange={(event) => reset(event.target.value)} onKeyDown={onKeyDown} aria-label="Command" autoCapitalize="off" autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="send" />
      </label>
    </div>
  );
}
