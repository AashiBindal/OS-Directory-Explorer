import type { DirEntry, FsGraph, FsNode, StructureMode } from "./types";

/** Seed data. A number is a file size in KB; an object is a directory. */
interface Folder {
  readonly [name: string]: number | Folder;
}

interface Link {
  readonly target: string;
  readonly into: string;
  readonly as?: string;
}

const FIRST_DAY = Date.UTC(2026, 7, 3, 4, 30);

export function buildGraph(tree: Folder, links: readonly Link[] = [], idFor: (path: string) => string = (path) => `s:${path}`): FsGraph {
  const rootId = idFor("/");
  const nodes: Record<string, FsNode> = { [rootId]: { id: rootId, kind: "directory", size: 0, createdAt: new Date(FIRST_DAY).toISOString() } };
  const entries: DirEntry[] = [];
  const ids = new Map<string, string>([["/", rootId]]);
  let order = 0;
  const add = (folder: Folder, parentPath: string, parentId: string) => {
    for (const [name, value] of Object.entries(folder)) {
      const path = parentPath === "/" ? `/${name}` : `${parentPath}/${name}`;
      const id = idFor(path);
      order += 1;
      const isFile = typeof value === "number";
      nodes[id] = {
        id,
        kind: isFile ? "file" : "directory",
        size: isFile ? Math.round(value * 1024) : 0,
        createdAt: new Date(FIRST_DAY + order * 93_600_000 + order * 847_000).toISOString(),
      };
      entries.push({ id: `e:${parentId}>${id}`, parentId, childId: id, name });
      ids.set(path, id);
      if (!isFile) add(value, path, id);
    }
  };
  add(tree, "/", rootId);
  for (const link of links) {
    const childId = ids.get(link.target);
    const parentId = ids.get(link.into);
    if (!childId || !parentId) throw new Error(`Bad seed link ${link.target} → ${link.into}`);
    entries.push({ id: `e:${parentId}>${childId}`, parentId, childId, name: link.as ?? link.target.slice(link.target.lastIndexOf("/") + 1) });
  }
  return { rootId, nodes, entries };
}

export interface Dataset {
  readonly id: string;
  readonly label: string;
  readonly graph: FsGraph;
}

const EMPTY: Dataset = { id: "empty", label: "Empty", graph: buildGraph({}) };

