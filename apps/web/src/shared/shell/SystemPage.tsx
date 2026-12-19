import type { ReactNode } from "react";
import { Fire, Pine, Tent } from "../ui/pixel";
import styles from "./SystemPage.module.css";
import { TopBar } from "./TopBar";
import { Wordmark } from "./Wordmark";

/**
 * The layout sign-in, S53, S54 and S56 share: the top bar with the wordmark, a message or form on
 * a panel in the middle of the screen, and links at the foot, on the ground of a little campsite.
 * Inside the app shell the shell's own top bar shows the wordmark, so this one goes.
 */
export function SystemPage({
  children,
  footer,
}: {
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className={styles.page}>
      <TopBar className={styles.header}>
        <Wordmark />
      </TopBar>
      <div className={styles.body}>
        <div className={styles.panel}>{children}</div>
      </div>
      {footer && (
        <footer className={styles.footer}>
          <div aria-hidden="true" className={styles.camp}>
            <span>
              <Pine className={styles.pine} />
              <Pine className={styles.pine} />
            </span>
            <span>
              <Tent className={styles.tent} />
              <Fire className={styles.fire} />
            </span>
            <span>
              <Pine className={styles.pine} />
              <Pine className={styles.pine} />
            </span>
          </div>
          <div className={styles.ground}>{footer}</div>
        </footer>
      )}
    </div>
  );
}
