import {
  IconCamera,
  IconId,
  IconLock,
  IconShieldCheck,
} from "@tabler/icons-react";
import type { ReactNode } from "react";
import { Link } from "@/shared/ui/Link";
import styles from "./VerifyIdCard.module.css";

/** What the ID check involves and what Curio keeps, for someone who hasn't taken it. */
export function BeforeTheCheck({ startButton }: { startButton: ReactNode }) {
  return (
    <>
      <h1 className={styles.title}>Verify your ID</h1>
      <p>
        Everyone who joins or hosts on Curio has had their ID checked. You only
        do this once, and browsing never needs it.
      </p>
      <h2 className={styles.section}>What&apos;s checked</h2>
      <ul className={styles.list}>
        <li>
          <IconId aria-hidden="true" />
          <span>A photo ID: passport, ID card or driving licence</span>
        </li>
        <li>
          <IconCamera aria-hidden="true" />
          <span>A selfie, matched to the photo on your ID</span>
        </li>
      </ul>
      <p className={styles.quiet}>
        Stripe runs the check in its own window, which opens next.
      </p>
      <h2 className={styles.section}>What Curio keeps</h2>
      <ul className={styles.list}>
        <li>
          <IconShieldCheck aria-hidden="true" />
          <span>The result, its date and your age band, such as 25–34</span>
        </li>
        <li>
          <IconLock aria-hidden="true" />
          <span>Never your ID images or your date of birth</span>
        </li>
      </ul>
      <p>
        <Link href="/privacy">Read the privacy notice</Link>
      </p>
      {startButton}
      <p className={styles.quiet}>Opens Stripe&apos;s secure check</p>
    </>
  );
}
