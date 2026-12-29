import type { Metadata } from "next";
import { YourPlans } from "@/features/plans/YourPlans";
import { myPlans } from "@/server/activities";
import { requireOnboarded } from "@/server/profile";
import { standingOf } from "@/server/verification";

export const metadata: Metadata = { title: "Your plans" };

/** S28 Your plans (FR-ACT-07). */
export default async function Plans() {
  const profile = await requireOnboarded("/plans");
  const [read, standing] = await Promise.all([myPlans(), standingOf(profile)]);
  return <YourPlans {...read} standing={standing} />;
}
