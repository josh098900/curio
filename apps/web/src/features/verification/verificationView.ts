import type { MyVerification } from "@/server/verification";

// Which of S18's states to show, from what the database says and what has happened on the page.

export type VerificationView =
  | "before"
  | "checking"
  | "verified"
  | "retry"
  | "no_tries"
  | "refused"
  | "revoked"
  | "suspended"
  /** The page's own: a check that couldn't start. */
  | "unavailable";

/** The page's own part in a check, which the database can't tell it. */
export type Attempt = {
  /** Where Stripe's window has got to, or `failed` when the check couldn't start. */
  step: "none" | "open" | "closed" | "submitted" | "failed";
  /** What the database said when Start was pressed. */
  startedFrom?: MyVerification;
  /** Whether the database has sent a notice since. */
  noticed: boolean;
  /** Why it failed. */
  failure?: string;
};

export const NO_ATTEMPT: Attempt = { step: "none", noticed: false };

/** What the database alone says. A suspended account hears that first, as Start would tell it. */
function storedView(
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

const canStart = (view: VerificationView) =>
  view === "before" || view === "retry" || view === "revoked";

/** Whether a check may be under way: the last try counts as used from the moment it starts. */
const isUnsettled = (view: VerificationView) =>
  canStart(view) || view === "no_tries";

/**
 * Whether the database has this attempt's result. Stripe tells it a moment after someone submits.
 * Until then it says only that a check has started, or still gives the last try's reason. So a
 * result is news since Start: a notice, or a different status or reason.
 */
function hasResult(attempt: Attempt, verification: MyVerification) {
  if (verification.status === "pending") return false;
  const { noticed, startedFrom } = attempt;
  return (
    noticed ||
    verification.status !== startedFrom?.status ||
    verification.reason !== startedFrom.reason
  );
}

export function viewOf(
  attempt: Attempt,
  verification: MyVerification,
  suspended: boolean,
): VerificationView {
  const stored = storedView(verification, suspended);
  const awaitingResult =
    attempt.step === "submitted" &&
    isUnsettled(stored) &&
    !hasResult(attempt, verification);
  if (awaitingResult) return "checking";
  if (attempt.step === "failed" && canStart(stored)) return "unavailable";
  return stored;
}

/**
 * Whether a result could still arrive. One can follow a window closed without submitting, since
 * declining consent closes it.
 */
export function mayGetResult(attempt: Attempt, view: VerificationView) {
  const windowOpened = attempt.step === "open" || attempt.step === "closed";
  return view === "checking" || (windowOpened && isUnsettled(view));
}
