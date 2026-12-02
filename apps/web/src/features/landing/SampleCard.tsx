import { IconMountain, IconShieldCheck } from "@tabler/icons-react";
import styles from "./SampleCard.module.css";

/**
 * S01's example of an activity, drawn as the feed's poster card: a colour field with the
 * category's icon large and faint, the time, the title, the area, the host and the counts, with
 * age bands in place of ages. Nothing in it is real, and it has no Join: it can't be joined, and
 * Get started is the page's one accent button.
 */
export function SampleCard() {
  return (
    <figure aria-labelledby="sample-activity" className={styles.card}>
      <figcaption id="sample-activity" className={styles.example}>
        Example
      </figcaption>
      <IconMountain aria-hidden="true" className={styles.glyph} />
      <p className={styles.time}>7:30 pm</p>
      <p className={styles.title}>Sunset walk to the viewpoint</p>
      <p className={styles.area}>Alfama · 0.8 km away</p>
      <p className={styles.host}>
        <span aria-hidden="true" className={styles.avatar}>
          A
        </span>
        Ana
        <span className={styles.badge}>
          <IconShieldCheck aria-hidden="true" />
          ID verified
        </span>
      </p>
      <p className={styles.counts}>
        4 going · 2 spaces left · <span className={styles.band}>18–24</span>,{" "}
        <span className={styles.band}>25–34</span>
      </p>
    </figure>
  );
}
