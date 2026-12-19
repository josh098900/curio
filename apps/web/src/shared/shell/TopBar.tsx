import type { ReactNode } from "react";
import styles from "./TopBar.module.css";

/**
 * The bar across the top of the app and its signed-out pages: dusk's violet sky over sunset bands
 * and a half-set sun by day, a starry night sky by night. The sky is drawn in CSS and stays still.
 * `sticky` keeps it at the top on desktop while the page scrolls.
 */
export function TopBar({
  children,
  sticky,
  className = "",
}: {
  children: ReactNode;
  sticky?: boolean;
  className?: string;
}) {
  return (
    <header
      className={`${styles.bar} ${sticky ? styles.sticky : ""} ${className}`}
    >
      <span aria-hidden="true" className={styles.sky}>
        {[0, 1, 2, 3, 4].map((star) => (
          <span key={star} className={styles.star} />
        ))}
        <svg
          viewBox="0 0 14 4"
          shapeRendering="crispEdges"
          className={styles.sun}
        >
          <path d="M4 0h6v1h-6zM2 1h10v1h-10zM1 2h12v1h-12zM0 3h14v1h-14z" />
        </svg>
      </span>
      {children}
    </header>
  );
}
