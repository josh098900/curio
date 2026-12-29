"use client";

import { ERROR_MESSAGES, type ErrorCode } from "@curio/contracts";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import type { MyVerification } from "@/server/verification";
import { Button } from "@/shared/ui/Button";
import { startVerification } from "./actions";
import { BeforeTheCheck } from "./BeforeTheCheck";
import { loadStripe } from "./stripe";
import { useVerificationNotices } from "./useVerificationNotices";
import { VerificationStatusBanner } from "./VerificationStatusBanner";
import {
  mayGetResult,
  NO_ATTEMPT,
  viewOf,
  type Attempt,
} from "./verificationView";
import styles from "./VerifyIdCard.module.css";

/** Start's refusals that mean something changed since the page was read, so it's read again. */
const OUT_OF_DATE: ErrorCode[] = [
  "NOT_VERIFIED",
  "RATE_LIMITED",
  "ALREADY_VERIFIED",
  "VERIFICATION_FINAL",
  "SUSPENDED",
];

const ALL_TRIES = 3;

/**
 * S18 Verify my ID: what the check involves and Start, then how it's going (FR-VER-01, FR-VER-06,
 * FR-VER-08). Stripe runs the check in its own window. The result comes later, from Stripe to the
 * database, which sends a notice on the person's own channel; the page then reads the state again.
 */
export function VerifyIdCard({
  verification,
  userId,
  ageBand,
  suspended,
  account,
  next,
  publishableKey,
  nonce,
}: {
  verification: MyVerification;
  userId: string;
  ageBand: string | null;
  suspended: boolean;
  /** Whose account this is, with a way out, shown wherever a check can start. */
  account: ReactNode;
  /** Where to go once verified. */
  next: string;
  publishableKey: string;
  nonce?: string;
}) {
  const router = useRouter();
  const [attempt, setAttempt] = useState<Attempt>(NO_ATTEMPT);
  const update = (change: Partial<Attempt>) =>
    setAttempt((current) => ({ ...current, ...change }));

  const view = viewOf(attempt, verification, suspended);
  useVerificationNotices({
    userId,
    listening: mayGetResult(attempt, view),
    onNotice: () => update({ noticed: true }),
  });

  async function start() {
    setAttempt({ step: "open", startedFrom: verification, noticed: false });
    try {
      update(await runCheck());
    } catch {
      update({ step: "failed", failure: ERROR_MESSAGES.UNAVAILABLE });
    }
    // Whatever happened, a try may have been used.
    router.refresh();
  }

  /** Runs a check in Stripe's window, and says how it was left. */
  async function runCheck(): Promise<Partial<Attempt>> {
    // Stripe.js first, since starting a check uses one of the tries.
    const stripe = await loadStripe(publishableKey, nonce);
    const started = await startVerification({ account: userId });
    if (!started.ok)
      return OUT_OF_DATE.includes(started.code)
        ? { step: "none" }
        : { step: "failed", failure: started.message };
    const { clientSecret } = started.data;
    // The session is someone else's by now, so the page is out of date too.
    if (clientSecret === null) return { step: "none" };
    const { error } = await stripe.verifyIdentity(clientSecret);
    return { step: error ? "closed" : "submitted" };
  }

  const { triesLeft } = verification;
  const startButton = (label: string) => (
    <>
      {triesLeft < ALL_TRIES && (
        <p>
          {triesLeft} {triesLeft === 1 ? "try" : "tries"} left
        </p>
      )}
      {account}
      <Button wide disabled={attempt.step === "open"} onClick={start}>
        {label}
      </Button>
    </>
  );

  return (
    // Always on the page, so a result that replaces what's here is announced.
    <div aria-live="polite" className={styles.card}>
      {view === "before" ? (
        <BeforeTheCheck startButton={startButton("Start")} />
      ) : (
        <div className={styles.standing}>
          <VerificationStatusBanner
            view={view}
            verification={verification}
            ageBand={ageBand}
            next={next}
            failure={attempt.failure}
            startButton={startButton}
          />
        </div>
      )}
    </div>
  );
}
