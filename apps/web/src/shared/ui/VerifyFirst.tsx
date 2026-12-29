import { ERROR_MESSAGES, VERIFICATION_MESSAGES } from "@curio/contracts";
import { IconBan, IconClock, IconShieldCheck } from "@tabler/icons-react";
import type { ReactNode } from "react";
import { withNext } from "../navigation";
import { ButtonLink } from "./Button";
import { EmptyState } from "./StateMessage";

/** Whether someone can join and host: verified, or why not yet, or refused for good. */
export type Standing = "verified" | "unverified" | "checking" | "refused";

/**
 * What someone who isn't verified sees in place of what only verified people can use (FR-VER-05):
 * the way to verify, that their check is still running, or that they can't.
 */
export function VerifyFirst({
  standing,
  title = ERROR_MESSAGES.NOT_VERIFIED,
  children = "Everyone who joins or hosts on Curio has had their ID checked. You only do this once.",
  next,
  level,
}: {
  standing: Exclude<Standing, "verified">;
  /** What verifying is for here. */
  title?: string;
  children?: ReactNode;
  /** Where to come back to, once verified. */
  next: string;
  level?: 1 | 2;
}) {
  const verify = withNext("/verify", next);
  switch (standing) {
    case "unverified":
      return (
        <EmptyState
          level={level}
          icon={<IconShieldCheck aria-hidden="true" />}
          title={title}
          action={<ButtonLink href={verify}>Verify my ID</ButtonLink>}
        >
          {children}
        </EmptyState>
      );
    case "checking":
      return (
        <EmptyState
          level={level}
          icon={<IconClock aria-hidden="true" />}
          title={VERIFICATION_MESSAGES.checking}
          action={
            <ButtonLink href={verify} variant="secondary">
              See how it&apos;s going
            </ButtonLink>
          }
        >
          This usually takes a few minutes. You can keep browsing until
          it&apos;s done.
        </EmptyState>
      );
    case "refused":
      return (
        <EmptyState
          level={level}
          icon={<IconBan aria-hidden="true" />}
          tone="quiet"
          title={ERROR_MESSAGES.VERIFICATION_FINAL}
          action={
            <ButtonLink href={verify} variant="secondary">
              See why
            </ButtonLink>
          }
        />
      );
  }
}
