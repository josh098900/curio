import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { HostelApplicationForm } from "@/features/hostels/HostelApplicationForm";
import { VerifiedGuard } from "@/features/verification/VerifiedGuard";
import { latestHostelApplication } from "@/server/hostels";
import { requireOnboarded } from "@/server/profile";
import { standingOf } from "@/server/verification";
import { countries } from "@/shared/names";

export const metadata: Metadata = { title: "Register a hostel" };

const PATH = "/profile/hostel/apply";

/** S40 Register a hostel, for someone whose ID is checked (FR-HOS-01, FR-VER-05). */
export default async function RegisterHostel() {
  const profile = await requireOnboarded(PATH);
  const application = await latestHostelApplication(PATH);
  // Only a rejected one can be sent again.
  if (application && application.status !== "rejected")
    redirect("/profile/hostel");
  return (
    <VerifiedGuard
      standing={await standingOf(profile)}
      title="Verify your ID to register a hostel"
      next={PATH}
    >
      <HostelApplicationForm countries={countries()} rejected={application} />
    </VerifiedGuard>
  );
}
