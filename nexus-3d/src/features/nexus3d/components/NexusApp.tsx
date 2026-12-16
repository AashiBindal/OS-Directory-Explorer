"use client";

import { useEffect, useState } from "react";
import { mono, sans } from "../fonts";
import { useNexus } from "../state/hooks";
import { applyHash, syncHash } from "../state/route";
import { store } from "../state/store";
import styles from "../styles/app.module.css";
import { ConfirmDialog } from "./ConfirmDialog";
import { HistoryView } from "./HistoryView";
import { Landing } from "./Landing";
import { LearnView } from "./LearnView";
import { SearchView } from "./SearchView";
import { Shell } from "./Shell";
import { Toast } from "./Toast";
import { Workspace } from "./Workspace";

/** Entry point of the feature. Render it from any Next.js page. */
export function NexusApp() {
  const view = useNexus((state) => state.view);
  const theme = useNexus((state) => state.theme);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    store.restore();
    applyHash();
    window.addEventListener("hashchange", applyHash);
    const stop = store.subscribe(syncHash);
    const frame = requestAnimationFrame(() => setReady(true));
    return () => {
      window.removeEventListener("hashchange", applyHash);
      stop();
      cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [view]);

  return (
    <div className={`${styles.nexus} ${sans.variable} ${mono.variable}`} data-theme={theme} data-ready={ready}>
      {view === "home" && <Landing />}
      {view !== "home" && (
        <Shell>
          {view === "workspace" && <Workspace />}
          {view === "search" && <SearchView />}
          {view === "history" && <HistoryView />}
          {view === "learn" && <LearnView />}
        </Shell>
      )}
      <Toast />
      <ConfirmDialog />
    </div>
  );
}
