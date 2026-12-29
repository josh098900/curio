import type { ReactNode } from "react";
import { VerifyFirst, type Standing } from "@/shared/ui/VerifyFirst";
import styles from "./VerifiedGuard.module.css";

/**
 * Shows what only verified people can use, such as hosting and chat, and to anyone else the way to
 * verify in its place, or why they can't. It only saves them a refusal: the database checks every
 * call.
 */
export function VerifiedGuard({
  standing,
  title,
  next,
  children,
}: {
  standing: Standing;
  /** What verifying is for here. */
  title?: string;
  /** This page, to come back to once verified. */
  next: string;
  children: ReactNode;
}) {
  if (standing === "verified") return children;
  return (
    <div className={styles.panel}>
      <VerifyFirst standing={standing} title={title} next={next} />
    </div>
  );
}
