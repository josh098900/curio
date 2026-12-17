import assert from "node:assert/strict";
import type { VerificationResult } from "./provider.ts";
import { type Outcome, SimulatedVerificationProvider } from "./simulated.ts";
import { StripeIdentityProvider } from "./stripe.ts";

const SECRET = "whsec_local";
const NOW = new Date("2027-01-10T12:00:00Z");
const now = () => NOW;

// Stripe's own parser reads the simulated events, so both providers share one shape.
const stripe = new StripeIdentityProvider({
  apiKey: "rk_test_unused",
  webhookSecret: SECRET,
  now,
});

const simulated = (outcome: Outcome) =>
  new SimulatedVerificationProvider({ webhookSecret: SECRET, now, outcome });

const type = (status: string) => `identity.verification_session.${status}`;

// The fields of every event Stripe sends, and those of a session that Curio reads.
const EVENT_FIELDS = [
  "api_version",
  "created",
  "data",
  "id",
  "livemode",
  "object",
  "pending_webhooks",
  "request",
  "type",
];
const SESSION_FIELDS = ["id", "last_error", "object", "redaction", "status"];

const unverified = { lastErrorCode: null, dob: null, redacted: false };

// Each outcome's events and final session, as the sandbox produced them. The sandbox can't
// produce under 18: its code is Stripe's documented one, and its steps are assumed to match a
// failed document's.
const cases: [Outcome, string[], Omit<VerificationResult, "sessionId">][] = [
  ["verified", ["created", "processing", "verified"], {
    ...unverified,
    status: "verified",
    dob: { year: 1970, month: 1, day: 12 },
  }],
  ["requires_input", ["created", "processing", "requires_input"], {
    ...unverified,
    status: "requires_input",
    lastErrorCode: "document_unverified_other",
  }],
  ["under_18", ["created", "processing", "requires_input"], {
    ...unverified,
    status: "requires_input",
    lastErrorCode: "under_supported_age",
  }],
  // Declining consent skips processing.
  ["consent_declined", ["created", "requires_input"], {
    ...unverified,
    status: "requires_input",
    lastErrorCode: "consent_declined",
  }],
  ["canceled", ["created", "canceled"], { ...unverified, status: "canceled" }],
];

Deno.test("UT-SIM-01 each scripted outcome, in Stripe's shapes", async () => {
  for (const [outcome, statuses, result] of cases) {
    const provider = simulated(outcome);
    const { sessionId } = await provider.createSession("user-1", "web", "k");

    const events = await provider.events(sessionId);
    for (const { rawBody } of events) {
      const event = JSON.parse(rawBody);
      assert.deepEqual(Object.keys(event).sort(), EVENT_FIELDS);
      assert.deepEqual(
        Object.keys(event.data.object).sort(),
        SESSION_FIELDS,
      );
    }
    const parsed = await Promise.all(
      events.map((e) => stripe.parseEvent(e.rawBody, e.signature)),
    );
    assert.deepEqual(parsed.map((e) => e.type), statuses.map(type), outcome);
    assert.ok(parsed.every((e) => e.sessionId === sessionId), outcome);
    assert.equal(new Set(parsed.map((e) => e.id)).size, parsed.length);

    assert.deepEqual(await provider.fetchResult(sessionId), {
      sessionId,
      ...result,
    });
  }
});

Deno.test("UT-SIM-01 sessions and signatures behave as Stripe's do", async () => {
  const provider = simulated("verified");
  const first = await provider.createSession("user-1", "web", "start-1");
  assert.match(first.sessionId, /^vs_[A-Za-z0-9]+$/);
  assert.equal(first.ephemeralKeySecret, undefined);

  // The same key gives the same session; another key, or another user, a new one.
  assert.deepEqual(
    await provider.createSession("user-1", "web", "start-1"),
    first,
  );
  for (const [user, key] of [["user-1", "start-2"], ["user-2", "start-1"]]) {
    assert.notEqual(
      (await provider.createSession(user, "web", key)).sessionId,
      first.sessionId,
    );
  }

  // Resuming gives the same session with a fresh client secret; iOS gets a key as well.
  const resumed = await provider.resumeSession(
    first.sessionId,
    "ios",
    "start-3",
  );
  assert.equal(resumed.sessionId, first.sessionId);
  assert.notEqual(resumed.clientSecret, first.clientSecret);
  assert.equal(typeof resumed.ephemeralKeySecret, "string");

  // Its events need the signature, as Stripe's do.
  const [event] = await provider.events(first.sessionId);
  assert.equal(
    (await provider.parseEvent(event.rawBody, event.signature)).sessionId,
    first.sessionId,
  );
  await assert.rejects(provider.parseEvent(event.rawBody, null));
  // With no secret it signs nothing.
  await assert.rejects(
    new SimulatedVerificationProvider({ now, outcome: "verified" }).events(
      first.sessionId,
    ),
  );
});
