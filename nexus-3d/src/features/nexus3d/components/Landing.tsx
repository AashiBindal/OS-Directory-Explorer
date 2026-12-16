"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { LESSONS } from "../content/learning";
import { HERO_GRAPHS } from "../core/datasets";
import { allPaths } from "../core/graph";
import { MODES } from "../core/types";
import type { StructureMode } from "../core/types";
import type { Insets } from "../scene/DirectoryScene";
import { useNexus, useReducedMotion } from "../state/hooks";
import { navigate } from "../state/route";
import styles from "../styles/landing.module.css";
import { DiagramSvg } from "./DiagramSvg";
import { SceneCanvas } from "./SceneCanvas";
import { ThemeButton } from "./ThemeButton";
import { useWide } from "./useWide";

const WIDE: Insets = { left: 500, right: 0, top: 40, bottom: 210 };
const NARROW: Insets = { left: 0, right: 0, top: 8, bottom: 8 };
const PROJECT_FILE = "hero:report.docx";

export function Landing() {
  const lastMode = useNexus((state) => state.mode);
  const still = useReducedMotion();
  const wide = useWide("(min-width: 1000px)");
  const [preview, setPreview] = useState<StructureMode>("tree");
  const [touring, setTouring] = useState(true);
  const structures = useRef<HTMLElement>(null);

  // The same files regroup into each structure until the visitor picks one.
  useEffect(() => {
    if (!touring || still) return;
    const timer = setInterval(() => setPreview((mode) => MODES[(MODES.indexOf(mode) + 1) % MODES.length]), 5200);
    return () => clearInterval(timer);
  }, [touring, still]);

  const input = useMemo(
    () => ({ graph: HERO_GRAPHS[preview], mode: preview, collapsed: [], selectedId: null, cwdId: null, pathEntryIds: [], highlight: null, cycle: null }),
    [preview],
  );
  const insets = wide ? WIDE : NARROW;

  const show = (mode: StructureMode) => {
    setTouring(false);
    setPreview(mode);
  };

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <span className={styles.course}>Operating Systems project</span>
        <nav aria-label="Main">
          <button type="button" onClick={() => navigate.learn(lastMode)}>Learning center</button>
          <button type="button" onClick={() => navigate.mode(lastMode)}>Simulator</button>
          <ThemeButton />
        </nav>
      </header>

      <main>
        <section className={styles.hero} aria-labelledby="nexus-title">
          <div className={styles.scene}>
            <SceneCanvas input={input} insets={insets} ambient />
          </div>
          <div className={styles.intro}>
            <h1 id="nexus-title">NEXUS 3D</h1>
            <p className={styles.subtitle}>Interactive File System &amp; Directory Architecture Simulator</p>
            <p>
              A directory structure decides where a file can live, who can reuse its name and how the system finds it. Build one, break it and see why each rule exists.
            </p>
            <div className={styles.actions}>
              <button type="button" className={styles.primary} onClick={() => navigate.mode(lastMode)}>Start simulation</button>
              <button type="button" className={styles.secondary} onClick={() => structures.current?.scrollIntoView({ behavior: still ? "auto" : "smooth" })}>Explore directory structures</button>
            </div>
          </div>
          <div className={styles.previews} role="group" aria-label="Show the same files as">
            {MODES.map((mode) => (
              <div key={mode} className={styles.preview} data-active={preview === mode}>
                <button type="button" className={styles.previewPick} aria-pressed={preview === mode} onClick={() => show(mode)}>
                  <span className={styles.previewArt}><DiagramSvg graph={HERO_GRAPHS[mode]} mode={mode} label="" compact /></span>
                  <strong>{LESSONS[mode].title}</strong>
                  <span>{LESSONS[mode].short}</span>
                </button>
                <button type="button" className={styles.open} onClick={() => navigate.mode(mode)} aria-label={`Open the ${LESSONS[mode].title} simulation`}>Open simulation</button>
              </div>
            ))}
          </div>
        </section>

        <section ref={structures} className={styles.compare} aria-labelledby="compare-title">
          <h2 id="compare-title">One file, four addresses</h2>
          <p className={styles.lead}>
            An operating system stores files as numbered objects. Directories give them names and places. Here is report.docx under each structure.
          </p>
          <ul className={styles.addresses}>
            {MODES.map((mode) => (
              <li key={mode}>
                <div className={styles.addressText}>
                  <h3>{LESSONS[mode].title}</h3>
                  {allPaths(HERO_GRAPHS[mode], PROJECT_FILE).map((path) => <code key={path}>{path}</code>)}
                  <p>{LESSONS[mode].compared}</p>
                  <div>
                    <button type="button" onClick={() => navigate.mode(mode)}>Open simulation</button>
                    <button type="button" onClick={() => navigate.learn(mode)}>Read the lesson</button>
                  </div>
                </div>
                <DiagramSvg graph={HERO_GRAPHS[mode]} mode={mode} label={`Example ${LESSONS[mode].title}`} activeId={PROJECT_FILE} />
              </li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
}
