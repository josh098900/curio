import { ERROR_MESSAGES } from "@curio/contracts";
import {
  IconAlertCircle,
  IconAlertTriangle,
  IconBan,
  IconClock,
  IconShieldCheck,
} from "@tabler/icons-react";
import type { ReactNode } from "react";
import type { MyVerification } from "@/server/verification";
import { ageRange, VerifiedBadge } from "@/shared/ui/Badges";
import { ButtonLink } from "@/shared/ui/Button";
import { EmptyState, ErrorState } from "@/shared/ui/StateMessage";

/** Which of S18's states to show. `unavailable` is the page's own: a check that couldn't start. */
export type VerificationView =
  | "before"
  | "checking"
  | "verified"
  | "retry"
  | "no_tries"
  | "refused"
  | "revoked"
  | "suspended"
  | "unavailable";

/** Where the check stands. A suspended account hears that first, as Start would tell it. */
export function viewOf(
  verification: MyVerification,
  suspended: boolean,
): VerificationView {
  if (suspended) return "suspended";
  if (verification.status === "verified") return "verified";
  if (verification.status === "refused") return "refused";
  if (verification.checking) return "checking";
  if (verification.triesLeft === 0) return "no_tries";
  if (verification.status === "requires_input") return "retry";
  if (verification.status === "revoked") return "revoked";
  return "before";
}

type Retry = { title: string; body?: string; button: string };

/** What went wrong, for the reasons with words of their own. */
const RETRIES: Record<string, Retry> = {
  document_expired: {
    title: "The document has expired",
    body: "Stripe couldn't accept that ID. Use a passport, ID card or driving licence that's still in date.",
    button: "Try again with another document",
  },
  selfie_face_mismatch: {
    title: "Your selfie didn't match the photo on your ID",
    button: "Try again",
  },
  age_unreadable: {
    title: "We couldn't read your date of birth, so please verify again",
    button: "Try again",
  },
};
const ANY_OTHER_RETRY: Retry = {
  title: "We couldn't check your ID",
  body: "Make sure your ID is in date and easy to read, and that your face is clear in the selfie.",
  button: "Try again",
};

const backToDiscover = (
  <ButtonLink href="/" variant="secondary">
    Back to Discover
  </ButtonLink>
);

/**
 * How someone's ID check stands once they've started one (S18). `startButton` makes the button that
 * starts another, for the states that allow it.
 */
export function VerificationStatusBanner({
  view,
  verification,
  ageBand,
  failure,
  startButton,
}: {
  view: Exclude<VerificationView, "before">;
  verification: MyVerification;
  ageBand: string | null;
  /** Why the check couldn't start. */
  failure?: string;
  startButton: (label: string) => ReactNode;
}) {
  switch (view) {
    case "checking":
      return (
        <EmptyState
          icon={<IconClock aria-hidden="true" />}
          title="We're still checking your ID"
          action={<ButtonLink href="/">Keep browsing</ButtonLink>}
        >
          This usually takes a few minutes. Keep browsing, and come back here to
          see the result.
        </EmptyState>
      );
    case "verified":
      return (
        <EmptyState
          icon={<IconShieldCheck aria-hidden="true" />}
          title="Your ID is verified"
          action={
            <>
              <VerifiedBadge />
              <ButtonLink href="/">Back to Discover</ButtonLink>
            </>
          }
        >
          You can now join and host activities. Your profile shows the ID
          verified badge
          {ageBand && <> and your age band, {ageRange(ageBand)}</>}.
        </EmptyState>
      );
    case "retry": {
      const { title, body, button } =
        RETRIES[verification.reason ?? ""] ?? ANY_OTHER_RETRY;
      return (
        <EmptyState
          icon={<IconAlertCircle aria-hidden="true" />}
          tone="error"
          title={title}
          action={startButton(button)}
        >
          {body}
        </EmptyState>
      );
    }
    case "no_tries": {
      const hours = verification.nextTryInHours;
      return (
        <EmptyState
          icon={<IconClock aria-hidden="true" />}
          tone="warning"
          title="You've used your 3 tries"
          action={backToDiscover}
        >
          You can try again in about {hours} {hours === 1 ? "hour" : "hours"}.
          Browsing still works in the meantime.
        </EmptyState>
      );
    }
    case "refused":
      return (
        <EmptyState
          icon={<IconBan aria-hidden="true" />}
          tone="quiet"
          title="In-person features aren't available"
          action={backToDiscover}
        >
          {verification.reason === "consent_declined"
            ? "You declined the ID check, so in-person features aren't available on this account."
            : "Curio is for adults 18 and over, so in-person features aren't available on this account."}
        </EmptyState>
      );
    case "revoked":
      return (
        <EmptyState
          icon={<IconAlertTriangle aria-hidden="true" />}
          tone="warning"
          title="Your verification was revoked"
          action={startButton("Verify again")}
        >
          An admin revoked your ID verification. Verify again to join or host.
        </EmptyState>
      );
    case "suspended":
      return (
        <EmptyState
          icon={<IconBan aria-hidden="true" />}
          tone="quiet"
          title={ERROR_MESSAGES.SUSPENDED}
          action={backToDiscover}
        />
      );
    case "unavailable":
      return (
        <ErrorState
          icon={<IconAlertCircle aria-hidden="true" />}
          title="We couldn't start the check"
          action={
            <>
              {startButton("Try again")}
              {backToDiscover}
            </>
          }
        >
          {failure}.
        </ErrorState>
      );
  }
}
