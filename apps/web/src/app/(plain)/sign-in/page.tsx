import { SIGN_IN_MESSAGES } from "@curio/contracts";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { EmailSignInForm } from "@/features/auth/EmailSignInForm";
import { SignInButtons } from "@/features/auth/SignInButtons";
import { safeNextPath } from "@/shared/navigation";
import { SystemPage } from "@/shared/shell/SystemPage";
import { Link } from "@/shared/ui/Link";
import { OAUTH_FAILED } from "../../auth/oauth";
import styles from "./page.module.css";

export const metadata: Metadata = { title: "Sign in" };

/**
 * S02 and S03: Google, or an emailed code (ADR-010). `next` brings the person back once they're
 * signed in, if it's a path on Curio (WEB-ACT-09). Turnstile's script gets this page's nonce.
 */
export default async function SignIn({ searchParams }: PageProps<"/sign-in">) {
  const params = await searchParams;
  const next = safeNextPath(params.next);
  return (
    <SystemPage
      footer={
        <>
          <Link href="/terms">Terms of use</Link>
          <Link href="/privacy">Privacy notice</Link>
        </>
      }
    >
      <div className={styles.column}>
        <EmailSignInForm
          next={next}
          siteKey={process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? ""}
          nonce={(await headers()).get("x-nonce") ?? undefined}
          notice={
            params.error === OAUTH_FAILED
              ? SIGN_IN_MESSAGES.oauth_failed
              : undefined
          }
          otherWays={<SignInButtons next={next} />}
        />
      </div>
    </SystemPage>
  );
}
