// The webhook's rules, with the inbox, Stripe and the background runner stood in for, and the time
// passed in. function.e2e.ts sends signed events to the served function on the local stack.
import assert from "node:assert/strict";
import { logger } from "../_shared/log.ts";
import type { ApplyOutcome, Result } from "../_shared/results.ts";
import type { ErrorContext } from "../_shared/sentry.ts";
import {
  type FetchCall,
  mentionsYear,
  NOW,
  withStripe,
} from "../_shared/testing.ts";
import type {
  VerificationEvent,
  VerificationProvider,
} from "../_shared/verification/provider.ts";
import { SimulatedVerificationProvider } from "../_shared/verification/simulated.ts";
import {
  API_VERSION,
  sign,
  StripeIdentityProvider,
} from "../_shared/verification/stripe.ts";
import { type Inbox, MAX_BODY_BYTES, webhookHandler } from "./handler.ts";

const SECRET = "whsec_test_secret";
const URL_ = "http://kong:8000/stripe-webhook";
const KNOWN = "vs_known1";
const HOUR = 60 * 60 * 1000;
// The date of birth Stripe returns, which must end up nowhere but in memory.
const DOB = { year: 1990, month: 5, day: 4 };

type Row = {
  type: string;
  status: "received" | "processed" | "failed";
  attempts: number;
  lastError: string | null;
};

// A Curio error as postgres.js reports one raised through private.raise_error.
const postgresError = (message: string, code: string) =>
  Object.assign(new Error(message), { name: "PostgresError", code });

class FakeInbox implements Inbox {
  rows = new Map<string, Row>();
  /** Sessions Curio started, with the result last applied to each. */
  sessions = new Map<string, { startedAt: Date; result: Result | null }>();
  applied: { sessionId: string; result: Result }[] = [];
  calls: string[] = [];

  receive({ id, type }: VerificationEvent) {
    this.calls.push("receive");
    if (this.rows.has(id)) return Promise.resolve(false);
    this.rows.set(id, {
      type,
      status: "received",
      attempts: 0,
      lastError: null,
    });
    return Promise.resolve(true);
  }

  sessionStarted(sessionId: string) {
    this.calls.push("sessionStarted");
    return Promise.resolve(this.sessions.get(sessionId)?.startedAt ?? null);
  }

  finish(eventId: string, failure: string | null) {
    this.calls.push("finish");
    const row = this.rows.get(eventId)!;
    row.attempts++;
    row.status = failure === null ? "processed" : "failed";
    row.lastError = failure;
    return Promise.resolve();
  }

  apply(sessionId: string, result: Result): Promise<ApplyOutcome> {
    this.calls.push("apply");
    const session = this.sessions.get(sessionId);
    if (!session) return Promise.resolve("ignored");
    this.applied.push({ sessionId, result });
    session.result = result;
    return Promise.resolve("applied");
  }

  /** A session Curio started, as /start would have recorded it. */
  known(sessionId: string, startedAt = NOW) {
    this.sessions.set(sessionId, { startedAt, result: null });
  }
}

const stripe = () =>
  new StripeIdentityProvider({
    apiKey: "rk_test_key",
    webhookSecret: SECRET,
    now: () => NOW,
  });

function setup(provider: () => VerificationProvider = stripe) {
  const inbox = new FakeInbox();
  inbox.known(KNOWN);
  const lines: string[] = [];
  const reports: { error: unknown; context: ErrorContext }[] = [];
  const tasks: Promise<void>[] = [];
  const now = () => NOW;
  const handle = webhookHandler({
    inbox,
    provider,
    now,
    log: (id) =>
      logger("stripe-webhook", id, now, {
        info: (line) => lines.push(line),
        warn: (line) => lines.push(line),
        error: (line) => lines.push(line),
      }),
    report: (error, context) => {
      reports.push({ error, context });
      return Promise.resolve();
    },
    waitUntil: (task) => {
      tasks.push(task);
    },
  });
  return {
    inbox,
    lines,
    reports,
    tasks,
    handle,
    deliver: async (body: string, options?: Signing) =>
      await handle(await signed(body, options)),
    /** Waits for the background work the requests so far started. */
    settle: () => Promise.all(tasks),
    logged: (event: string) =>
      lines.map((line) => JSON.parse(line)).filter((line) =>
        line.event === event
      ),
  };
}

