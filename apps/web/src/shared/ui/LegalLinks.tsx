import { Link } from "./Link";

/**
 * The terms of use and the privacy notice, at the foot of every page someone sees before they
 * sign in: S01, S02, S03, S04 and S56 (NFR-PRI-02).
 */
export function LegalLinks() {
  return (
    <>
      <Link href="/terms">Terms of use</Link>
      <Link href="/privacy">Privacy notice</Link>
    </>
  );
}
