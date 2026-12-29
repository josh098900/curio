"use client";

import { PROFILE_MESSAGES, TERMS_VERSION } from "@curio/contracts";
import { IconShieldCheck } from "@tabler/icons-react";
import { useState, useTransition, type FormEvent } from "react";
import type { ActionFailure } from "@/server/action";
import { answerOf } from "@/shared/answer";
import { Banner } from "@/shared/ui/Banner";
import { Button } from "@/shared/ui/Button";
import { Checkbox } from "@/shared/ui/fields";
import { Link } from "@/shared/ui/Link";
import { completeOnboarding } from "./actions";
import styles from "./ProfileForm.module.css";

/**
 * S08: both declarations, required (FR-ACC-05). The terms version sent is the one this page shows,
 * which the database accepts only while it's current.
 */
export function DeclarationsForm({
  displayName,
  next,
}: {
  displayName: string;
  /** Where to go once onboarded, if not Discover. */
  next: string | null;
}) {
  const [over18, setOver18] = useState(false);
  const [acceptsTerms, setAcceptsTerms] = useState(false);
  const [failure, setFailure] = useState<ActionFailure | null>(null);
  const [pending, startTransition] = useTransition();
  const refused = (field: "over_18" | "accepts_terms") =>
    failure?.fields[field] ? PROFILE_MESSAGES[field] : undefined;

  function finish(event: FormEvent) {
    event.preventDefault();
    startTransition(async () => {
      // Once onboarded, the action has already sent the browser on.
      const result = await answerOf(
        completeOnboarding({
          displayName,
          over18,
          acceptsTerms,
          termsVersion: TERMS_VERSION,
          next,
        }),
      );
      if (result && !result.ok) setFailure(result);
    });
  }

  const alert = failure?.fields.terms_version
    ? PROFILE_MESSAGES.terms_changed
    : refused("over_18") || refused("accepts_terms")
      ? PROFILE_MESSAGES.unticked
      : failure?.message;
  return (
    <form onSubmit={finish} noValidate className={styles.form}>
      {alert && <Banner tone="error">{alert}</Banner>}
      <Checkbox
        label="I'm 18 or over"
        checked={over18}
        onChange={(event) => setOver18(event.target.checked)}
        error={refused("over_18")}
      />
      <Checkbox
        label={
          <span>
            I accept the <Link href="/terms">terms of use</Link> and{" "}
            <Link href="/privacy">privacy notice</Link>
          </span>
        }
        checked={acceptsTerms}
        onChange={(event) => setAcceptsTerms(event.target.checked)}
        error={refused("accepts_terms")}
      />
      <p className={styles.note}>
        <IconShieldCheck aria-hidden="true" />
        You can browse straight away. Before your first join, you&apos;ll verify
        your ID with a photo ID and a selfie.
      </p>
      <div className={styles.actions}>
        <Button type="submit" wide disabled={pending}>
          {pending ? "Starting…" : "Start exploring"}
        </Button>
      </div>
    </form>
  );
}
