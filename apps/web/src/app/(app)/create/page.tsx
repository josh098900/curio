import type { Metadata } from "next";
import { ActivityForm } from "@/features/activities/ActivityForm";
import { VerifiedGuard } from "@/features/verification/VerifiedGuard";
import { requireOnboarded } from "@/server/profile";
import { standingOf } from "@/server/verification";

export const metadata: Metadata = { title: "Create activity" };

/** S24 Create activity, for someone whose ID is checked (FR-ACT-01, FR-VER-05). */
export default async function CreateActivity() {
  const profile = await requireOnboarded("/create");
  return (
    <VerifiedGuard
      standing={await standingOf(profile)}
      title="Verify your ID to host"
      next="/create"
    >
      <ActivityForm />
    </VerifiedGuard>
  );
}
