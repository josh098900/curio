import {
  IconBowlSpoon,
  IconBus,
  IconMoon,
  IconMountain,
  IconSofa,
  type Icon,
} from "@tabler/icons-react";
import type { Category } from "../categories";

const ICONS: Record<Category, Icon> = {
  going_out: IconMoon,
  food: IconBowlSpoon,
  day_trips: IconBus,
  outdoors: IconMountain,
  chilled: IconSofa,
};

/** The icon for a kind of plan. It goes beside words, never instead of them. */
export function CategoryIcon({ category }: { category: Category }) {
  const KindIcon = ICONS[category];
  return <KindIcon aria-hidden="true" />;
}
