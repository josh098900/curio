import { CATEGORIES } from "@curio/contracts";
import { useId } from "react";
import { CATEGORY_NAMES, type Category } from "@/shared/categories";
import kinds from "@/shared/ui/categories.module.css";
import { CategoryIcon } from "@/shared/ui/CategoryIcon";
import { useDescribed } from "@/shared/ui/fields";
import styles from "./CategorySelect.module.css";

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
        {CATEGORIES.map((category) => (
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
            <CategoryIcon category={category} />
            {CATEGORY_NAMES[category]}
          </label>
        ))}
      </div>
      {messages}
    </div>
  );
}
