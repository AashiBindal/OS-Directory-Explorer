"use client";

import { COMPARISON, LESSONS } from "../content/learning";
import { HERO_GRAPHS } from "../core/datasets";
import { MODES } from "../core/types";
import type { StructureMode } from "../core/types";
import { useNexus } from "../state/hooks";
import { navigate } from "../state/route";
import { MODE_LABELS } from "../state/store";
import styles from "../styles/pages.module.css";
import { DiagramSvg } from "./DiagramSvg";
import { GuidedDemo } from "./GuidedDemo";
import { LookupTrace } from "./LookupTrace";

export function LearnView() {
  const mode = useNexus((state) => state.mode);
  const lesson = LESSONS[mode];
  return (
    <main className={styles.page}>
      <nav className={styles.lessonTabs} aria-label="Lessons">
        {MODES.map((id) => <button key={id} type="button" aria-current={id === mode ? "page" : undefined} onClick={() => navigate.learn(id)}>{MODE_LABELS[id]}</button>)}
      </nav>
      <article key={mode}>
        <header className={styles.lessonHead}>
          <div>
            <h1>{lesson.title}</h1>
            <p className={styles.definition}>{lesson.definition}</p>
            <button type="button" className={styles.primary} onClick={() => navigate.mode(mode)}>Open the 3D simulation</button>
          </div>
        </header>
        <figure className={styles.figure}>
          <DiagramSvg graph={HERO_GRAPHS[mode]} mode={mode} label={`Diagram of a ${lesson.title}`} />
          <figcaption>{mode === "graph" ? "Violet items have more than one parent. Each is stored once." : "Arrows run from a directory to the items it lists."}</figcaption>
        </figure>

        <div className={styles.twoColumns}>
          <section>
            <h2>How directories are organised</h2>
            <p>{lesson.organised}</p>
            <h2>In the real world</h2>
            <p>{lesson.example}</p>
          </section>
          <section>
            <h2>How files are located</h2>
            <p>{lesson.located}</p>
            <LookupTrace graph={HERO_GRAPHS[mode]} path={lesson.tracePath} />
          </section>
        </div>

        <div className={styles.twoColumns}>
          <section><h2>Advantages</h2><ul className={styles.pros}>{lesson.advantages.map((text) => <li key={text}>{text}</li>)}</ul></section>
          <section><h2>Disadvantages</h2><ul className={styles.cons}>{lesson.disadvantages.map((text) => <li key={text}>{text}</li>)}</ul></section>
        </div>

        <section className={styles.block}>
          <h2>Try it</h2>
          <GuidedDemo mode={mode} demo={lesson.demo} />
        </section>
      </article>

      <section className={styles.block}>
        <h2>Compared with the others</h2>
        <p>{lesson.compared}</p>
        <ComparisonTable current={mode} />
      </section>
    </main>
  );
}

function ComparisonTable({ current }: { readonly current: StructureMode }) {
  return (
    <div className={styles.tableWrap} tabIndex={0} role="region" aria-label="Comparison of the four structures">
      <table className={styles.comparison}>
        <thead>
          <tr><td />{MODES.map((mode) => <th key={mode} scope="col" data-current={mode === current}>{MODE_LABELS[mode]}</th>)}</tr>
        </thead>
        <tbody>
          {COMPARISON.map((row) => (
            <tr key={row.feature}>
              <th scope="row">{row.feature}</th>
              {MODES.map((mode) => <td key={mode} data-current={mode === current}>{row.values[mode]}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
