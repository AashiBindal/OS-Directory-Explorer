"use client";

import { useState } from "react";
import type { Lesson } from "../content/learning";
import { runCommand } from "../core/commands";
import type { CycleEvidence, FsGraph, Location, StructureMode } from "../core/types";
import styles from "../styles/pages.module.css";
import { DiagramSvg } from "./DiagramSvg";
import { Icon } from "./Icon";

interface Outcome {
  readonly accepted: boolean;
  readonly message: string;
}

/** A short script run by the real engine on its own private filesystem. */
export function GuidedDemo({ mode, demo }: { readonly mode: StructureMode; readonly demo: Lesson["demo"] }) {
  const [graph, setGraph] = useState<FsGraph>(demo.graph);
  const [cwd, setCwd] = useState<Location>([]);
  const [active, setActive] = useState<string | null>(null);
  const [cycle, setCycle] = useState<CycleEvidence | null>(null);
  const [outcomes, setOutcomes] = useState<readonly Outcome[]>([]);

  const run = () => {
    const step = demo.steps[outcomes.length];
    if (!step) return;
    const result = runCommand({ graph, mode, cwd }, step.command);
    setCycle(result.ok ? null : (result.error.cycle ?? null));
    if (result.ok) {
      setGraph(result.value.graph ?? graph);
      setCwd(result.value.cwd ?? cwd);
      setActive(result.value.selectId ?? null);
    }
    setOutcomes([...outcomes, result.ok ? { accepted: true, message: result.value.lines[0] } : { accepted: false, message: result.error.message }]);
  };
  const restart = () => {
    setGraph(demo.graph);
    setCwd([]);
    setActive(null);
    setCycle(null);
    setOutcomes([]);
  };

  return (
    <div className={styles.demo}>
      <div className={styles.demoPicture}><DiagramSvg graph={graph} mode={mode} activeId={active} cycle={cycle} label="State of the demonstration" /></div>
      <div>
        <p>{demo.intro}</p>
        <ol className={styles.demoSteps}>
          {demo.steps.map((step, i) => {
            const outcome = outcomes[i];
            const next = i === outcomes.length;
            return (
              <li key={step.command} data-state={outcome ? (outcome.accepted ? "accepted" : "rejected") : next ? "next" : "waiting"}>
                <p>{step.note}</p>
                <code>{step.command}</code>
                {outcome && <p className={styles.demoResult} role="status"><Icon name={outcome.accepted ? "check" : "block"} size={15} />{outcome.message}</p>}
                {next && <button type="button" onClick={run}>Run this command</button>}
              </li>
            );
          })}
        </ol>
        {outcomes.length > 0 && <button type="button" className={styles.quiet} onClick={restart}>Start again</button>}
      </div>
    </div>
  );
}
