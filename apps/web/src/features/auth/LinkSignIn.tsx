"use client";

import { IconLinkOff, IconLogin2 } from "@tabler/icons-react";
import { useActionState } from "react";
import type { ActionResult } from "@/server/action";
import { SIGN_IN_PATH } from "@/shared/navigation";
import { Banner } from "@/shared/ui/Banner";
import { Button, ButtonLink } from "@/shared/ui/Button";
import { EmptyState, ErrorState } from "@/shared/ui/StateMessage";

/** S04 for a link that has expired or been used, or holds no token Auth could have made (WEB-ACT-08). */
export function LinkExpired() {
  return (
    <ErrorState
      icon={<IconLinkOff aria-hidden="true" />}
      title="This link has expired or been used"
      action={
        <ButtonLink wide href={SIGN_IN_PATH}>
          Get a new code
        </ButtonLink>
      }
    >
      A sign-in link works once, within 10 minutes of being sent.
    </ErrorState>
  );
}

/**
 * S04's Sign in button. `confirm` is confirmSignIn with the link's token bound to it, since
 * useActionState passes the last answer to an action first. Pressing it spends the token and,
 * signed in, goes on (WEB-ACT-07). Any refusal comes back as the action's answer, with or without
 * JavaScript: a link that has expired or been used gets LinkExpired (WEB-ACT-08), and any other
 * refusal, such as RATE_LIMITED or UNAVAILABLE, shows above the button, which stays for another
 * try (§14.4).
 */
export function LinkSignIn({
  confirm,
}: {
  confirm: () => Promise<ActionResult<never>>;
}) {
  const [answer, signIn, pending] = useActionState<ActionResult<never> | null>(
    confirm,
    null,
  );
  const failure = answer?.ok === false ? answer : null;

  if (failure?.code === "INVALID_INPUT") return <LinkExpired />;
  return (
    <>
      {failure && <Banner tone="error">{failure.message}</Banner>}
      <EmptyState
        icon={<IconLogin2 aria-hidden="true" />}
        title="Sign in to Curio"
        action={
          <form action={signIn}>
            <Button type="submit" wide disabled={pending}>
              Sign in
            </Button>
          </form>
        }
      >
        Press Sign in to finish signing in on this device.
      </EmptyState>
    </>
  );
}
