"use client";

import { useNexus } from "../state/hooks";
import { store } from "../state/store";
import styles from "../styles/app.module.css";
import { Icon } from "./Icon";

export function ThemeButton() {
  const theme = useNexus((state) => state.theme);
  const next = theme === "dark" ? "light" : "dark";
  return (
    <button type="button" className={styles.iconButton} onClick={store.toggleTheme} title={`Use ${next} theme`} aria-label={`Use ${next} theme`}>
      <Icon name={theme === "dark" ? "sun" : "moon"} />
    </button>
  );
}