/** The first dataset of each structure is the one loaded on first visit. */
export const DATASETS: Record<StructureMode, readonly Dataset[]> = {
  single: [
    {
      id: "lab",
      label: "Shared lab computer",
      graph: buildGraph({
        "notes.txt": 12, "syllabus.pdf": 340, "scheduler.c": 18, "paging.py": 9, "timetable.xlsx": 44, "logo.png": 210,
        "resume.pdf": 128, "lab-report.docx": 96, "marks.csv": 6, "deadlock.java": 14, "readme.md": 3, "lecture-04.mp4": 18432,
      }),
    },
    {
      id: "prefixes",
      label: "Names padded to avoid clashes",
      graph: buildGraph({
        "aashi-notes.txt": 12, "aashi-resume.pdf": 128, "aashi-project.js": 22, "rohan-notes.txt": 8, "rohan-resume.pdf": 140,
        "rohan-project.js": 31, "meera-notes.txt": 15, "meera-resume.pdf": 119, "meera-project.js": 27,
      }),
    },
    EMPTY,
  ],
  "two-level": [
    {
      id: "class",
      label: "Three students",
      graph: buildGraph({
        aashi: { "notes.txt": 12, "resume.pdf": 128, "scheduler.c": 18 },
        rohan: { "notes.txt": 8, "paging.py": 9, "photo.png": 850 },
        meera: { "notes.txt": 15, "resume.pdf": 119, "marks.csv": 6, "deadlock.java": 14 },
      }),
    },
    {
      id: "department",
      label: "Department server",
      graph: buildGraph({
        faculty: { "syllabus.pdf": 340, "marks.csv": 11, "exam.docx": 88 },
        admin: { "fees.xlsx": 64, "notice.pdf": 45 },
        library: { "catalogue.csv": 2048, "members.csv": 512 },
        aashi: { "notes.txt": 12, "resume.pdf": 128 },
        rohan: { "notes.txt": 8 },
      }),
    },
    EMPTY,
  ],
  tree: [
    {
      id: "home",
      label: "Student computer",
      graph: buildGraph({
        home: {
          aashi: { "resume.pdf": 128, projects: { "project1.js": 22, "scheduler.c": 18, assets: { "logo.png": 210, "theme.css": 7 } } },
          rohan: { "notes.txt": 8, "paging.py": 9 },
        },
        documents: { "notes.txt": 12, "syllabus.pdf": 340 },
        downloads: { "image.png": 1260, "lecture-04.mp4": 18432 },
      }),
    },
    {
      id: "linux",
      label: "Small Linux system",
      graph: buildGraph({
        bin: { ls: 138, cp: 146, bash: 1183 },
        etc: { "hosts.conf": 1, "passwd": 3, ssh: { "sshd_config.txt": 4 } },
        usr: { lib: { "libc.so": 2048 }, share: { "words.txt": 960 } },
        var: { log: { "system.log": 5120, "boot.log": 76 } },
      }),
    },
    EMPTY,
  ],
  graph: [
    {
      id: "team",
      label: "Team project",
      graph: buildGraph(
        {
          aashi: { "resume.pdf": 128, "os-project": { "report.docx": 96, "scheduler.c": 18, results: { "timings.csv": 42 } } },
          rohan: { "notes.txt": 8 },
          faculty: { "marks.csv": 11, "textbook.pdf": 7340 },
        },
        [
          { target: "/aashi/os-project", into: "/rohan", as: "shared-project" },
          { target: "/aashi/os-project/report.docx", into: "/faculty", as: "to-grade.docx" },
          { target: "/faculty/textbook.pdf", into: "/aashi" },
          { target: "/faculty/textbook.pdf", into: "/rohan" },
        ],
      ),
    },
    {
      id: "libraries",
      label: "Shared code libraries",
      graph: buildGraph(
        {
          apps: { editor: { "editor.exe": 4096 }, player: { "player.exe": 6144 }, camera: { "camera.exe": 3072 } },
          lib: { "ui-kit": { "buttons.so": 512, "fonts.so": 890 }, "codec.so": 2300 },
        },
        [
          { target: "/lib/ui-kit", into: "/apps/editor" },
          { target: "/lib/ui-kit", into: "/apps/player" },
          { target: "/lib/codec.so", into: "/apps/player" },
          { target: "/lib/codec.so", into: "/apps/camera" },
        ],
      ),
    },
    EMPTY,
  ],
};

/**
 * The landing page shows one set of files under four structures. Ids come from
 * the file name alone, so the scene can animate each object to its new place.
 */
const byName = (path: string) => `hero:${path.slice(path.lastIndexOf("/") + 1)}`;

export const HERO_GRAPHS: Record<StructureMode, FsGraph> = {
  single: buildGraph({ "notes.txt": 12, "resume.pdf": 128, "scheduler.c": 18, "paging.py": 9, "photo.png": 850, "report.docx": 96, "marks.csv": 6, "textbook.pdf": 7340 }, [], byName),
  "two-level": buildGraph({
    aashi: { "notes.txt": 12, "resume.pdf": 128, "scheduler.c": 18, "report.docx": 96 },
    rohan: { "paging.py": 9, "photo.png": 850, "marks.csv": 6, "textbook.pdf": 7340 },
  }, [], byName),
  tree: buildGraph({
    aashi: { "notes.txt": 12, "resume.pdf": 128, project: { "scheduler.c": 18, "paging.py": 9, "report.docx": 96 } },
    rohan: { "photo.png": 850, books: { "marks.csv": 6, "textbook.pdf": 7340 } },
  }, [], byName),
  graph: buildGraph(
    {
      aashi: { "notes.txt": 12, "resume.pdf": 128, project: { "scheduler.c": 18, "paging.py": 9, "report.docx": 96 } },
      rohan: { "photo.png": 850, books: { "marks.csv": 6, "textbook.pdf": 7340 } },
    },
    [
      { target: "/aashi/project", into: "/rohan" },
      { target: "/rohan/books/textbook.pdf", into: "/aashi/project" },
    ],
    byName,
  ),
};
