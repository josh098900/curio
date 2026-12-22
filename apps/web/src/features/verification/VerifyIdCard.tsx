"use client";

import { ERROR_MESSAGES, type ErrorCode } from "@curio/contracts";
import {
  IconCamera,
  IconId,
  IconLock,
  IconShieldCheck,
} from "@tabler/icons-react";
import { useRouter } from "next/navigation";
import { startTransition, useEffect, useState, type ReactNode } from "react";
import type { MyVerification } from "@/server/verification";
import { listen } from "@/shared/realtime";
import { Button } from "@/shared/ui/Button";
import { Link } from "@/shared/ui/Link";
import { liveToken, startVerification } from "./actions";
import { loadStripe } from "./stripe";
import styles from "./VerifyIdCard.module.css";
import { VerificationStatusBanner, viewOf } from "./VerificationStatusBanner";

/** Start's refusals that mean something changed since the page was read, so it's read again. */
const OUT_OF_DATE: ErrorCode[] = [
  "NOT_VERIFIED",
  "RATE_LIMITED",
  "ALREADY_VERIFIED",
  "VERIFICATION_FINAL",
  "SUSPENDED",
];

/** The page's own part in a check, which the database can't tell it. */
type Attempt = {
  /** Where Stripe's window has got to, or `failed` when the check couldn't start. */
  step: "none" | "open" | "closed" | "submitted" | "failed";
  /** What the page showed when Start was pressed. */
  from?: MyVerification;
  /** Whether the database has sent a notice since. */
  noticed: boolean;
  /** Why it failed. */
  failure?: string;
};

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
  publishableKey,
  nonce,
}: {
  verification: MyVerification;
  userId: string;
  ageBand: string | null;
  suspended: boolean;
  /** Whose account this is, with a way out, shown wherever a check can start. */
  account: ReactNode;
  publishableKey: string;
  nonce?: string;
}) {
  const router = useRouter();
  const [attempt, setAttempt] = useState<Attempt>({
    step: "none",
    noticed: false,
  });
  const { step, from, noticed, failure } = attempt;

  const standing = viewOf(verification, suspended);
  const canStart = ["before", "retry", "revoked"].includes(standing);
  // Stripe tells the database a moment after someone submits. Until then it says only that the check
  // is started, or still gives the last try's reason, and the last try already counts as used. So a
  // result is a later notice, or a state other than the one the page started from.
  const hasResult =
    verification.status !== "pending" &&
    (noticed ||
      verification.status !== from?.status ||
      verification.reason !== from.reason);
  const awaited =
    step === "submitted" && (canStart || standing === "no_tries") && !hasResult;
  const view = awaited
    ? "checking"
    : canStart && step === "failed"
      ? "unavailable"
      : standing;

  // A window closed without submitting counts too: declining consent closes it, and is a result.
  const listening =
    view === "checking" ||
    ((step === "open" || step === "closed") &&
      (canStart || standing === "no_tries"));
  useEffect(() => {
    if (!listening) return;
    return listen({
      topic: `user:${userId}`,
      event: "verification",
      getToken: async () => {
        const result = await liveToken();
        return result.ok ? result.data : null;
      },
      onEvent: () =>
        // Together, so an old state never shows in between.
        startTransition(() => {
          setAttempt((current) => ({ ...current, noticed: true }));
          router.refresh();
        }),
      onJoined: () => router.refresh(),
    });
  }, [listening, userId, router]);

  // A notice can be missed, and the check may have been finished in another tab.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [router]);

  async function start() {
    const became = (next: Partial<Attempt>) =>
      setAttempt((current) => ({ ...current, ...next }));
    setAttempt({ step: "open", from: verification, noticed: false });
    try {
      // Stripe.js first, since starting a check uses one of the tries.
      const stripe = await loadStripe(publishableKey, nonce);
      const result = await startVerification({ account: userId });
      if (!result.ok && !OUT_OF_DATE.includes(result.code)) {
        became({ step: "failed", failure: result.message });
      } else if (!result.ok || result.data.clientSecret === null) {
        became({ step: "none" });
      } else {
        const { error } = await stripe.verifyIdentity(result.data.clientSecret);
        became({ step: error ? "closed" : "submitted" });
      }
    } catch {
      became({ step: "failed", failure: ERROR_MESSAGES.UNAVAILABLE });
    }
    // Whatever happened, a try may have been used.
    router.refresh();
  }

  const startButton = (label: string) => (
    <>
      {verification.triesLeft < 3 && (
        <p>
          {verification.triesLeft}{" "}
          {verification.triesLeft === 1 ? "try" : "tries"} left
        </p>
      )}
      {account}
      <Button wide disabled={step === "open"} onClick={start}>
        {label}
      </Button>
    </>
  );

  return (
    // Always on the page, so a result that replaces what's here is announced.
    <div aria-live="polite" className={styles.card}>
      {view === "before" ? (
        <>
          <h1 className={styles.title}>Verify your ID</h1>
          <p>
            Everyone who joins or hosts on Curio has had their ID checked. You
            only do this once, and browsing never needs it.
          </p>
          <h2 className={styles.section}>What&apos;s checked</h2>
          <ul className={styles.list}>
            <li>
              <IconId aria-hidden="true" />
              <span>A photo ID: passport, ID card or driving licence</span>
            </li>
            <li>
              <IconCamera aria-hidden="true" />
              <span>A selfie, matched to the photo on your ID</span>
            </li>
          </ul>
          <p className={styles.quiet}>
            Stripe runs the check in its own window, which opens next.
          </p>
          <h2 className={styles.section}>What Curio keeps</h2>
          <ul className={styles.list}>
            <li>
              <IconShieldCheck aria-hidden="true" />
              <span>The result, its date and your age band, such as 25–34</span>
            </li>
            <li>
              <IconLock aria-hidden="true" />
              <span>Never your ID images or your date of birth</span>
            </li>
          </ul>
          <p>
            <Link href="/privacy">Read the privacy notice</Link>
          </p>
          {startButton("Start")}
          <p className={styles.quiet}>Opens Stripe&apos;s secure check</p>
        </>
      ) : (
        <div className={styles.standing}>
          <VerificationStatusBanner
            view={view}
            verification={verification}
            ageBand={ageBand}
            failure={failure}
            startButton={startButton}
          />
        </div>
      )}
    </div>
  );
}
