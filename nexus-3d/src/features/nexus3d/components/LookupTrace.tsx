import { plural } from "../core/format";
import { resolvePath } from "../core/path";
import type { FsGraph } from "../core/types";
import styles from "../styles/pages.module.css";

/** Shows each directory scanned while resolving a path, entry by entry. */
export function LookupTrace({ graph, path }: { readonly graph: FsGraph; readonly path: string }) {
  const result = resolvePath(graph, [], path);
  if (!result.ok) return <p className={styles.error} role="status">{result.error.message}</p>;
  const { steps } = result.value;
  const checks = steps.reduce((sum, step) => sum + step.examined.length, 0);
  return (
    <div className={styles.trace}>
      <ol>
        {steps.map((step) => (
          <li key={step.directoryPath}>
            <p>Scan <code>{step.directoryPath}</code> for <code>{step.wanted}</code></p>
            <ul>{step.examined.map((name) => <li key={name} data-match={name === step.wanted}>{name}</li>)}</ul>
          </li>
        ))}
      </ol>
      <p>{steps.length === 0 ? "That is the root, so nothing needs to be scanned." : `Found after scanning ${plural(steps.length, "directory", "directories")} and checking ${plural(checks, "entry", "entries")}.`}</p>
    </div>
  );
}
