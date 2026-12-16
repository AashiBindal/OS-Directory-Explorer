import styles from "../styles/stage.module.css";

/** A CSS 3D folder that opens while the scene loads. */
export function Loader() {
  return (
    <div className={styles.loader} role="status">
      <div className={styles.loaderFolder} aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
      <p>Mounting file system</p>
    </div>
  );
}