type Signing = { secret?: string; at?: Date };

/** A delivery as Stripe sends one: the body signed in its scheme. */
async function signed(
  body: string,
  { secret = SECRET, at = NOW }: Signing = {},
) {
  const t = Math.floor(at.getTime() / 1000);
  return new Request(URL_, {
    method: "POST",
    headers: {
      "content-type": "application/json; charset=utf-8",
      "stripe-signature": `t=${t},v1=${await sign(body, secret, t)}`,
    },
    body,
  });
}

function eventBody(id: string, type: string, object: Record<string, unknown>) {
  return JSON.stringify({
    id,
    object: "event",
    api_version: API_VERSION,
    created: Math.floor(NOW.getTime() / 1000),
    data: { object },
    livemode: false,
    pending_webhooks: 1,
    request: { id: null, idempotency_key: null },
    type,
  });
}

/** An event about a session, carrying the session as it was when the event was made. */
const sessionEvent = (id: string, status: string, sessionId = KNOWN) =>
  eventBody(id, `identity.verification_session.${status}`, {
    id: sessionId,
    object: "identity.verification_session",
    status: status === "redacted" ? "verified" : status,
    last_error: null,
    redaction: null,
  });

/** The session as Stripe returns it now, verified unless told otherwise. */
const session = (fields: Record<string, unknown> = {}) =>
  Response.json({
    id: KNOWN,
    object: "identity.verification_session",
    status: "verified",
    last_error: null,
    verified_outputs: { dob: DOB },
    redaction: null,
    ...fields,
  });

/** A fetch that fails the test if anything calls it. */
const noNetwork = (call: FetchCall): Response => {
  throw new Error(`Unexpected network call to ${call.url}`);
};

const VERIFIED: Result = {
  status: "verified",
  last_error_code: null,
  age_band: "35-44",
};

Deno.test("EF-WH-01 a valid signed event", async () => {
  const t = setup();
  await withStripe(() => session(), async (calls) => {
    const response = await t.deliver(sessionEvent("evt_1", "verified"));
    assert.equal(response.status, 200);
    // Stored at once, processed after.
    assert.deepEqual(t.inbox.rows.get("evt_1"), {
      type: "identity.verification_session.verified",
      status: "received",
      attempts: 0,
      lastError: null,
    });
    await t.settle();

    // The session re-read with the restricted key, its date of birth expanded.
    assert.equal(calls.length, 1);
    const url = new URL(calls[0].url);
    assert.equal(calls[0].init.method, "GET");
    assert.equal(url.pathname, `/v1/identity/verification_sessions/${KNOWN}`);
    assert.equal(url.searchParams.get("expand[1]"), "verified_outputs.dob");
    assert.equal(
      new Headers(calls[0].init.headers).get("authorization"),
      "Bearer rk_test_key",
    );
  });
  // Applied with the age band worked out in memory, and the event marked processed.
  assert.deepEqual(t.inbox.applied, [{ sessionId: KNOWN, result: VERIFIED }]);
  assert.deepEqual(t.inbox.rows.get("evt_1"), {
    type: "identity.verification_session.verified",
    status: "processed",
    attempts: 1,
    lastError: null,
  });
  assert.deepEqual(t.inbox.calls, [
    "receive",
    "sessionStarted",
    "apply",
    "finish",
  ]);
  const [applied] = t.logged("result_applied");
  assert.equal(applied.event_id, "evt_1");
  assert.equal(applied.session, KNOWN);
  assert.equal(applied.outcome, "applied");
  assert.equal(t.reports.length, 0);
});

Deno.test("EF-WH-01 events the simulated provider signs are processed with its result", async () => {
  const simulated = new SimulatedVerificationProvider({
    webhookSecret: SECRET,
    now: () => NOW,
  });
  const t = setup(() => simulated);
  const deliveries = await simulated.events(KNOWN, "verified");
  await withStripe(noNetwork, async () => {
    for (const { rawBody, signature } of deliveries) {
      const response = await t.handle(
        new Request(URL_, {
          method: "POST",
          headers: { "stripe-signature": signature },
          body: rawBody,
        }),
      );
      assert.equal(response.status, 200);
    }
    await t.settle();
  });
  assert.equal(t.inbox.rows.size, deliveries.length);
  assert.ok(
    [...t.inbox.rows.values()].every((row) => row.status === "processed"),
  );
  // The sandbox's date of birth, 12 January 1970.
  assert.deepEqual(t.inbox.sessions.get(KNOWN)?.result, {
    status: "verified",
    last_error_code: null,
    age_band: "55+",
  });
});

