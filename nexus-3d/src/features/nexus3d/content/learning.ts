import { buildGraph } from "../core/datasets";
import type { FsGraph, StructureMode } from "../core/types";

export interface DemoStep {
  readonly command: string;
  readonly note: string;
}

export interface Lesson {
  readonly title: string;
  readonly short: string;
  readonly definition: string;
  readonly organised: string;
  readonly located: string;
  /** A path traced against the diagram to show the cost of a lookup. */
  readonly tracePath: string;
  readonly example: string;
  readonly advantages: readonly string[];
  readonly disadvantages: readonly string[];
  readonly compared: string;
  readonly demo: { readonly intro: string; readonly graph: FsGraph; readonly steps: readonly DemoStep[] };
}

export const LESSONS: Record<StructureMode, Lesson> = {
  single: {
    title: "Single-level directory",
    short: "Every file sits in one shared directory.",
    definition: "The whole system has one directory, and every file from every user is listed in it. A file's name is its full address.",
    organised: "There are no subdirectories and no grouping. The directory is a flat list of names, each pointing to one file.",
    located: "The system scans the one list until the name matches. With n files, a simple linear search checks up to n entries.",
    tracePath: "/photo.png",
    example: "Early systems such as CP/M on floppy disks, and simple devices today: many cameras and data loggers write everything into one folder.",
    advantages: ["Simple to build and understand", "Short paths, because the name is the path", "Quick to search when there are few files"],
    disadvantages: ["Two users can't both have a notes.txt", "No way to group related files", "Searching slows down as the list grows", "No separation between users"],
    compared: "It is the simplest of the four and the only one without directories inside directories. The two-level structure exists to fix its naming conflicts.",
    demo: {
      intro: "Two students share one computer. Watch what happens when both want the same filename.",
      graph: buildGraph({ "syllabus.pdf": 340, "marks.csv": 6 }),
      steps: [
        { command: "touch notes.txt 12KB", note: "Aashi saves her notes." },
        { command: "touch notes.txt 8KB", note: "Rohan saves his, and the name is already taken." },
        { command: "touch rohan-notes.txt 8KB", note: "The usual workaround: put your name in the filename." },
        { command: "mkdir rohan", note: "A folder would help, but this structure has none." },
      ],
    },
  },
  "two-level": {
    title: "Two-level directory",
    short: "Each user gets a separate directory.",
    definition: "A master file directory (MFD) lists the users. Each user has one user file directory (UFD) that holds their files.",
    organised: "Exactly two levels of directories: the MFD at the top and one UFD per user below it. A UFD can contain files but not more directories.",
    located: "The system finds the user in the MFD, then the file in that user's UFD. Only that user's files are scanned, not everyone's.",
    tracePath: "/rohan/photo.png",
    example: "Early multi-user time-sharing systems gave every account one private directory. A shared server with one flat folder per customer works the same way.",
    advantages: ["Different users can reuse the same filename", "Faster search, because only one user's list is scanned", "Users are isolated from each other"],
    disadvantages: ["A user can't group files into subfolders", "Sharing between users is awkward", "A user still can't reuse a name within their own directory"],
    compared: "It solves the single-level naming conflict between users. It stops there, though: only the tree lets a user create folders of their own.",
    demo: {
      intro: "The same two students, now with a directory each.",
      graph: buildGraph({ aashi: { "notes.txt": 12 } }),
      steps: [
        { command: "mkdir rohan", note: "The system adds a second user to the MFD." },
        { command: "touch /rohan/notes.txt 8KB", note: "The same filename now works, because the full paths differ." },
        { command: "mkdir /rohan/projects", note: "Rohan wants a subfolder, but the structure stops at two levels." },
        { command: "touch stray.txt", note: "A file can't live in the MFD, because it belongs to no user." },
      ],
    },
  },
  tree: {
    title: "Tree-structured directory",
    short: "Directories can contain directories, to any depth.",
    definition: "Directories form a hierarchy that starts at one root. Any directory can hold files and more directories, and every item has exactly one parent.",
    organised: "Users create subdirectories wherever they like. Because each item has one parent, exactly one absolute path leads to it.",
    located: "The system walks the path one directory at a time from the root, or from the current directory for a relative path. The cost depends on depth and on how many entries each directory holds.",
    tracePath: "/rohan/books/textbook.pdf",
    example: "Folders on Windows drives, and the directory hierarchy that macOS and Linux users see under /.",
    advantages: ["Files can be grouped by project, type or owner", "Names can repeat in different directories", "Absolute and relative paths both work", "Scales to very large numbers of files"],
    disadvantages: ["A file can't belong to two directories", "Sharing means copying, and copies drift apart", "Deeply nested paths become long"],
    compared: "It removes the two-level limit on depth. Its one-parent rule is what separates it from the acyclic graph, where an item can have several parents.",
    demo: {
      intro: "Build a nested folder, then try something a tree must refuse.",
      graph: buildGraph({ aashi: { "notes.txt": 12 }, rohan: { "marks.csv": 6 } }),
      steps: [
        { command: "mkdir /aashi/project", note: "A folder inside a folder." },
        { command: "move /aashi/notes.txt /aashi/project", note: "Moving changes the path, not the file." },
        { command: "move /aashi /aashi/project", note: "A folder can't be placed inside itself." },
        { command: "link /aashi/project /rohan", note: "Rohan wants to share it, but a tree allows one parent only." },
      ],
    },
  },
  graph: {
    title: "Acyclic-graph directory",
    short: "Several directories can share one file or folder.",
    definition: "A tree that also allows sharing. An item can have more than one parent directory, as long as following directories downward never leads back to the start.",
    organised: "Each file or directory is stored once, with a unique ID. Directories hold references to those IDs, so two directories can list the same item, even under different names.",
    located: "The system walks the path as in a tree. The difference is that several paths can arrive at the same item, so a change made through one path is visible through all of them.",
    tracePath: "/rohan/project/textbook.pdf",
    example: "UNIX hard links let one file appear in several directories. Symbolic links and shortcuts give a similar result by storing a path to the target.",
    advantages: ["True sharing: one copy, many locations", "No duplicates to keep in step", "Saves storage", "The same item can have a different name in each place"],
    disadvantages: ["An item can have many paths, which complicates search and backup", "Deleting needs a reference count", "Every new directory link needs a cycle check"],
    compared: "In a tree, each item has one parent and one path. In an acyclic graph it can have several of both. Every tree is an acyclic graph, but a graph with shared items isn't a tree.",
    demo: {
      intro: "Share a project folder, then try to create a loop.",
      graph: buildGraph({ aashi: { project: { "report.docx": 96, code: {} } }, rohan: { "marks.csv": 6 } }),
      steps: [
        { command: "link /aashi/project /rohan", note: "One folder, now with two parents. Nothing is copied." },
        { command: "touch /rohan/project/review.txt 3KB", note: "Rohan adds a file through his path. It appears under Aashi's too." },
        { command: "link /aashi /aashi/project/code", note: "This link would let a path go round forever." },
        { command: "rmdir /aashi/project", note: "Removing one reference leaves the folder alive through the other." },
      ],
    },
  },
};

