// Picks the verification provider from VERIFICATION_PROVIDER, the one setting that switches
// between Stripe and the simulated provider (QS-08). Handlers import only this and provider.ts.
import type { VerificationProvider } from "./provider.ts";
import { SimulatedVerificationProvider } from "./simulated.ts";
import { StripeIdentityProvider } from "./stripe.ts";

// The local stack's functions reach Supabase through these hosts; a hosted project's never do,
// and hosted projects don't let a secret replace SUPABASE_URL.
const LOCAL_HOSTS = new Set(["kong", "localhost", "127.0.0.1"]);

/**
 * Fails closed: an unknown provider, a key that isn't a sandbox restricted key, or the simulated
 * provider on a hosted project. The webhook secret is checked where it's used, since only
 * `stripe-webhook` needs Stripe's.
 */
export function verificationProvider(
  settings: { get(name: string): string | undefined },
  now: () => Date,
): VerificationProvider {
  const webhookSecret = settings.get("STRIPE_WEBHOOK_SECRET");
  switch (settings.get("VERIFICATION_PROVIDER")) {
    case "stripe": {
      // Sandbox only, and a key restricted to Identity.
      const apiKey = settings.get("STRIPE_IDENTITY_KEY") ?? "";
      if (!apiKey.startsWith("rk_test_")) {
        throw new Error("STRIPE_IDENTITY_KEY must be a sandbox restricted key");
      }
      return new StripeIdentityProvider({ apiKey, webhookSecret, now });
    }
    case "simulated": {
      // It would verify everyone, so it never runs on a hosted project.
      const host = URL.parse(settings.get("SUPABASE_URL") ?? "")?.hostname;
      if (!LOCAL_HOSTS.has(host ?? "")) {
        throw new Error("The simulated provider runs only on the local stack");
      }
      // Every session passes until T22 decides how a local session picks its outcome.
      return new SimulatedVerificationProvider({
        webhookSecret,
        now,
        outcome: "verified",
      });
    }
    default:
      throw new Error("VERIFICATION_PROVIDER must be stripe or simulated");
  }
}
