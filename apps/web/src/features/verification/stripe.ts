import { reportBrowserError } from "@/shared/browser-errors";

/**
 * Stripe serves its script itself and asks for it never to be bundled or hosted elsewhere. Its fraud
 * signals, which watch how a page is used, are for payments, and Curio takes none.
 */
const STRIPE_JS =
  "https://js.stripe.com/endive/stripe.js?advancedFraudSignals=false";

type StripeJs = {
  /** Resolves when the window closes, with an error unless the check was submitted. */
  verifyIdentity(clientSecret: string): Promise<{ error?: object }>;
};

declare global {
  interface Window {
    Stripe?: (publishableKey: string) => StripeJs;
  }
}

/**
 * Stripe.js, loaded the first time someone starts a check, so nothing of Stripe's runs for anyone
 * only reading about it. Rejects, and reports it, when the script or its key doesn't work.
 */
export async function loadStripe(
  publishableKey: string,
  nonce?: string,
): Promise<StripeJs> {
  try {
    if (!window.Stripe) await loadScript(nonce);
    return window.Stripe!(publishableKey);
  } catch (error) {
    reportBrowserError(error);
    throw error;
  }
}

function loadScript(nonce?: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = STRIPE_JS;
    if (nonce) script.nonce = nonce;
    script.onload = () => resolve();
    script.onerror = () => {
      // Taken away, so the next try loads it again.
      script.remove();
      reject(new Error("Stripe.js didn't load."));
    };
    document.head.append(script);
  });
}
