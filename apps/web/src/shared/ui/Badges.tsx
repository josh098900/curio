import styles from "./Badges.module.css";
import { PixelIcon } from "./pixel";

/** ID verified, in words as well as its tick. */
export function VerifiedBadge() {
  return (
    <p className={styles.chip}>
      <span className={styles.tick}>
        <PixelIcon name="tick" />
      </span>
      ID verified
    </p>
  );
}

/** An age band as people read it: 25–34, with a dash where the database has a hyphen. */
export function ageRange(band: string): string {
  return band.replace("-", "–");
}

/** An age band in place of an age. */
export function AgeBandChip({ band }: { band: string }) {
  return <p className={styles.chip}>Age {ageRange(band)}</p>;
}
