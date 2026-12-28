import { CATEGORIES } from "@curio/contracts";
import type { Category } from "@/shared/categories";
import { CategoryChoice, Choices } from "@/shared/ui/choices";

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
  return (
    <Choices label="Category" error={error}>
      {CATEGORIES.map((category) => (
        <CategoryChoice
          key={category}
          category={category}
          name="category"
          checked={value === category}
          onChange={() => onChange(category)}
        />
      ))}
    </Choices>
  );
}
