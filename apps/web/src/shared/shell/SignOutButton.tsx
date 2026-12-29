"use client";

import { IconLogout } from "@tabler/icons-react";
import { useTransition } from "react";
import { answerOf } from "../answer";
import { useToast } from "../ui/Toast";

export type SignOut = () => Promise<
  { ok: true } | { ok: false; message: string } | undefined
>;

/**
 * Sign out, saying why if it couldn't in a toast, since the profile menu it sits in can close
 * before the answer comes. `signOut` is the auth feature's action, which the page passes in, since
 * shared code imports no feature.
 */
export function SignOutButton({
  signOut,
  className,
}: {
  signOut: SignOut;
  className?: string;
}) {
  const showToast = useToast();
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      className={className}
      onClick={() =>
        startTransition(async () => {
          // Signed out, the action has already sent the browser on.
          const result = await answerOf(signOut());
          if (result?.ok === false) showToast({ message: result.message });
        })
      }
    >
      <IconLogout aria-hidden="true" />
      Sign out
    </button>
  );
}