Deno.test("EF-WH-02 a bad, missing or stale signature", async () => {
  const t = setup();
  const body = sessionEvent("evt_2", "verified");
  const minutes = (n: number) => new Date(NOW.getTime() + n * 60 * 1000);
  const goodHeader = (await signed(body)).headers.get("stripe-signature")!;
  const cases: [string, Request][] = [
    ["no signature", new Request(URL_, { method: "POST", body })],
    [
      "not a signature",
      new Request(URL_, {
        method: "POST",
        headers: { "stripe-signature": "not-a-signature" },
        body,
      }),
    ],
    ["another secret", await signed(body, { secret: "whsec_other" })],
    ["six minutes old", await signed(body, { at: minutes(-6) })],
    ["six minutes ahead", await signed(body, { at: minutes(6) })],
    [
      "a body changed after signing",
      new Request(URL_, {
        method: "POST",
        headers: { "stripe-signature": goodHeader },
        body: body.replace("verified", "canceled"),
      }),
    ],
    ["signed, but not an event", await signed("not json")],
    ["no body", new Request(URL_, { method: "GET" })],
  ];
  await withStripe(noNetwork, async () => {
    for (const [what, request] of cases) {
      const response = await t.handle(request);
      assert.equal(response.status, 400, what);
      assert.equal(await response.text(), "", what);
    }
  });
  // Nothing stored, nothing processed, and nobody paged: anyone can call this address.
  assert.equal(t.inbox.rows.size, 0);
  assert.deepEqual(t.inbox.calls, []);
  assert.equal(t.tasks.length, 0);
  assert.equal(t.reports.length, 0);
  assert.equal(t.logged("event_refused").length, cases.length);
  assert.ok(!t.lines.join("\n").includes(SECRET));
});

/** A body streamed in chunks, recording how far it was read and whether it was cancelled. */
function streamed(chunks: Uint8Array[]) {
  const seen = { pulled: 0, cancelled: false };
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      const chunk = chunks[seen.pulled++];
      if (chunk) controller.enqueue(chunk);
      else controller.close();
    },
    cancel() {
      seen.cancelled = true;
    },
    // Nothing is pulled until something reads.
  }, { highWaterMark: 0 });
  return { body, seen };
}

Deno.test("EF-WH-12 a body over 64 KB is refused before it's read, whatever length it declares", async () => {
  const t = setup();
  const kb = (n: number) => new Uint8Array(n * 1024).fill(0x20);
  await withStripe(noNetwork, async () => {
    // Too long by its declared length: not one chunk read.
    const declared = streamed([kb(1)]);
    const response = await t.handle(
      new Request(URL_, {
        method: "POST",
        headers: { "content-length": String(MAX_BODY_BYTES + 1) },
        body: declared.body,
      }),
    );
    assert.equal(response.status, 400);
    assert.equal(declared.seen.pulled, 0);

    // No length, or a false one: the read stops once it passes the limit.
    for (const headers of [{}, { "content-length": "100" }] as HeadersInit[]) {
      const chunked = streamed([kb(40), kb(40), kb(40)]);
      const refused = await t.handle(
        new Request(URL_, { method: "POST", headers, body: chunked.body }),
      );
      assert.equal(refused.status, 400, JSON.stringify(headers));
      assert.ok(chunked.seen.pulled < 3);
      assert.ok(chunked.seen.cancelled);
    }
  });
  assert.equal(t.inbox.rows.size, 0);
  assert.equal(t.reports.length, 0);
  assert.deepEqual(
    t.logged("event_refused").map((line) => line.reason),
    ["too_large", "too_large", "too_large"],
  );

  // A signed event of exactly the limit is read and stored.
  const atLimit = setup();
  const event = sessionEvent("evt_big", "processing");
  const padded = event.padEnd(MAX_BODY_BYTES, " ");
  assert.equal(new TextEncoder().encode(padded).byteLength, MAX_BODY_BYTES);
  await withStripe(() => session({ status: "processing" }), async () => {
    assert.equal((await atLimit.deliver(padded)).status, 200);
    await atLimit.settle();
  });
  assert.equal(atLimit.inbox.rows.get("evt_big")?.status, "processed");
});

