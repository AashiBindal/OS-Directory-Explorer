import { isShared } from "../core/graph";
import { layoutGraph } from "../core/layout";
import { nodeName } from "../core/rules";
import type { CycleEvidence, FsGraph, StructureMode } from "../core/types";
import styles from "../styles/diagram.module.css";

interface Props {
  readonly graph: FsGraph;
  readonly mode: StructureMode;
  readonly label: string;
  /** Small previews drop the text. */
  readonly compact?: boolean;
  readonly activeId?: string | null;
  readonly cycle?: CycleEvidence | null;
  readonly onSelect?: (nodeId: string) => void;
}

/** 2D drawing of a filesystem, from the same layout as the 3D scene. */
export function DiagramSvg({ graph, mode, label, compact = false, activeId = null, cycle = null, onSelect }: Props) {
  const { placements, entries } = layoutGraph(graph, mode, undefined, true);
  const sx = compact ? 6.5 : 44;
  const sy = compact ? 27 : 122;
  const at = (id: string) => {
    const spot = placements.get(id);
    return { x: (spot?.x ?? 0) * sx, y: (spot?.level ?? 0) * sy };
  };
  const points = [...placements.keys()].map(at);
  const padX = compact ? 14 : 62;
  const left = Math.min(...points.map((point) => point.x)) - padX;
  const width = Math.max(...points.map((point) => point.x)) + padX - left;
  const top = compact ? -10 : -24;
  const height = Math.max(...points.map((point) => point.y)) + (compact ? 10 : 44) - top;
  const r = compact ? 7 : 18;
  const curve = (from: { x: number; y: number }, to: { x: number; y: number }) =>
    `M${from.x} ${from.y + (compact ? r : 40)} C${from.x} ${(from.y + to.y) / 2 + 14}, ${to.x} ${(from.y + to.y) / 2 + 2}, ${to.x} ${to.y - r - (compact ? 0 : 5)}`;

  return (
    <svg className={compact ? styles.compact : styles.diagram} viewBox={`${left} ${top} ${width} ${height}`} style={compact ? undefined : { minWidth: Math.min(width, 620), maxWidth: width * 1.15 }} role="img" aria-label={label}>
      {entries.map((entry) => {
        const tone = cycle?.entryIds.includes(entry.id) ? "alert" : isShared(graph, entry.childId) ? "shared" : "normal";
        const end = at(entry.childId);
        return (
          <g key={entry.id} data-tone={tone} className={styles.edge}>
            <path d={curve(at(entry.parentId), end)} />
            {!compact && <path className={styles.arrow} d={`M${end.x - 4} ${end.y - r - 7} L${end.x} ${end.y - r - 1} L${end.x + 4} ${end.y - r - 7}`} />}
          </g>
        );
      })}
      {cycle && cycle.fromId !== cycle.toId && (
        <path className={styles.rejected} d={`M${at(cycle.fromId).x - r} ${at(cycle.fromId).y} C${left + 8} ${at(cycle.fromId).y}, ${left + 8} ${at(cycle.toId).y}, ${at(cycle.toId).x - r} ${at(cycle.toId).y}`} />
      )}
      {[...placements.keys()].map((id) => {
        const { x, y } = at(id);
        const directory = graph.nodes[id].kind === "directory";
        const name = nodeName(graph, mode, id);
        return (
          <g key={id} transform={`translate(${x} ${y})`} className={styles.node} data-kind={directory ? "directory" : "file"} data-shared={isShared(graph, id)} data-active={id === activeId} onClick={onSelect && (() => onSelect(id))} style={onSelect ? { cursor: "pointer" } : undefined}>
            {directory ? (
              <path d={compact ? "M-8 -6h6l2 2h8v10h-16z" : "M-19 -15h14l5 6h19v24h-38z"} />
            ) : (
              <path d={compact ? "M-4.5 -6h6l3 3v9h-9z" : "M-12 -16h16l8 8v24h-24z"} />
            )}
            {!compact && (
              <text y={33} textAnchor="middle">
                {name.length > 14 ? `${name.slice(0, 13)}…` : name}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