export interface ComparisonRow {
  readonly feature: string;
  readonly values: Record<StructureMode, string>;
}

export const COMPARISON: readonly ComparisonRow[] = [
  { feature: "Directory levels", values: { single: "One", "two-level": "Two", tree: "Any number", graph: "Any number" } },
  { feature: "Parents per item", values: { single: "One", "two-level": "One", tree: "One", graph: "One or more" } },
  { feature: "Same filename twice", values: { single: "Never", "two-level": "For different users", tree: "In different directories", graph: "In different directories" } },
  { feature: "Grouping files", values: { single: "Not possible", "two-level": "By user only", tree: "Freely", graph: "Freely" } },
  { feature: "Sharing without copying", values: { single: "Everything is shared", "two-level": "No", tree: "No", graph: "Yes, by reference" } },
  { feature: "Paths to one item", values: { single: "One", "two-level": "One", tree: "One", graph: "One or more" } },
  { feature: "Lookup work", values: { single: "Scan all files", "two-level": "Scan users, then one user's files", tree: "Scan each directory on the path", graph: "Scan each directory on the path" } },
  { feature: "Deleting", values: { single: "Remove the file", "two-level": "Remove the file", tree: "Remove the file or whole branch", graph: "Remove a reference; free at zero" } },
  { feature: "Extra check needed", values: { single: "Unique names", "two-level": "Unique names per user", tree: "No folder inside itself", graph: "No cycles" } },
];
