import { CATEGORIES } from "@curio/contracts";
import {
  IconBowlSpoon,
  IconBus,
  IconMoon,
  IconMountain,
  IconSofa,
  type Icon,
} from "@tabler/icons-react";
import { useId } from "react";
import { CATEGORY_NAMES, type Category } from "@/shared/categories";
import kinds from "@/shared/ui/categories.module.css";
import { useDescribed } from "@/shared/ui/fields";
import styles from "./CategorySelect.module.css";

const ICONS: Record<Category, Icon> = {
  going_out: IconMoon,
  food: IconBowlSpoon,
  day_trips: IconBus,
  outdoors: IconMountain,
  chilled: IconSofa,
};

/** The kind of plan, one of five. */
export function CategorySelect({
  value,
  onChange,
  error,
}: {
  value: Category | "";
  onChange: (category: Category) => void;
  error?: string;
}) {
  const { control, messages } = useDescribed({ error });
  const labelId = useId();
  return (
    <div className={styles.field}>
      <p id={labelId} className={styles.label}>
        Category
      </p>
      <div
        {...control}
        role="radiogroup"
        aria-labelledby={labelId}
        className={styles.choices}
      >
        {CATEGORIES.map((category) => {
          const CategoryIcon = ICONS[category];
          return (
            <label
              key={category}
              className={`${styles.choice} ${kinds[category]}`}
            >
              <input
                type="radio"
                name="category"
                value={category}
                checked={value === category}
                onChange={() => onChange(category)}
              />
              <CategoryIcon aria-hidden="true" />
              {CATEGORY_NAMES[category]}
            </label>
          );
        })}
      </div>
      {messages}
    </div>
  );
}
