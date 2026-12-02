import type { Metadata } from "next";
import { confirmSignIn } from "@/features/auth/actions";
import { isLinkToken } from "@/features/auth/link";
import { LinkExpired, LinkSignIn } from "@/features/auth/LinkSignIn";
import { SystemPage } from "@/shared/shell/SystemPage";
import { LegalLinks } from "@/shared/ui/LegalLinks";

export const metadata: Metadata = { title: "Confirm sign-in" };

/**
 * S04, which a sign-in email's link opens. Opening it does nothing: an email scanner that opens
 * the link first leaves the token unused (WEB-ACT-06). Its Sign in button spends the token, and
 * works without JavaScript (LinkSignIn). The page shows no email address, which would have to
 * travel in the link.
 */
export default async function ConfirmSignIn({
  searchParams,
}: PageProps<"/auth/confirm">) {
  const { token_hash } = await searchParams;
  return (
    <SystemPage footer={<LegalLinks />}>
      {isLinkToken(token_hash) ? (
        // Bound here, not in LinkSignIn: React checks a bound action's arguments before it shows
        // the answer to a post made without JavaScript, and an action bound afresh on every render
        // never passes that check, so the page would never finish rendering.
        <LinkSignIn confirm={confirmSignIn.bind(null, { token_hash })} />
      ) : (
        <LinkExpired />
      )}
    </SystemPage>
  );
}
