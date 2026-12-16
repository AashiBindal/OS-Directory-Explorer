"use client";

import { useState } from "react";
import { useNexus } from "../state/hooks";
import styles from "../styles/workspace.module.css";
import { BottomPanel } from "./BottomPanel";
import { Inspector } from "./Inspector";
import { Stage } from "./Stage";
import { useWide } from "./useWide";

type Tab = "details" | "terminal";

export function Workspace() {
  const mode = useNexus((state) => state.mode);
  const wide = useWide("(min-width: 1080px)");
  const [tab, setTab] = useState<Tab>("details");
  const [panelOpen, setPanelOpen] = useState(true);

  return (
    <main className={styles.workspace} data-tab={tab} data-panel={panelOpen ? "open" : "closed"}>
      <Stage wide={wide} panelOpen={panelOpen} />
      <div className={styles.tabs} role="group" aria-label="Panel">
        <button type="button" aria-pressed={tab === "details"} onClick={() => setTab("details")}>Details</button>
        <button type="button" aria-pressed={tab === "terminal"} onClick={() => setTab("terminal")}>Terminal</button>
      </div>
      <Inspector key={mode} />
      <BottomPanel open={panelOpen || !wide} collapsible={wide} onToggle={() => setPanelOpen(!panelOpen)} />
    </main>
  );
}