Deno.test("EF-WH-12 an upload that breaks off is refused, and nothing is stored or reported", async () => {
  const t = setup();
  let pulls = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (pulls++ === 0) {
        controller.enqueue(new TextEncoder().encode('{"id":"evt_'));
      } else controller.error(new TypeError("connection reset by peer"));
    },
  }, { highWaterMark: 0 });
  await withStripe(noNetwork, async () => {
    const response = await t.handle(
      new Request(URL_, {
        method: "POST",
        headers: { "stripe-signature": "t=1,v1=00" },
        body,
      }),
    );
    assert.equal(response.status, 400);
  });
  assert.equal(pulls, 2, "the body broke off halfway");
  assert.deepEqual(t.inbox.calls, []);
  assert.equal(t.tasks.length, 0);
  assert.equal(t.reports.length, 0);
  assert.deepEqual(t.logged("event_refused").map((line) => line.reason), [
    "body",
  ]);
});

Deno.test("EF-WH-03 the same event delivered twice", async () => {
  const t = setup();
  const body = sessionEvent("evt_3", "verified");
  await withStripe(() => session(), async (calls) => {
    // Twice at once, and once more after it was processed.
    const [first, second] = await Promise.all([
      t.deliver(body),
      t.deliver(body),
    ]);
    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    await t.settle();
    assert.equal((await t.deliver(body)).status, 200);
    await t.settle();
    assert.equal(calls.length, 1, "Stripe is asked once");
  });
  assert.equal(t.tasks.length, 1);
  assert.deepEqual(t.inbox.applied, [{ sessionId: KNOWN, result: VERIFIED }]);
  assert.deepEqual(t.inbox.rows.get("evt_3")?.attempts, 1);
  assert.equal(t.logged("event_repeated").length, 2);
});

Deno.test("EF-WH-04 events out of order", async () => {
  // Stripe's record says verified; the events arrive newest first, each carrying the status it
  // was made with.
  const t = setup();
  await withStripe(() => session(), async () => {
    for (
      const [id, status] of [
        ["evt_4c", "verified"],
        ["evt_4b", "processing"],
        ["evt_4a", "created"],
      ]
    ) {
      assert.equal((await t.deliver(sessionEvent(id, status))).status, 200);
    }
    await t.settle();
  });
  // Only the session as Stripe has it now is ever applied, so the late ones can't undo it.
  assert.deepEqual(t.inbox.applied.map((a) => a.result), [
    VERIFIED,
    VERIFIED,
    VERIFIED,
  ]);
  assert.deepEqual(t.inbox.sessions.get(KNOWN)?.result, VERIFIED);

  // The other way round: a stale "verified" event can't verify a session Stripe sent back for
  // another try.
  const retry = setup();
  await withStripe(
    () =>
      session({
        status: "requires_input",
        last_error: { code: "document_expired" },
        verified_outputs: null,
      }),
    async () => {
      await retry.deliver(sessionEvent("evt_4d", "verified"));
      await retry.settle();
    },
  );
  assert.deepEqual(retry.inbox.sessions.get(KNOWN)?.result, {
    status: "requires_input",
    last_error_code: "document_expired",
    age_band: null,
  });
});

Deno.test("EF-WH-05 an event type Curio doesn't use", async () => {
  const t = setup();
  await withStripe(noNetwork, async () => {
    for (
      const [id, type, object] of [
        ["evt_5a", "payment_intent.succeeded", {
          id: "pi_1",
          object: "payment_intent",
        }],
        ["evt_5b", "identity.verification_report.verified", {
          id: "vr_1",
          object: "identity.verification_report",
        }],
      ] as const
    ) {
      const response = await t.deliver(eventBody(id, type, object));
      assert.equal(response.status, 200, type);
    }
    await t.settle();
  });
  // Stored and marked handled, with nothing read or applied.
  assert.deepEqual(
    [...t.inbox.rows.values()].map(({ status, attempts }) => ({
      status,
      attempts,
    })),
    [{ status: "processed", attempts: 1 }, {
      status: "processed",
      attempts: 1,
    }],
  );
  assert.deepEqual(t.inbox.applied, []);
  assert.deepEqual(
    t.logged("event_ignored").map(({ type, reason }) => ({ type, reason })),
    [
      { type: "payment_intent.succeeded", reason: "unused_type" },
      { type: "identity.verification_report.verified", reason: "unused_type" },
    ],
  );
});

