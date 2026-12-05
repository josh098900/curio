// A stand-in for Stripe Identity on the local stack: scripted outcomes as Stripe-shaped, signed
// events and sessions, read by the same code as Stripe's. It keeps nothing and makes no calls.
import type { DateOfBirth } from "../age.ts";
import type {
  Client,
  SessionHandle,
  VerificationProvider,
  VerificationStatus,
} from "./provider.ts";
import {
  API_VERSION,
  parseSignedEvent,
  sign,
  type StripeSession,
  toHex,
  toResult,
} from "./stripe.ts";

export type Outcome =
  | "verified"
  | "requires_input"
  | "under_18"
  | "consent_declined"
  | "canceled";

// The statuses each outcome passes through after the session is created, and its error code.
const SCRIPTS: Record<
  Outcome,
  { statuses: VerificationStatus[]; error: string | null }
> = {
  verified: { statuses: ["processing", "verified"], error: null },
  requires_input: {
    statuses: ["processing", "requires_input"],
    error: "document_unverified_other",
  },
  under_18: {
    statuses: ["processing", "requires_input"],
    error: "under_supported_age",
  },
  consent_declined: { statuses: ["requires_input"], error: "consent_declined" },
  canceled: { statuses: ["canceled"], error: null },
};

// The date of birth on every verified session in Stripe's sandbox.
const SANDBOX_DOB: DateOfBirth = { year: 1970, month: 1, day: 12 };

const digest = async (text: string) =>
  toHex(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)),
  ).slice(0, 24);

type Settings = {
  webhookSecret?: string;
  now: () => Date;
  outcome: Outcome;
};

export class SimulatedVerificationProvider implements VerificationProvider {
  #settings: Settings;

  constructor(settings: Settings) {
    this.#settings = settings;
  }

  // Stripe ties an idempotency key to its request, so the id comes from the user and the key:
  // a retry gets the same session, and another user never does.
  async createSession(userId: string, client: Client, idempotencyKey: string) {
    const sessionId = `vs_sim${await digest(`${userId}\n${idempotencyKey}`)}`;
    return await this.resumeSession(sessionId, client, idempotencyKey);
  }

  async resumeSession(
    sessionId: string,
    client: Client,
    idempotencyKey: string,
  ): Promise<SessionHandle> {
    const suffix = await digest(`${sessionId}\n${idempotencyKey}`);
    return {
      sessionId,
      clientSecret: `${sessionId}_secret_${suffix}`,
      ...(client === "ios" && { ephemeralKeySecret: `ek_sim${suffix}` }),
    };
  }

  /** The signed webhook deliveries Stripe would send for this session, in order. */
  async events(sessionId: string) {
    const secret = this.#settings.webhookSecret;
    if (!secret) throw new Error("STRIPE_WEBHOOK_SECRET isn't set");
    const { statuses, error } = SCRIPTS[this.#settings.outcome];
    const timestamp = Math.floor(this.#settings.now().getTime() / 1000);
    const steps = [
      { type: "created", status: "requires_input" as const, error: null },
      ...statuses.map((status, i) => ({
        type: status,
        status,
        error: i === statuses.length - 1 ? error : null,
      })),
    ];
    return await Promise.all(steps.map(async (step, i) => {
      const rawBody = JSON.stringify({
        id: `evt_sim${i}${sessionId.slice(6)}`,
        object: "event",
        api_version: API_VERSION,
        created: timestamp,
        data: { object: this.#session(sessionId, step.status, step.error) },
        livemode: false,
        pending_webhooks: 1,
        request: { id: null, idempotency_key: null },
        type: `identity.verification_session.${step.type}`,
      });
      const signature = `t=${timestamp},v1=${await sign(
        rawBody,
        secret,
        timestamp,
      )}`;
      return { rawBody, signature };
    }));
  }

  parseEvent(rawBody: string, signature: string | null) {
    return parseSignedEvent(
      rawBody,
      signature,
      this.#settings.webhookSecret,
      this.#settings.now(),
    );
  }

  fetchResult(sessionId: string) {
    const { statuses, error } = SCRIPTS[this.#settings.outcome];
    const status = statuses[statuses.length - 1];
    const session = this.#session(sessionId, status, error);
    if (status === "verified") session.verified_outputs = { dob: SANDBOX_DOB };
    return Promise.resolve(toResult(session));
  }

  // Nothing to redact: no date of birth or image is kept.
  redact(_sessionId: string) {
    return Promise.resolve();
  }

  #session(
    id: string,
    status: VerificationStatus,
    error: string | null,
  ): StripeSession {
    return {
      id,
      object: "identity.verification_session",
      status,
      last_error: error ? { code: error } : null,
      verified_outputs: null,
      redaction: null,
    };
  }
}
