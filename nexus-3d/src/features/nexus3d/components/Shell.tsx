"use client";

import { useState } from "react";
import type { ReactNode } from "react";
import { LESSONS } from "../content/learning";
import { MODES } from "../core/types";
import { useNexus } from "../state/hooks";
import { navigate } from "../state/route";
import styles from "../styles/app.module.css";
import { Icon } from "./Icon";
import type { IconName } from "./Icon";
import { Outline } from "./Outline";
import { ThemeButton } from "./ThemeButton";

/** Header and left sidebar, shared by every view except the landing page. */
export function Shell({ children }: { readonly children: ReactNode }) {
  const view = useNexus((state) => state.view);
  const mode = useNexus((state) => state.mode);
  const [menuOpen, setMenuOpen] = useState(false);

  const item = (icon: IconName, label: string, active: boolean, go: () => void) => (
    <li key={label}>
      <button type="button" className={styles.navItem} aria-current={active ? "page" : undefined} onClick={() => { go(); setMenuOpen(false); }}>
        <Icon name={icon} />
        {label}
      </button>
    </li>
  );

  return (
    <div className={styles.shell} data-view={view} onKeyDown={(event) => event.key === "Escape" && setMenuOpen(false)}>
      <header className={styles.topbar}>
        <button type="button" className={`${styles.iconButton} ${styles.menuButton}`} aria-expanded={menuOpen} aria-controls="nexus-sidebar" aria-label={menuOpen ? "Close menu" : "Open menu"} onClick={() => setMenuOpen(!menuOpen)}>
          <Icon name={menuOpen ? "close" : "menu"} />
        </button>
        <button type="button" className={styles.brand} onClick={navigate.home}>NEXUS 3D</button>
        <div className={styles.topbarSlot} />
        <ThemeButton />
      </header>
      <aside id="nexus-sidebar" className={styles.sidebar} data-open={menuOpen}>
        <nav aria-label="Main">
          <ul>
            {item("home", "Dashboard", false, navigate.home)}
            {MODES.map((id) => item(id, LESSONS[id].title, view === "workspace" && mode === id, () => navigate.mode(id)))}
            {item("search", "File search", view === "search", () => navigate.view("search"))}
            {item("history", "Operation history", view === "history", () => navigate.view("history"))}
            {item("learn", "Learning center", view === "learn", () => navigate.learn(mode))}
          </ul>
        </nav>
        {view === "workspace" && <Outline />}
      </aside>
      {menuOpen && <div className={styles.scrim} onClick={() => setMenuOpen(false)} />}
      {children}
    </div>
  );
}
