// Stripe Identity over its HTTP API, without the SDK: five calls and the webhook signature check.
import type { DateOfBirth } from "../age.ts";
import {
  type Client,
  ProviderError,
  type SessionHandle,
  VERIFICATION_STATUSES,
  type VerificationEvent,
  type VerificationProvider,
  type VerificationResult,
  type VerificationStatus,
} from "./provider.ts";

const API = "https://api.stripe.com/v1";
// Every call names the version it reads, so upgrading the account can't change the shapes.
export const API_VERSION = "2026-10-28.endive";
// Stripe's iOS SDK expects ephemeral keys made for this version.
const IOS_KEY_VERSION = "2020-08-27";
const TIMEOUT_MS = 10_000;
// Stripe's own libraries accept a signature up to five minutes old.
const TOLERANCE_SECONDS = 300;
// Stripe sends one signature, or two while a secret rolls; more would only cost CPU.
const MAX_SIGNATURES = 3;

const SESSION_ID = /^vs_[A-Za-z0-9]+$/;
const encoder = new TextEncoder();

/** A verification session as Stripe returns it, reduced to the fields Curio reads. */
export type StripeSession = {
  id: string;
  object: "identity.verification_session";
  status: VerificationStatus;
  client_secret?: string | null;
  last_error: { code: string | null } | null;
  verified_outputs?: { dob?: DateOfBirth | null } | null;
  redaction: unknown;
};

export const toHex = (bytes: ArrayBuffer) =>
  Array.from(
    new Uint8Array(bytes),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");

const fromHex = (hex: string) =>
  Uint8Array.from(hex.match(/../g)!, (byte) => parseInt(byte, 16));

const hmacKey = (secret: string, usage: KeyUsage) =>
  crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    [usage],
  );

/** Stripe's signature: HMAC-SHA256 over "<timestamp>.<body>", in hex. */
export async function sign(rawBody: string, secret: string, timestamp: number) {
  return toHex(
    await crypto.subtle.sign(
      "HMAC",
      await hmacKey(secret, "sign"),
      encoder.encode(`${timestamp}.${rawBody}`),
    ),
  );
}

/**
 * Checks a Stripe-Signature header against the raw body, then reads the event. Any v1 signature
 * may match, because Stripe signs with both secrets while one is rolled. Errors never repeat
 * the body.
 */
export async function parseSignedEvent(
  rawBody: string,
  header: string | null,
  secret: string | undefined,
  now: Date,
): Promise<VerificationEvent> {
  if (!secret) throw new Error("STRIPE_WEBHOOK_SECRET isn't set");
  let timestamp = Number.NaN;
  let count = 0;
  const signatures: Uint8Array<ArrayBuffer>[] = [];
  for (const part of (header ?? "").split(",")) {
    const [key, value] = part.split("=");
    if (key === "t" && /^\d+$/.test(value)) timestamp = Number(value);
    if (key === "v1") {
      count++;
      if (/^[0-9a-f]{64}$/.test(value)) signatures.push(fromHex(value));
    }
  }
  // Written so that an invalid clock or timestamp fails too.
  const age = Math.abs(now.getTime() / 1000 - timestamp);
  if (!(age <= TOLERANCE_SECONDS) || count > MAX_SIGNATURES) {
    throw new Error("The webhook signature is invalid");
  }
  const key = await hmacKey(secret, "verify");
  const signed = encoder.encode(`${timestamp}.${rawBody}`);
  let valid = false;
  for (const signature of signatures) {
    if (await crypto.subtle.verify("HMAC", key, signature, signed)) {
      valid = true;
    }
  }
  if (!valid) throw new Error("The webhook signature is invalid");

  let event;
  try {
    event = JSON.parse(rawBody);
  } catch {
    throw new Error("The event is malformed");
  }
  if (typeof event?.id !== "string" || typeof event.type !== "string") {
    throw new Error("The event is malformed");
  }
  const object = event.data?.object;
  const isSession = object?.object === "identity.verification_session" &&
    typeof object.id === "string";
  return {
    id: event.id,
    type: event.type,
    sessionId: isSession ? object.id : null,
  };
}

/**
 * The result Curio applies, from a session Stripe returned. A redacted session's date of birth
 * is a placeholder that reads as an adult, so it's dropped; a session that doesn't say whether
 * it's redacted is refused.
 */
