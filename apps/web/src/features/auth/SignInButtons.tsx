import { IconBrandApple, IconBrandGoogle } from "@tabler/icons-react";
import { ButtonLink } from "@/shared/ui/Button";

/**
 * Continue with Google, and with Apple only when APPLE_SIGN_IN is on (ADR-010, FR-ACC-06). Each is a
 * plain link to a route that sends the browser to the provider, so it needs no JavaScript and no
 * form, which the CSP's form-action 'self' would stop at the redirect.
 */
export function SignInButtons({ next }: { next: string | null }) {
  const query = next ? `?next=${encodeURIComponent(next)}` : "";
  return (
    <>
      <ButtonLink
        variant="secondary"
        wide
        reload
        icon={<IconBrandGoogle aria-hidden="true" />}
        href={`/auth/google${query}`}
      >
        Continue with Google
      </ButtonLink>
      {process.env.APPLE_SIGN_IN === "on" && (
        <ButtonLink
          variant="secondary"
          wide
          reload
          icon={<IconBrandApple aria-hidden="true" />}
          href={`/auth/apple${query}`}
        >
          Continue with Apple
        </ButtonLink>
      )}
    </>
  );
}
