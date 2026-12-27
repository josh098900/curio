import type { Enums } from "@curio/contracts";

/** The kinds of plan. */
export type Category = Enums<"activity_category">;

export const CATEGORY_NAMES: Record<Category, string> = {
  going_out: "Going out",
  food: "Food",
  day_trips: "Day trips",
  outdoors: "Outdoors",
  chilled: "Chilled",
};
