// The ID check behind one interface, so handlers never depend on Stripe directly and one setting
// swaps in the simulated provider (NFR-MAI-02).
import type { DateOfBirth } from "../age.ts";

export type Client = "web" | "ios";

/** A provider's refusal, carrying only its HTTP status: the provider's answer can repeat input. */
export class ProviderError extends Error {
  override name = "ProviderError";

  constructor(readonly status: number) {
    super(`The provider answered ${status}`);
  }
}

/** What an app needs to open the check: a client secret on the web, an ephemeral key on iOS. */
export type SessionHandle = {
  sessionId: string;
  clientSecret: string;
  ephemeralKeySecret?: string;
};

/** A webhook event whose signature has been checked. Its type is the provider's own. */
export type VerificationEvent = {
  id: string;
  type: string;
  /** Null for an event that isn't about a verification session. */
  sessionId: string | null;
};

export const VERIFICATION_STATUSES = [
  "requires_input",
  "processing",
  "verified",
  "canceled",
] as const;

export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

/** A session as the provider reports it now. Status changes are applied only from this. */
export type VerificationResult = {
  sessionId: string;
  status: VerificationStatus;
  lastErrorCode: string | null;
  /** Null once the session is redacted: its date of birth is then a placeholder. */
  dob: DateOfBirth | null;
  redacted: boolean;
};

export interface VerificationProvider {
  /** A new session. A retry with the same key gets the same answer, never a second session. */
  createSession(
    userId: string,
    client: Client,
    idempotencyKey: string,
  ): Promise<SessionHandle>;
  /** An existing session with a fresh client secret, since each one works only once. */
  resumeSession(
    sessionId: string,
    client: Client,
    idempotencyKey: string,
  ): Promise<SessionHandle>;
  /** Throws unless the signature over the raw body is valid and recent. */
  parseEvent(
    rawBody: string,
    signature: string | null,
  ): Promise<VerificationEvent>;
  fetchResult(sessionId: string): Promise<VerificationResult>;
  redact(sessionId: string): Promise<void>;
}
