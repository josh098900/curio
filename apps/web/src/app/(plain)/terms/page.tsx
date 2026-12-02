import type { Metadata } from "next";
import { LegalPage } from "@/features/legal/LegalPage";
import { TERMS, TERMS_INTRO } from "@/features/legal/terms";

export const metadata: Metadata = { title: "Terms of use" };

/** S05 Terms of use, which onboarding asks people to accept (FR-ACC-05). Open to everyone. */
export default function Terms() {
  return (
    <LegalPage title="Terms of use" intro={TERMS_INTRO} sections={TERMS} />
  );
}
