import type { ReactNode } from "react";
import styles from "./Badges.module.css";
import { PixelIcon } from "./pixel";

/** What Curio has checked, in words as well as its tick: someone's ID, or a hostel. */
export function VerifiedBadge({ hostel = false }: { hostel?: boolean }) {
  return (
    <p className={styles.chip}>
      <span className={styles.tick}>
        <PixelIcon name="tick" />
      </span>
      {hostel ? "Verified hostel" : "ID verified"}
    </p>
  );
}

/** An age band as people read it: 25–34, with a dash where the database has a hyphen. */
export function ageRange(band: string): string {
  return band.replace("-", "–");
}

/** A state in a word or two, such as Full. */
export function StatusChip({ children }: { children: ReactNode }) {
  return <p className={styles.chip}>{children}</p>;
}

/** An age band in place of an age. */
export function AgeBandChip({ band }: { band: string }) {
  return <StatusChip>Age {ageRange(band)}</StatusChip>;
}