Deno.test("EF-WH-06 an event for a session Curio doesn't know", async () => {
  // Such as another environment's, in the same sandbox: Stripe isn't asked about it.
  const t = setup();
  await withStripe(noNetwork, async () => {
    const response = await t.deliver(
      sessionEvent("evt_6", "verified", "vs_elsewhere1"),
    );
    assert.equal(response.status, 200);
    await t.settle();
  });
  assert.deepEqual(t.inbox.applied, []);
  assert.deepEqual(t.inbox.calls, ["receive", "sessionStarted", "finish"]);
  assert.equal(t.inbox.rows.get("evt_6")?.status, "processed");
  const [line] = t.logged("event_ignored");
  assert.equal(line.session, "vs_elsewhere1");
  assert.equal(line.reason, "unknown_session");
  assert.equal(t.reports.length, 0);
});

Deno.test("EF-WH-07 Stripe is down when the handler re-reads the session", async () => {
  const failures: [string, () => Response, string, number | undefined][] = [
    [
      "a 503",
      () =>
        Response.json({
          error: { message: "Stripe is down for rk_test_key user@example.com" },
        }, { status: 503 }),
      "ProviderError:503",
      503,
    ],
    [
      "a 500",
      () => new Response("oops", { status: 500 }),
      "ProviderError:500",
      500,
    ],
    [
      "a timeout",
      () => {
        throw new DOMException("Signal timed out.", "TimeoutError");
      },
      "TimeoutError",
      undefined,
    ],
    [
      "no network",
      () => {
        throw new TypeError(
          "error sending request for url (https://api.stripe.com/v1/x)",
        );
      },
      "TypeError",
      undefined,
    ],
  ];
  for (const [what, failure, label, status] of failures) {
    const t = setup();
    await withStripe(failure, async () => {
      // The 200 has gone already: Stripe never hears about it.
      assert.equal(
        (await t.deliver(sessionEvent("evt_7", "verified"))).status,
        200,
      );
      await t.settle();
    });
    // Left unprocessed, with the failure's kind alone, and the status as it was.
    assert.deepEqual(t.inbox.rows.get("evt_7"), {
      type: "identity.verification_session.verified",
      status: "failed",
      attempts: 1,
      lastError: label,
    }, what);
    assert.deepEqual(t.inbox.applied, []);
    assert.equal(t.inbox.sessions.get(KNOWN)?.result, null);
    // Reported with the status at most, and Stripe's words nowhere.
    assert.equal(t.reports.length, 1, what);
    assert.equal(t.reports[0].context.httpStatus, status, what);
    const everything = t.lines.join("\n") + JSON.stringify(t.reports) + label;
    for (
      const leak of ["Stripe is down", "rk_test_key", "example.com", "oops"]
    ) {
      assert.ok(!everything.includes(leak), `${what} keeps ${leak}`);
    }
  }
});

Deno.test("EF-WH-08 a redacted event", async () => {
  // A redacted session's date of birth is a placeholder that would read as an adult, and its
  // other fields are no longer the check's.
  const t = setup();
  t.inbox.known("vs_retry1");
  await withStripe(
    (call) =>
      call.url.includes("vs_retry1")
        ? session({
          id: "vs_retry1",
          status: "requires_input",
          last_error: { code: "consent_declined" },
          verified_outputs: null,
          redaction: { status: "redacted" },
        })
        : session({
          verified_outputs: { dob: { year: 1, month: 1, day: 1 } },
          redaction: { status: "redacted" },
        }),
    async () => {
      assert.equal(
        (await t.deliver(sessionEvent("evt_8", "redacted"))).status,
        200,
      );
      // Late events for sessions redacted since are refused the same way.
      assert.equal(
        (await t.deliver(sessionEvent("evt_8b", "verified"))).status,
        200,
      );
      assert.equal(
        (await t.deliver(
          sessionEvent("evt_8c", "requires_input", "vs_retry1"),
        )).status,
        200,
      );
      await t.settle();
    },
  );
  // Recorded as handled; nothing else changes.
  assert.equal(
    t.inbox.rows.get("evt_8")?.type,
    "identity.verification_session.redacted",
  );
  for (const id of ["evt_8", "evt_8b", "evt_8c"]) {
    assert.equal(t.inbox.rows.get(id)?.status, "processed", id);
  }
  assert.deepEqual(t.inbox.applied, []);
  assert.equal(t.inbox.sessions.get(KNOWN)?.result, null);
  assert.equal(t.inbox.sessions.get("vs_retry1")?.result, null);
  assert.equal(t.logged("result_redacted").length, 3);
  assert.equal(t.reports.length, 0);
});

