import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { HostelApplicationStatus } from "@/features/hostels/HostelApplicationStatus";
import { latestHostelApplication } from "@/server/hostels";

export const metadata: Metadata = { title: "Hostel application" };

/** S41 Application status, or the form (S40) for someone who has never applied (FR-HOS-01). */
export default async function HostelApplicationPage() {
  const application = await latestHostelApplication("/profile/hostel");
  if (!application) redirect("/profile/hostel/apply");
  return <HostelApplicationStatus application={application} />;
}
