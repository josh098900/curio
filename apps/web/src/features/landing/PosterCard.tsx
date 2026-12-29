import { Fragment } from "react";
import { CATEGORY_NAMES } from "@/shared/categories";
import { spacesText } from "@/shared/status";
import { PixelIcon } from "@/shared/ui/pixel";
import type { SamplePlan } from "./samples";
import categories from "./categories.module.css";
import styles from "./PosterCard.module.css";

/**
 * A plan as the feed's card, as it looks at night: no picture, the area in the top line, the time
 * and the title set large in Jersey 10 on the category's colour inside a pixel edge, then the
 * counts with age bands in place of ages, and the host. The category is named in words too, so
 * its colour is never the only sign. It has no Join: a sample can't be joined.
 */
export function PosterCard({
  plan,
  city,
  titleId,
}: {
  plan: SamplePlan;
  city: string;
  titleId?: string;
}) {
  const [clock, amOrPm] = plan.time.split(" ");
  return (
    <div className={`${styles.card} ${categories[plan.category]}`}>
      <p className={styles.top}>
        <span>
          {plan.tomorrow ? "Tomorrow" : "Tonight"} in {city}, {plan.area}
        </span>
        <span className={styles.outline}>{CATEGORY_NAMES[plan.category]}</span>
      </p>
      <p className={styles.time}>
        {clock}
        <span className={styles.half}>{amOrPm}</span>
      </p>
      <p id={titleId} className={styles.title}>
        {plan.title}
      </p>
      <p className={styles.counts}>
        <span>
          <strong>{plan.going} going</strong>
          {plan.spacesLeft > 0 && `, ${spacesText(plan.spacesLeft)}`}
        </span>
        {plan.spacesLeft === 0 && <span className={styles.outline}>Full</span>}
        <span className={styles.bands}>
          {plan.ageBands.map((band, position) => (
            <Fragment key={band}>
              {position > 0 && <span className="visually-hidden">, </span>}
              <span className={styles.outline}>{band}</span>
            </Fragment>
          ))}
        </span>
      </p>
      <p className={styles.host}>
        <span aria-hidden="true" className={styles.avatar}>
          {plan.host[0]}
          <span className={styles.tick}>
            <PixelIcon name="tick" />
          </span>
        </span>
        Hosted by {plan.host}
        <span className={styles.outline}>ID verified</span>
      </p>
    </div>
  );
}
