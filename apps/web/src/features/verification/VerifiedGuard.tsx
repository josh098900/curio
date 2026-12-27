import { ERROR_MESSAGES } from "@curio/contracts";
import { IconBan, IconShieldCheck } from "@tabler/icons-react";
import type { ReactNode } from "react";
import { ButtonLink } from "@/shared/ui/Button";
import { EmptyState } from "@/shared/ui/StateMessage";
import styles from "./VerifiedGuard.module.css";

/**
 * Shows what only verified people can use, such as joining, hosting and chat, and the way to verify
 * in its place to anyone else, or why they can't once they've been refused for good. It only saves
 * them a refusal: the database checks every call.
 */
export function VerifiedGuard({
  verified,
  refused,
  title = ERROR_MESSAGES.NOT_VERIFIED,
  children,
}: {
  verified: boolean;
  refused: boolean;
  /** What verifying is for here. */
  title?: string;
  children: ReactNode;
}) {
  if (verified) return children;
  return (
    <div className={styles.panel}>
      {refused ? (
        <EmptyState
          icon={<IconBan aria-hidden="true" />}
          tone="quiet"
          title={ERROR_MESSAGES.VERIFICATION_FINAL}
          action={
            <ButtonLink href="/verify" variant="secondary">
              See why
            </ButtonLink>
          }
        />
      ) : (
        <EmptyState
          icon={<IconShieldCheck aria-hidden="true" />}
          title={title}
          action={<ButtonLink href="/verify">Verify my ID</ButtonLink>}
        >
          Everyone who joins or hosts on Curio has had their ID checked. You
          only do this once.
        </EmptyState>
      )}
    </div>
  );
}
