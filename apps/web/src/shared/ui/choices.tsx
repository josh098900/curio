import { useId, type ComponentProps, type ReactNode } from "react";
import { CATEGORY_NAMES, type Category } from "../categories";
import kinds from "./categories.module.css";
import { CategoryIcon } from "./CategoryIcon";
import styles from "./choices.module.css";
import { useDescribed } from "./fields";

/** A question answered with chips: one of them, or any number with `many`. */
export function Choices({
  label,
  hint,
  error,
  many,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  many?: boolean;
  children: ReactNode;
}) {
  const { control, messages } = useDescribed({ hint, error });
  const labelId = useId();
  return (
    <div className={styles.field}>
      <p id={labelId} className={styles.label}>
        {label}
      </p>
      <div
        {...control}
        role={many ? "group" : "radiogroup"}
        aria-labelledby={labelId}
        className={styles.choices}
      >
        {children}
      </div>
      {messages}
    </div>
  );
}

/** A chip round a radio button, or a checkbox where there can be many. */
export function Choice({
  type = "radio",
  className = "",
  children,
  ...input
}: ComponentProps<"input"> & { type?: "radio" | "checkbox" }) {
  return (
    <label className={`${styles.choice} ${className}`}>
      <input type={type} {...input} />
      {children}
    </label>
  );
}

/** A kind of plan as a chip, which fills with its colour. */
export function CategoryChoice({
  category,
  ...input
}: Omit<ComponentProps<typeof Choice>, "className" | "children"> & {
  category: Category;
}) {
  return (
    <Choice {...input} value={category} className={kinds[category]}>
      <CategoryIcon category={category} />
      {CATEGORY_NAMES[category]}
    </Choice>
  );
}
