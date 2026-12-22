import { ERROR_MESSAGES } from "@curio/contracts";
import type { ReactNode } from "react";
import { ButtonLink } from "@/shared/ui/Button";

/**
 * Shows what only verified people can use, such as joining, hosting and chat, and the way to verify
 * in its place to anyone else. It only saves them a refusal: the database checks every call.
 */
export function VerifiedGuard({
  verified,
  children,
}: {
  verified: boolean;
  children: ReactNode;
}) {
  if (verified) return children;
  return (
    <>
      <p>{ERROR_MESSAGES.NOT_VERIFIED}</p>
      <ButtonLink href="/verify">Verify my ID</ButtonLink>
    </>
  );
}
