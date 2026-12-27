import type { ReactNode } from "react";
import styles from "./StateMessage.module.css";

type Message = {
  /** An outline icon, shown large in a frame. */
  icon: ReactNode;
  /** The icon's colour, for what went wrong, needs doing or isn't available. The words say it too. */
  tone?: "tinted" | "error" | "warning" | "quiet";
  title: string;
  /** The title's heading level: 1 on a page of its own, lower inside one. */
  level?: 1 | 2;
  children?: ReactNode;
  /** What to do next: a button or link, such as "Back to Discover", or two. */
  action?: ReactNode;
};

function StateMessage({
  icon,
  tone = "tinted",
  title,
  level = 1,
  children,
  action,
  alert,
}: Message & { alert?: boolean }) {
  const Heading = `h${level}` as const;
  return (
    <section role={alert ? "alert" : undefined} className={styles.message}>
      <span className={`${styles.icon} ${styles[tone]}`}>{icon}</span>
      <Heading className={styles.title}>{title}</Heading>
      {children && <p className={styles.text}>{children}</p>}
      {action}
    </section>
  );
}

/** What a list or page shows when there's nothing in it, such as "Nothing on near you yet". */
export function EmptyState(message: Message) {
  return <StateMessage {...message} />;
}

/** What a page shows when something failed. It's an alert, so it's announced (WEB-UI-09). */
export function ErrorState(message: Message) {
  return <StateMessage tone="error" {...message} alert />;
}
