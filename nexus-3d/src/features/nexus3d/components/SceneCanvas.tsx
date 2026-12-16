"use client";

import { useEffect, useRef, useState } from "react";
import type { DirectoryScene, Insets, SceneInput } from "../scene/DirectoryScene";
import { useNexus, useReducedMotion } from "../state/hooks";
import styles from "../styles/stage.module.css";
import { DiagramSvg } from "./DiagramSvg";
import { Loader } from "./Loader";

interface Props {
  readonly input: SceneInput;
  readonly insets: Insets;
  readonly ambient?: boolean;
  readonly onScene?: (scene: DirectoryScene | null) => void;
  readonly onSelect?: (nodeId: string) => void;
  readonly onOpen?: (nodeId: string) => void;
  readonly onDrop?: (nodeId: string, directoryId: string, asLink: boolean) => void;
}

/** Hosts the Three.js scene, which is downloaded only when it is needed. */
export function SceneCanvas(props: Props) {
  const { input, insets, ambient = false } = props;
  const theme = useNexus((state) => state.theme);
  const still = useReducedMotion();
  const host = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  const [scene, setScene] = useState<DirectoryScene | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    latest.current = props;
  });

  useEffect(() => {
    const container = host.current;
    if (!container) return;
    let cancelled = false;
    let created: DirectoryScene | null = null;
    const start = async () => {
      const family = getComputedStyle(container).fontFamily;
      // The fallback face can fail to load where Arial is missing, which is harmless.
      const font = document.fonts.load(`700 40px ${family}`).catch(() => []);
      const [{ DirectoryScene: Scene }] = await Promise.all([import("../scene/DirectoryScene"), font]);
      if (cancelled) return;
      created = new Scene(container, {
        theme,
        still,
        ambient,
        labelClass: styles.label,
        fontFamily: family,
        onSelect: (id) => latest.current.onSelect?.(id),
        onOpen: (id) => latest.current.onOpen?.(id),
        onDrop: (id, directory, asLink) => latest.current.onDrop?.(id, directory, asLink),
      });
      setScene(created);
      latest.current.onScene?.(created);
    };
    start().catch((error: unknown) => {
      if (cancelled) return;
      console.warn("NEXUS 3D is using its 2D view:", error);
      setFailed(true);
    });
    return () => {
      cancelled = true;
      created?.dispose();
      setScene(null);
      latest.current.onScene?.(null);
    };
  }, [theme, still, ambient]);

  useEffect(() => scene?.setInsets(insets), [scene, insets]);
  useEffect(() => scene?.update(input), [scene, input]);

  return (
    <div ref={host} className={styles.canvas} data-ambient={ambient}>
      {!scene && !failed && <Loader />}
      {failed && (
        <div className={styles.fallback} style={{ padding: `${insets.top + 16}px ${insets.right + 16}px ${insets.bottom + 16}px ${insets.left + 16}px` }}>
          {!ambient && <p>3D graphics are unavailable in this browser, so this is the 2D view. Every operation still works.</p>}
          <DiagramSvg graph={input.graph} mode={input.mode} activeId={input.selectedId} cycle={input.cycle} label="Directory structure" onSelect={props.onSelect} />
        </div>
      )}
    </div>
  );
}
