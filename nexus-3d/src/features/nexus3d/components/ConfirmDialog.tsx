"use client";

import { useEffect, useRef } from "react";
import { useNexus } from "../state/hooks";
import { store } from "../state/store";
import styles from "../styles/app.module.css";

/** Asks before a button deletes a folder that still has contents. */
export function ConfirmDialog() {
  const pending = useNexus((state) => state.pending);
  const dialog = useRef<HTMLDialogElement>(null);
  const open = pending?.source === "interface";
  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
    if (!open) dialog.current?.close();
  }, [open]);
  return (
    <dialog ref={dialog} className={styles.dialog} aria-labelledby="nexus-confirm" onCancel={(event) => { event.preventDefault(); store.answer(false); }}>
      <h2 id="nexus-confirm">Delete this folder?</h2>
      <p>{open ? pending.message : ""}</p>
      <div>
        <button type="button" onClick={() => store.answer(false)}>Keep it</button>
        <button type="button" className={styles.destroy} onClick={() => store.answer(true)}>Delete folder</button>
      </div>
    </dialog>
  );
}
