"use client";

import { IconLogout } from "@tabler/icons-react";
import { useState, useTransition } from "react";

/**
 * Sign out, showing why if it couldn't (S07 and the profile menu). `signOut` is the auth feature's
 * action, which the page passes in, since shared code imports no feature.
 */
export function SignOutButton({
  signOut,
  className,
}: {
  signOut: () => Promise<{ ok: boolean; message?: string } | undefined>;
  className?: string;
}) {
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <>
      <button
        type="button"
        disabled={pending}
        className={className}
        onClick={() =>
          startTransition(async () => {
            // Signed out, the action has already sent the browser on.
            const result = await signOut();
            if (result?.ok === false) setFailure(result.message ?? null);
          })
        }
      >
        <IconLogout aria-hidden="true" />
        Sign out
      </button>
      {failure && <span role="alert">{failure}</span>}
    </>
  );
}
