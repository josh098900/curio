import type { ReactNode } from "react";
import styles from "./AppShell.module.css";
import { BottomNav, TopNav } from "./Nav";
import { OfflineNotice } from "./online";

/**
 * The frame around every page someone signed in sees: the top bar on desktop, the tab bar on
 * phones, and the offline notice (spec §11, shared foundation).
 */
export function AppShell({
  children,
  profileMenu,
}: {
  children: ReactNode;
  /** Desktop's profile menu, which the app's frame builds. */
  profileMenu?: ReactNode;
}) {
  return (
    <div data-shell>
      <TopNav profileMenu={profileMenu} />
      <OfflineNotice className={styles.notice} />
      <main id="main" className={styles.main}>
        {children}
      </main>
      <BottomNav />
    </div>
  );
}