Deno.test("EF-WH-09 the 200 response is sent before any call to Stripe", async () => {
  const t = setup();
  let release!: () => void;
  const stripeAnswers = new Promise<void>((resolve) => release = resolve);
  await withStripe(async () => {
    await stripeAnswers;
    return session();
  }, async (calls) => {
    const response = await t.deliver(sessionEvent("evt_9", "verified"));
    // Answered with Stripe not yet called...
    assert.equal(response.status, 200);
    assert.equal(calls.length, 0);
    assert.deepEqual(t.inbox.calls, ["receive"]);
    // ...and Stripe is called after, while the answer never waited for it.
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(calls.length, 1);
    assert.deepEqual(t.inbox.applied, []);
    release();
    await t.settle();
  });
  assert.deepEqual(t.inbox.applied, [{ sessionId: KNOWN, result: VERIFIED }]);
});

Deno.test("EF-WH-10 the date of birth appears in no column, log line or report", async () => {
  // Processed, and failing on a date that doesn't exist (30 February).
  const t = setup();
  t.inbox.known("vs_bad1");
  await withStripe(
    (call) =>
      call.url.includes("vs_bad1")
        ? session({
          id: "vs_bad1",
          verified_outputs: { dob: { year: 1990, month: 2, day: 30 } },
        })
        : session(),
    async () => {
      await t.deliver(sessionEvent("evt_10", "verified"));
      await t.deliver(sessionEvent("evt_10b", "verified", "vs_bad1"));
      await t.settle();
    },
  );
  assert.deepEqual(t.inbox.applied, [{ sessionId: KNOWN, result: VERIFIED }]);
  assert.equal(t.inbox.rows.get("evt_10b")?.status, "failed");
  assert.equal(t.inbox.rows.get("evt_10b")?.lastError, "Error");
  assert.equal(t.reports.length, 1);
  const reported = t.reports.map(({ error, context }) => ({
    context,
    message: String(error),
    stack: (error as Error).stack,
  }));
  const everything = [
    JSON.stringify([...t.inbox.rows]),
    JSON.stringify(t.inbox.applied),
    JSON.stringify([...t.inbox.sessions]),
    t.lines.join("\n"),
    JSON.stringify(reported),
  ].join("\n");
  assert.ok(!mentionsYear(everything, 1990));
  assert.ok(!/"(year|month|day|dob)"/.test(everything));
});

Deno.test("EF-WH-10 the year is looked for in any form, and not in a random id", () => {
  for (
    const leak of [
      '{"year":1990}',
      "1990-05-04",
      "30-2-1990",
      "04.05.1990",
      "19900504",
      "year_1990",
      "\\n1990",
    ]
  ) {
    assert.ok(mentionsYear(leak, 1990), leak);
  }
  for (
    const chance of [
      "7dc2e98f-886c-4e7f-87ae-aed3b2cf1990",
      "7dc2e98f-1990-4e7f-87ae-aed3b2cf0000",
      "evt_sim01990b2cf",
      "vs_sim0a1990",
      "2027-01-10T12:00:00.199041+00:00",
    ]
  ) {
    assert.ok(!mentionsYear(chance, 1990), chance);
  }
});

