const PATHS = {
  home: "M3 9.5 10 3l7 6.5V17h-5v-4.5H8V17H3z",
  single: "M3 5h14v3H3zM4.5 12v4M10 12v4M15.5 12v4",
  "two-level": "M7.5 3h5v3h-5zM3 10h5v3H3zM12 10h5v3h-5zM10 6v2M5.5 10V8h9v2M5.5 13v4M14.5 13v4",
  tree: "M3 3h5v3H3zM5.5 6v9.5H10M5.5 10H10M10 8.5h6v3h-6zM10 14h6v3h-6z",
  graph: "M8 3h4v3.5H8zM3 13.5h4V17H3zM13 13.5h4V17h-4zM9 6.5 5.5 13.5M11 6.5l3.5 7M7 15.25h6",
  search: "M8.5 3a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11zM12.5 12.5 17 17",
  history: "M3.5 6.5A7.5 7.5 0 1 1 2.7 12M3 3v4h4M10 6v4.5l3 2",
  learn: "M10 5.5C8 4 5.5 3.7 2.5 4v11.5c3-.3 5.5 0 7.5 1.5 2-1.5 4.5-1.8 7.5-1.5V4c-3-.3-5.5 0-7.5 1.5zM10 5.5V17",
  folder: "M2.5 4.5h5l2 2.5h8v9h-15z",
  file: "M5 2.5h6.5L15 6v11.5H5zM11.5 2.5V6H15",
  link: "M8.5 11.5 11.5 8.5M7 9.5 5 11.5a2.5 2.5 0 0 0 3.5 3.5l2-2M9.5 7l2-2A2.5 2.5 0 0 1 15 8.5l-2 2",
  undo: "M7 4 3 8l4 4M3 8h9a4.5 4.5 0 0 1 0 9H8",
  redo: "m13 4 4 4-4 4M17 8H8a4.5 4.5 0 0 0 0 9h4",
  reset: "M16.5 6.5A7.5 7.5 0 1 0 17.3 12M17 3v4h-4",
  sun: "M10 6.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM10 2v1.5M10 16.5V18M2 10h1.5M16.5 10H18M4.3 4.3l1.1 1.1M14.6 14.6l1.1 1.1M4.3 15.7l1.1-1.1M14.6 5.4l1.1-1.1",
  moon: "M16.5 11.7A7 7 0 0 1 8.3 3.5a7 7 0 1 0 8.2 8.2z",
  edit: "M13 3.5 16.5 7 7 16.5H3.5V13zM11 5.5 14.5 9",
  plus: "M10 4v12M4 10h12",
  minus: "M4 10h12",
  left: "M7 4 3 8l4 4M3 8h7a6 6 0 0 1 6 6v2",
  right: "m13 4 4 4-4 4M17 8h-7a6 6 0 0 0-6 6v2",
  fit: "M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4",
  pan: "M10 2.5v15M2.5 10h15M8 4.5l2-2 2 2M8 15.5l2 2 2-2M4.5 8l-2 2 2 2M15.5 8l2 2-2 2",
  expand: "m5 8 5-5 5 5M5 12l5 5 5-5",
  collapse: "m5 3 5 5 5-5M5 17l5-5 5 5",
  chevron: "m7 4 6 6-6 6",
  up: "M10 16V4M5 9l5-5 5 5",
  menu: "M3 5h14M3 10h14M3 15h14",
  close: "m5 5 10 10M15 5 5 15",
  check: "m4 10.5 4 4 8-9",
  block: "M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM5 5l10 10",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 18 }: { readonly name: IconName; readonly size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={PATHS[name]} />
    </svg>
  );
}
