import type { Theme } from "../state/store";

/** Colour carries meaning: blue is a directory, pale is a file, violet is shared. */
export interface ScenePalette {
  readonly folderBack: string;
  readonly folderFront: string;
  readonly sharedBack: string;
  readonly sharedFront: string;
  readonly file: string;
  readonly sharedFile: string;
  readonly fileInk: string;
  readonly paper: string;
  readonly deck: string;
  readonly deckEdge: string;
  readonly deckText: string;
  readonly deckOpacity: number;
  readonly edge: string;
  readonly edgeShared: string;
  readonly edgePath: string;
  readonly alert: string;
  readonly here: string;
  readonly additive: boolean;
  readonly environment: number;
}

export const PALETTES: Record<Theme, ScenePalette> = {
  dark: {
    folderBack: "#1a45d8", folderFront: "#2f74ff", sharedBack: "#5c22d6", sharedFront: "#8c4dff",
    file: "#cfe0ff", sharedFile: "#c9a8ff", fileInk: "#10205c", paper: "#dbe6ff",
    deck: "#1c2f86", deckEdge: "#5f86ff", deckText: "#a9c0ff", deckOpacity: 0.42,
    edge: "#3f8dff", edgeShared: "#a35cff", edgePath: "#4ff0ff", alert: "#ff4f7b", here: "#4ff0ff",
    additive: true, environment: 0.5,
  },
  light: {
    folderBack: "#2453dc", folderFront: "#4f86ff", sharedBack: "#6d35dd", sharedFront: "#9a66f5",
    file: "#ffffff", sharedFile: "#e6d8ff", fileInk: "#1c2f78", paper: "#ffffff",
    deck: "#b9c8f5", deckEdge: "#5573d6", deckText: "#2b3f8f", deckOpacity: 0.55,
    edge: "#3d6ff0", edgeShared: "#8a3df0", edgePath: "#0093b8", alert: "#d81e51", here: "#0093b8",
    additive: false, environment: 0.95,
  },
};
