import { IconArrowLeft } from "@tabler/icons-react";
import type { ReactNode } from "react";
import { Link } from "@/shared/ui/Link";
import styles from "./ProfilePage.module.css";

/**
 * S07, S08, S18 and S32, drawn without the tab bar: a way back, the step and its progress
 * bar during onboarding, then a panel with the heading, a line under it and the form, whose button
 * sits at the foot of the screen. S18's heading changes with the check, so it brings its own.
 */
export function ProfilePage({
  back,
  step,
  title,
  subtitle,
  children,
}: {
  back?: string;
  /** Where onboarding is, such as 1 of 2. */
  step?: { at: number; of: number };
  title?: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <div className={styles.page}>
      <div className={styles.top}>
        {back && (
          <Link href={back} className={styles.back}>
            <IconArrowLeft aria-hidden="true" />
            <span className="visually-hidden">Back</span>
          </Link>
        )}
        {step && (
          <p className={styles.step}>
            {step.at} of {step.of}
          </p>
        )}
      </div>
      {step && (
        <div aria-hidden="true" className={styles.progress}>
          {Array.from({ length: step.of }, (_, i) => (
            <span key={i} className={i < step.at ? styles.done : undefined} />
          ))}
        </div>
      )}
      <div className={styles.panel}>
        {title && <h1 className={styles.title}>{title}</h1>}
        {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
        {children}
      </div>
    </div>
  );
}