Deno.test("EF-WH-11 the restricted key is missing a permission", async () => {
  // Stripe refuses the call, or leaves out the date of birth the key may not read.
  const answers: [string, () => Response, string, number | undefined][] = [
    [
      "refused",
      () =>
        Response.json({
          error: {
            type: "invalid_request_error",
            message:
              "The provided key 'rk_test_***key' does not have the required permissions",
          },
        }, { status: 403 }),
      "ProviderError:403",
      403,
    ],
    [
      "no date of birth",
      () => session({ verified_outputs: {} }),
      "NoDateOfBirth",
      undefined,
    ],
  ];
  for (const [what, answer, label, status] of answers) {
    const t = setup();
    await withStripe(answer, async () => {
      assert.equal(
        (await t.deliver(sessionEvent("evt_11", "verified"))).status,
        200,
      );
      await t.settle();
    });
    // Reported; the status as it was; the event left failed for reconciliation's re-read.
    assert.equal(t.reports.length, 1, what);
    assert.equal(t.reports[0].context.httpStatus, status, what);
    assert.equal(
      t.reports[0].context.backendCall,
      status ? "provider" : undefined,
      what,
    );
    assert.deepEqual(t.inbox.applied, [], what);
    assert.equal(t.inbox.rows.get("evt_11")?.status, "failed", what);
    assert.equal(t.inbox.rows.get("evt_11")?.lastError, label, what);
    assert.ok(!t.lines.join("\n").includes("permissions"), what);
  }
});

Deno.test("EF-WH-15 a check over 48 hours old without its date of birth is recorded, but not reported", async () => {
  // Stripe gives the date of birth for 48 hours; after that reconciliation records the check
  // without one, so a late event finding none is expected.
  for (const [hours, reports] of [[47, 1], [49, 0]]) {
    const t = setup();
    t.inbox.known(KNOWN, new Date(NOW.getTime() - hours * HOUR));
    await withStripe(() => session({ verified_outputs: {} }), async () => {
      await t.deliver(sessionEvent("evt_15", "verified"));
      await t.settle();
    });
    assert.equal(t.reports.length, reports, `${hours} hours`);
    assert.deepEqual(t.inbox.rows.get("evt_15"), {
      type: "identity.verification_session.verified",
      status: "failed",
      attempts: 1,
      lastError: "NoDateOfBirth",
    });
    assert.deepEqual(t.inbox.applied, []);
    assert.equal(t.logged("event_failed").length, 1);
  }
});

Deno.test("EF-WH-13 a failure before the event is stored gets 400, never a 500, so Stripe sends it again", async () => {
  const body = sessionEvent("evt_12", "verified");

  const t = setup();
  t.inbox.receive = () =>
    Promise.reject(postgresError("could not connect to evt_12", "57P01"));
  await withStripe(noNetwork, async () => {
    const response = await t.deliver(body);
    assert.equal(response.status, 400);
  });
  assert.equal(t.tasks.length, 0);
  assert.equal(t.reports.length, 1);
  assert.equal(t.reports[0].context.postgresCode, "57P01");
  assert.equal(t.reports[0].context.path, "/stripe-webhook");
  assert.ok(!t.lines.join("\n").includes("could not connect"));

  // A setting that's wrong, such as the provider: reported, unlike a bad signature.
  const misconfigured = setup(() => {
    throw new Error("VERIFICATION_PROVIDER must be stripe or simulated");
  });
  await withStripe(noNetwork, async () => {
    assert.equal((await misconfigured.deliver(body)).status, 400);
  });
  assert.deepEqual(misconfigured.inbox.calls, []);
  assert.equal(misconfigured.tasks.length, 0);
  assert.equal(misconfigured.reports.length, 1);
});

Deno.test("EF-WH-14 a failure while processing is recorded by its kind, and the task always settles", async () => {
  // The database refusing the result is a fault too.
  const t = setup();
  t.inbox.apply = () => Promise.reject(postgresError("INVALID_INPUT", "PT422"));
  await withStripe(() => session(), async () => {
    await t.deliver(sessionEvent("evt_13", "verified"));
    await t.settle();
  });
  assert.equal(t.inbox.rows.get("evt_13")?.lastError, "PostgresError:PT422");
  assert.equal(t.reports[0].context.postgresCode, "PT422");

  // Marking the event can fail too: logged, and the background task still resolves.
  const unmarked = setup();
  unmarked.inbox.finish = () =>
    Promise.reject(postgresError("terminating connection", "57P01"));
  await withStripe(() => session(), async () => {
    assert.equal(
      (await unmarked.deliver(sessionEvent("evt_14", "verified"))).status,
      200,
    );
    await unmarked.settle();
  });
  assert.equal(unmarked.inbox.rows.get("evt_14")?.status, "received");
  assert.equal(unmarked.logged("event_unmarked")[0].postgres_code, "57P01");
  assert.equal(unmarked.reports.length, 1);
});
