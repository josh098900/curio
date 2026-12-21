// A stand-in for Stripe Identity on the local stack: scripted outcomes as Stripe-shaped, signed
// events and sessions, read by the same code as Stripe's. It makes no calls. Whoever sends an event
// picks the outcome: asked about a session, the provider reports what the last event it was given
// said, and otherwise that the session still waits for its person.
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

type Script = { statuses: VerificationStatus[]; error: string | null };

// The statuses each outcome passes through after the session is created, and its error code.
const SCRIPTS = {
  verified: { statuses: ["processing", "verified"], error: null },
  requires_input: {
    statuses: ["processing", "requires_input"],
    error: "document_unverified_other",
  },
  document_expired: {
    statuses: ["processing", "requires_input"],
    error: "document_expired",
  },
  under_18: {
    statuses: ["processing", "requires_input"],
    error: "under_supported_age",
  },
  consent_declined: { statuses: ["requires_input"], error: "consent_declined" },
  canceled: { statuses: ["canceled"], error: null },
} satisfies Record<string, Script>;

export type Outcome = keyof typeof SCRIPTS;

export const OUTCOMES = Object.keys(SCRIPTS) as Outcome[];

// The date of birth on every verified session in Stripe's sandbox.
const SANDBOX_DOB: DateOfBirth = { year: 1970, month: 1, day: 12 };

const digest = async (text: string) =>
  toHex(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)),
  ).slice(0, 24);

type Settings = {
  webhookSecret?: string;
  now: () => Date;
};

export class SimulatedVerificationProvider implements VerificationProvider {
  #settings: Settings;
  #reported: StripeSession | null = null;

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

  /** The signed webhook deliveries Stripe would send for one try at this session, in order. */
  async events(sessionId: string, outcome: Outcome) {
    const secret = this.#settings.webhookSecret;
    if (!secret) throw new Error("STRIPE_WEBHOOK_SECRET isn't set");
    const { statuses, error }: Script = SCRIPTS[outcome];
    const attempt = crypto.randomUUID().slice(0, 8);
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
        id: `evt_sim${i}${attempt}${sessionId.slice(6)}`,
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

  async parseEvent(rawBody: string, signature: string | null) {
    const event = await parseSignedEvent(
      rawBody,
      signature,
      this.#settings.webhookSecret,
      this.#settings.now(),
    );
    if (event.sessionId) this.#reported = JSON.parse(rawBody).data.object;
    return event;
  }

  fetchResult(sessionId: string) {
    const session = this.#reported?.id === sessionId
      ? { ...this.#reported }
      : this.#session(sessionId, "requires_input", null);
    // Stripe leaves the date of birth out of events, and gives it when the session is read.
    if (session.status === "verified") {
      session.verified_outputs = { dob: SANDBOX_DOB };
    }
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
      redaction: null,
    };
  }
}
