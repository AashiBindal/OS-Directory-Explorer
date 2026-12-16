import { MODES } from "../core/types";
import type { StructureMode } from "../core/types";
import { store } from "./store";
import type { View } from "./store";

/** Views live in the URL hash, so Back, Forward and shared links all work. */

const go = (hash: string) => {
  window.location.hash = hash;
};

export const navigate = {
  home: () => go("/"),
  mode: (mode: StructureMode) => go(`/${mode}`),
  view: (view: Exclude<View, "home" | "workspace">) => go(`/${view}`),
  learn: (mode: StructureMode) => go(`/learn/${mode}`),
};

export function applyHash(): void {
  const [first, second] = window.location.hash.replace(/^#\/?/, "").split("/");
  const mode = MODES.find((item) => item === first);
  if (mode) store.setMode(mode);
  else if (first === "search" || first === "history") store.setView(first);
  else if (first === "learn") {
    const topic = MODES.find((item) => item === second);
    if (topic) store.setMode(topic, "learn");
    else store.setView("learn");
  } else store.setView("home");
}

/** Keep the URL in step when the structure changes from inside the workspace. */
export function syncHash(): void {
  const { view, mode } = store.getState();
  const hash = view === "home" ? "" : view === "workspace" ? `#/${mode}` : view === "learn" ? `#/learn/${mode}` : `#/${view}`;
  const current = window.location.hash;
  if (current !== hash && !(hash === "" && (current === "#/" || current === "" || !current.startsWith("#/")))) window.history.replaceState(null, "", hash || "#/");
}
