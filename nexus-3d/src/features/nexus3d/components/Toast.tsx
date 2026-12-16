"use client";

import { useEffect } from "react";
import { useNexus } from "../state/hooks";
import { store } from "../state/store";
import styles from "../styles/app.module.css";
import { Icon } from "./Icon";

export function Toast() {
  const notice = useNexus((state) => state.notice);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(store.dismissNotice, notice.tone === "error" ? 9000 : 4500);
    return () => clearTimeout(timer);
  }, [notice]);
  return (
    <div className={styles.toasts} role="status">
      {notice && (
        <div key={notice.id} className={styles.toast} data-tone={notice.tone}>
          <Icon name={notice.tone === "error" ? "block" : "check"} />
          <p>{notice.message}</p>
          <button type="button" onClick={store.dismissNotice} aria-label="Dismiss"><Icon name="close" size={14} /></button>
        </div>
      )}
    </div>
  );
}
