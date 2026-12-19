// Picks the verification provider from VERIFICATION_PROVIDER, the one setting that switches
// between Stripe and the simulated provider (QS-08). Handlers import only this and provider.ts.
import { isLocalStack } from "../local.ts";
import type { VerificationProvider } from "./provider.ts";
import { SimulatedVerificationProvider } from "./simulated.ts";
import { StripeIdentityProvider } from "./stripe.ts";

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
      if (!isLocalStack(settings)) {
        throw new Error("The simulated provider runs only on the local stack");
      }
      // Every local check passes; T24 decides how one picks a decline.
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
