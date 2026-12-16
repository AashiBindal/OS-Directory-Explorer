
# NEXUS 3D

Interactive File System & Directory Architecture Simulator. An Operating Systems project built with Next.js, TypeScript and Three.js.

## Run it

Needs Node.js 20.9 or newer.

```bash
npm install
npm run dev        # http://localhost:3000/nexus3d
```

| Command | What it does |
| --- | --- |
| `npm run build` then `npm start` | Production build and server |
| `npm run typecheck` | TypeScript check |
| `npm run lint` | ESLint |
| `npm test` | Filesystem engine tests |

## Add it to an existing Next.js project

1. Copy `src/features/nexus3d` and `src/app/nexus3d` into your `src` folder.
2. Run `npm install three` and `npm install -D @types/three`.
3. Open `/nexus3d`.

It needs the App Router and the `@/*` path alias. Without the alias, change the one import in `src/app/nexus3d/page.tsx`. All styles are CSS Modules, so your existing styles are not affected.

## How it is organised

```
src/features/nexus3d
  core/        Filesystem engine. Plain TypeScript, no React.
    types        Nodes, directory entries (edges), errors
    graph        Queries: paths, reachability, topological sort
    rules        Name validation and the rules of each structure
    operations   Create, rename, move, link, remove, cycle detection
    commands     The command interpreter used by the terminal and buttons
    layout       Places each directory level on its own deck
    datasets     Example data
  state/       Store: one simulation per structure, undo, log, saving
  scene/       Three.js scene: folders, files, decks, arrows, camera
  components/  React interface
  content/     Lesson text and the comparison table
```

A button never edits data directly. It builds a command such as `move "/a.txt" "/docs"`, the interpreter checks it and returns a new filesystem, the store saves the old one for undo, and the 3D scene animates to the new layout.

## The data model

A node (file or directory) has a unique ID but no name. Names live in directory entries: "directory P lists node C as N". This is how UNIX inodes and hard links work.

| Structure | Rule enforced |
| --- | --- |
| Single-level | Files only, all in one directory |
| Two-level | The MFD holds users only; each UFD holds files only |
| Tree | Any depth, exactly one entry per node |
| Acyclic graph | Any number of entries per node, and no cycles |

**Cycle detection.** Adding parent → child creates a cycle exactly when the child can already reach the parent. `detectCycle` runs a depth-first search from the child before every link or move, and returns the offending path so the scene can draw it in red.

**Deleting in the graph.** Removing an entry removes one reference. The item is destroyed only when its last reference goes.

Fonts: Saira and JetBrains Mono, both under the SIL Open Font License.
