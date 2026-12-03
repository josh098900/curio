import { IconCheck } from "@tabler/icons-react";
import { Fragment } from "react";
import type { Category, SamplePlan } from "./samples";
import categories from "./categories.module.css";
import styles from "./PosterCard.module.css";

const CATEGORY_NAMES: Record<Category, string> = {
  going_out: "Going out",
  food: "Food",
  day_trips: "Day trips",
  outdoors: "Outdoors",
  chilled: "Chilled",
};

/**
 * A plan as the feed's card: no picture, the time and the title set huge on the category's colour,
 * then the counts with age bands in place of ages, and the host. The category is named in words
 * too, so its colour is never the only sign. It has no Join: a sample can't be joined.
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
  const [clock, half] = plan.time.split(" ");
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
        <span className={styles.half}>{half}</span>
      </p>
      <p id={titleId} className={styles.title}>
        {plan.title}
      </p>
      <p className={styles.counts}>
        <span>
          <strong>{plan.going} going</strong>, {plan.spacesLeft} spaces left
        </span>
        <span className={styles.bands}>
          {plan.ageBands.map((band, i) => (
            <Fragment key={band}>
              {i > 0 && <span className="visually-hidden">, </span>}
              <span className={styles.outline}>{band}</span>
            </Fragment>
          ))}
        </span>
      </p>
      <p className={styles.host}>
        <span aria-hidden="true" className={styles.avatar}>
          {plan.host[0]}
          <span className={styles.tick}>
            <IconCheck />
          </span>
        </span>
        Hosted by {plan.host}
        <span className={styles.outline}>ID verified</span>
      </p>
    </div>
  );
}
