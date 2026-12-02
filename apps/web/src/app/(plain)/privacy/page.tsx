import type { Metadata } from "next";
import { LegalPage } from "@/features/legal/LegalPage";
import { PRIVACY, PRIVACY_INTRO } from "@/features/legal/privacy";

export const metadata: Metadata = { title: "Privacy notice" };

/** S06 Privacy notice (NFR-PRI-02), linked from sign-in and every page's foot. Open to everyone. */
export default function Privacy() {
  return (
    <LegalPage
      title="Privacy notice"
      intro={PRIVACY_INTRO}
      sections={PRIVACY}
    />
  );
}