export function toResult(session: StripeSession): VerificationResult {
  if (
    typeof session?.id !== "string" ||
    !VERIFICATION_STATUSES.includes(session.status) ||
    session.redaction === undefined
  ) {
    throw new Error("Stripe returned a malformed session");
  }
  const redacted = session.redaction !== null;
  return {
    sessionId: session.id,
    status: session.status,
    lastErrorCode: session.last_error?.code ?? null,
    dob: redacted ? null : session.verified_outputs?.dob ?? null,
    redacted,
  };
}

// A session id goes into a request path, so only Stripe's own form is allowed.
function sessionPath(sessionId: string) {
  if (!SESSION_ID.test(sessionId)) {
    throw new Error("The session id is malformed");
  }
  return `/identity/verification_sessions/${sessionId}`;
}

type Settings = { apiKey: string; webhookSecret?: string; now: () => Date };

export class StripeIdentityProvider implements VerificationProvider {
  // A true private field, so logging the provider can't print the key or the secret.
  #settings: Settings;

  constructor(settings: Settings) {
    this.#settings = settings;
  }

  async createSession(userId: string, client: Client, idempotencyKey: string) {
    const session = await this.#call<StripeSession>(
      "POST",
      "/identity/verification_sessions",
      {
        type: "document",
        "options[document][require_matching_selfie]": "true",
        "options[document][require_live_capture]": "true",
        client_reference_id: userId,
      },
      { "Idempotency-Key": idempotencyKey },
    );
    return await this.#handle(session, client, idempotencyKey);
  }

  async resumeSession(
    sessionId: string,
    client: Client,
    idempotencyKey: string,
  ) {
    const session = await this.#call<StripeSession>(
      "GET",
      sessionPath(sessionId),
      {},
    );
    return await this.#handle(session, client, idempotencyKey);
  }

  parseEvent(rawBody: string, signature: string | null) {
    return parseSignedEvent(
      rawBody,
      signature,
      this.#settings.webhookSecret,
      this.#settings.now(),
    );
  }

  async fetchResult(sessionId: string) {
    return toResult(
      await this.#call<StripeSession>("GET", sessionPath(sessionId), {
        "expand[0]": "verified_outputs",
        "expand[1]": "verified_outputs.dob",
      }),
    );
  }

  async redact(sessionId: string) {
    await this.#call("POST", `${sessionPath(sessionId)}/redact`, {});
  }

  // Stripe gives a client secret only while the session needs input; iOS also needs a key.
  async #handle(
    session: StripeSession,
    client: Client,
    idempotencyKey: string,
  ): Promise<SessionHandle> {
    if (typeof session.client_secret !== "string") {
      throw new Error("The session has no client secret");
    }
    const handle: SessionHandle = {
      sessionId: session.id,
      clientSecret: session.client_secret,
    };
    if (client === "ios") {
      const key = await this.#call<{ secret?: unknown }>(
        "POST",
        "/ephemeral_keys",
        { verification_session: session.id },
        {
          "Idempotency-Key": `${idempotencyKey}:ios`,
          "Stripe-Version": IOS_KEY_VERSION,
        },
      );
      if (typeof key.secret !== "string") {
        throw new Error("Stripe returned a malformed ephemeral key");
      }
      handle.ephemeralKeySecret = key.secret;
    }
    return handle;
  }

  // Stripe takes form-encoded bodies, and a GET's parameters in the query. A failure says only
  // the status: Stripe's answer can repeat what was sent, or hold a date of birth.
  async #call<T>(
    method: "GET" | "POST",
    path: string,
    params: Record<string, string>,
    headers: Record<string, string> = {},
  ): Promise<T> {
    const query = new URLSearchParams(params);
    const response = await fetch(
      method === "GET" && query.size
        ? `${API}${path}?${query}`
        : `${API}${path}`,
      {
        method,
        headers: {
          Authorization: `Bearer ${this.#settings.apiKey}`,
          "Stripe-Version": API_VERSION,
          ...headers,
        },
        body: method === "GET" ? undefined : query,
        redirect: "error",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      },
    );
    if (!response.ok) {
      await response.body?.cancel();
      throw new ProviderError(response.status);
    }
    try {
      return await response.json();
    } catch {
      throw new Error("Stripe returned a malformed response");
    }
  }
}
