import assert from "node:assert/strict";
import {
  StripeIdentityProvider,
  type StripeSession,
  toResult,
} from "./stripe.ts";

const SECRET = "whsec_current";
const KEY = "rk_test_key";
const NOW = new Date("2027-01-10T12:00:00Z");
const nowSeconds = NOW.getTime() / 1000;

const provider = new StripeIdentityProvider({
  apiKey: KEY,
  webhookSecret: SECRET,
  now: () => NOW,
});

// An event in the shape the sandbox sends.
const body = JSON.stringify({
  id: "evt_1QaZ",
  object: "event",
  api_version: "2026-10-28.endive",
  created: nowSeconds - 2,
  data: {
    object: {
      id: "vs_1QaY",
      object: "identity.verification_session",
      last_error: null,
      livemode: false,
      metadata: {},
      redaction: null,
      status: "verified",
      type: "document",
    },
  },
  livemode: false,
  pending_webhooks: 1,
  request: { id: null, idempotency_key: null },
  type: "identity.verification_session.verified",
});

const parsed = {
  id: "evt_1QaZ",
  type: "identity.verification_session.verified",
  sessionId: "vs_1QaY",
};

// Stripe's scheme, worked out here rather than by the code under test: HMAC-SHA256 over
// "<timestamp>.<body>", in hex.
async function sign(payload: string, secret: string, timestamp: number) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(`${timestamp}.${payload}`),
  );
  return Array.from(
    new Uint8Array(mac),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
}

async function header(
  payload = body,
  timestamp = nowSeconds - 2,
  secrets = [SECRET],
) {
  const signatures = await Promise.all(
    secrets.map((s) => sign(payload, s, timestamp)),
  );
  return [`t=${timestamp}`, ...signatures.map((s) => `v1=${s}`)].join(",");
}

Deno.test("UT-STR-01 a correctly signed Stripe event", async () => {
  assert.deepEqual(await provider.parseEvent(body, await header()), parsed);

  // Other schemes in the header are ignored, as Stripe's libraries ignore them.
  const withV0 = `${await header()},v0=${"0".repeat(64)}`;
  assert.deepEqual(await provider.parseEvent(body, withV0), parsed);

  // An event about something other than a session parses, with no session.
  const other = JSON.stringify({
    id: "evt_2",
    type: "account.updated",
    data: { object: { id: "acct_1", object: "account" } },
  });
  assert.deepEqual(await provider.parseEvent(other, await header(other)), {
    id: "evt_2",
    type: "account.updated",
    sessionId: null,
  });
});

Deno.test("UT-STR-02 a changed body, the wrong secret or no signature", async () => {
  // No refusal repeats the body, which names the event and its session.
  const quiet = (e: Error) => !/evt_1QaZ|vs_1QaY/.test(e.message);
  const changed = body.replace('verified"}', 'verifiec"}');
  assert.notEqual(changed, body);
  await assert.rejects(provider.parseEvent(changed, await header()), quiet);

  await assert.rejects(
    provider.parseEvent(
      body,
      await header(body, nowSeconds, ["whsec_someone_else"]),
    ),
    quiet,
  );

  await assert.rejects(provider.parseEvent(body, null), quiet);
  await assert.rejects(provider.parseEvent(body, ""), quiet);
  // A signature with no timestamp, a timestamp with no signature, and one not in plain digits.
  const signature = await sign(body, SECRET, nowSeconds);
  await assert.rejects(provider.parseEvent(body, `v1=${signature}`), quiet);
  await assert.rejects(provider.parseEvent(body, `t=${nowSeconds}`), quiet);
  await assert.rejects(
    provider.parseEvent(body, `t=${nowSeconds}.0,v1=${signature}`),
    quiet,
  );

  // More signatures than Stripe ever sends, even with the right one among them.
  const crowded = `${await header()}${`,v1=${"0".repeat(64)}`.repeat(3)}`;
  await assert.rejects(provider.parseEvent(body, crowded), quiet);

  // No secret configured.
  const unset = new StripeIdentityProvider({ apiKey: KEY, now: () => NOW });
  await assert.rejects(unset.parseEvent(body, await header()), quiet);

  // Correctly signed, but not an event; the error doesn't repeat the body.
  for (const notAnEvent of ["{not json", '{"id":"evt_3"}']) {
    await assert.rejects(
      provider.parseEvent(notAnEvent, await header(notAnEvent)),
      (e: Error) =>
        !e.message.includes("evt_3") && !e.message.includes("not json"),
    );
  }
});

Deno.test("UT-STR-03 a timestamp outside the tolerance, as in a replay", async () => {
  assert.deepEqual(
    await provider.parseEvent(body, await header(body, nowSeconds - 300)),
    parsed,
  );
  await assert.rejects(
    provider.parseEvent(body, await header(body, nowSeconds - 301)),
  );
  await assert.rejects(
    provider.parseEvent(body, await header(body, nowSeconds + 301)),
  );

  // A clock that gives no time refuses everything, rather than accepting any age.
  const broken = new StripeIdentityProvider({
    apiKey: KEY,
    webhookSecret: SECRET,
    now: () => new Date(Number.NaN),
  });
  await assert.rejects(broken.parseEvent(body, await header()));
});

Deno.test("UT-STR-04 two signatures while the secret is rolled", async () => {
  const rolled = [await header(body, nowSeconds, ["whsec_old", SECRET])];
  rolled.push(await header(body, nowSeconds, [SECRET, "whsec_old"]));
  for (const both of rolled) {
    assert.deepEqual(await provider.parseEvent(body, both), parsed);
  }
  await assert.rejects(
    provider.parseEvent(
      body,
      await header(body, nowSeconds, ["whsec_old", "whsec_older"]),
    ),
  );
});

const session = (fields: Partial<StripeSession>): StripeSession => ({
  id: "vs_1QaY",
  object: "identity.verification_session",
  status: "verified",
  last_error: null,
  verified_outputs: { dob: { year: 1990, month: 5, day: 4 } },
  redaction: null,
  ...fields,
});

Deno.test("UT-STR-05 a redacted session, and malformed ones", () => {
  assert.deepEqual(toResult(session({})), {
    sessionId: "vs_1QaY",
    status: "verified",
    lastErrorCode: null,
    dob: { year: 1990, month: 5, day: 4 },
    redacted: false,
  });

  // Redaction replaces the date of birth with 1 January, year 1, which would read as an adult.
  const redacted = toResult(session({
    redaction: { status: "processing" },
    verified_outputs: { dob: { year: 1, month: 1, day: 1 } },
  }));
  assert.equal(redacted.redacted, true);
  assert.equal(redacted.dob, null);

  // A session that doesn't say whether it's redacted, or has an unknown status or no id.
  const { redaction: _, ...unsaid } = session({});
  for (
    const malformed of [
      unsaid,
      session({ status: "redacted" as StripeSession["status"] }),
      session({ id: undefined as unknown as string }),
    ]
  ) {
    assert.throws(() => toResult(malformed as StripeSession));
  }
});

type Call = { url: string; init: RequestInit };

// Replaces fetch for one test: no network, and each request is recorded.
async function withStripe(
  answers: (call: Call) => Response,
  run: (calls: Call[]) => Promise<void>,
) {
  const calls: Call[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (url, init) => {
    const call = { url: String(url), init: init ?? {} };
    calls.push(call);
    return Promise.resolve(answers(call));
  };
  try {
    await run(calls);
  } finally {
    globalThis.fetch = real;
  }
}

const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status });

const form = (call: Call) =>
  Object.fromEntries(call.init.body as URLSearchParams);

const headers = (call: Call) => new Headers(call.init.headers);

Deno.test("UT-STR-06 Stripe's calls", async () => {
  const fresh = {
    ...session({ status: "requires_input" }),
    client_secret: "vs_1QaY_secret_x",
  };
  const every: Call[] = [];
  await withStripe(
    (call) => {
      every.push(call);
      return json(
        call.url.endsWith("/ephemeral_keys") ? { secret: "ek_test_1" } : fresh,
      );
    },
    async (calls) => {
      assert.deepEqual(
        await provider.createSession("user-1", "web", "start-1"),
        { sessionId: "vs_1QaY", clientSecret: "vs_1QaY_secret_x" },
      );
      const [create] = calls.splice(0);
      assert.equal(
        create.url,
        "https://api.stripe.com/v1/identity/verification_sessions",
      );
      assert.equal(create.init.method, "POST");
      assert.equal(create.init.redirect, "error");
      assert.ok(create.init.signal);
      assert.equal(headers(create).get("Authorization"), `Bearer ${KEY}`);
      assert.equal(headers(create).get("Stripe-Version"), "2026-10-28.endive");
      assert.equal(headers(create).get("Idempotency-Key"), "start-1");
      assert.deepEqual(form(create), {
        type: "document",
        "options[document][require_matching_selfie]": "true",
        "options[document][require_live_capture]": "true",
        client_reference_id: "user-1",
      });

      // iOS also gets an ephemeral key, made for the version its SDK expects.
      const ios = await provider.createSession("user-1", "ios", "start-2");
      assert.equal(ios.ephemeralKeySecret, "ek_test_1");
      const key = calls.splice(0)[1];
      assert.equal(key.url, "https://api.stripe.com/v1/ephemeral_keys");
      assert.equal(headers(key).get("Stripe-Version"), "2020-08-27");
      assert.equal(headers(key).get("Idempotency-Key"), "start-2:ios");
      assert.deepEqual(form(key), { verification_session: "vs_1QaY" });

      // Resuming re-reads the session for a fresh client secret.
      assert.deepEqual(
        await provider.resumeSession("vs_1QaY", "web", "start-3"),
        { sessionId: "vs_1QaY", clientSecret: "vs_1QaY_secret_x" },
      );
      const [resume] = calls.splice(0);
      assert.equal(
        resume.url,
        "https://api.stripe.com/v1/identity/verification_sessions/vs_1QaY",
      );
      assert.equal(resume.init.method, "GET");

      // The result is read with the date of birth expanded.
      assert.equal(
        (await provider.fetchResult("vs_1QaY")).sessionId,
        "vs_1QaY",
      );
      const [read] = calls.splice(0);
      const url = new URL(read.url);
      assert.equal(url.pathname, "/v1/identity/verification_sessions/vs_1QaY");
      assert.deepEqual(url.searchParams.getAll("expand[0]"), [
        "verified_outputs",
      ]);
      assert.deepEqual(url.searchParams.getAll("expand[1]"), [
        "verified_outputs.dob",
      ]);

      await provider.redact("vs_1QaY");
      const [redact] = calls.splice(0);
      assert.equal(
        redact.url,
        "https://api.stripe.com/v1/identity/verification_sessions/vs_1QaY/redact",
      );
      assert.equal(redact.init.method, "POST");

      // Every call goes to Stripe's fixed address with the restricted key, the pinned version
      // (iOS keys their own), a timeout and no redirects.
      assert.equal(every.length, 6);
      for (const call of every) {
        assert.equal(new URL(call.url).origin, "https://api.stripe.com");
        assert.equal(headers(call).get("Authorization"), `Bearer ${KEY}`);
        assert.equal(
          headers(call).get("Stripe-Version"),
          call.url.endsWith("/ephemeral_keys")
            ? "2020-08-27"
            : "2026-10-28.endive",
        );
        assert.equal(call.init.redirect, "error");
        assert.ok(call.init.signal);
      }

      // A session id that isn't Stripe's never reaches a request.
      for (
        const id of ["vs_1/../x", "vs_1?expand=x", "https://evil.example", ""]
      ) {
        await assert.rejects(provider.fetchResult(id));
        await assert.rejects(provider.resumeSession(id, "web", "k"));
        await assert.rejects(provider.redact(id));
      }
      assert.equal(calls.length, 0);
    },
  );

  // Failures say only the status, never what Stripe answered.
  const answers = [
    json({ error: { message: "dob 1990-05-04 secret" } }, 402),
    new Response("dob=1990-05-04 secret", { status: 200 }),
  ];
  for (const answer of answers) {
    await withStripe(() => answer, async () => {
      await assert.rejects(
        provider.fetchResult("vs_1QaY"),
        (e: Error) =>
          !e.message.includes("1990") && !e.message.includes("secret"),
      );
    });
  }

  // A session with no client secret, or an ephemeral key with no secret.
  await withStripe(() => json(session({ status: "verified" })), async () => {
    await assert.rejects(provider.resumeSession("vs_1QaY", "web", "k"));
  });
  await withStripe(
    (call) => json(call.url.endsWith("/ephemeral_keys") ? {} : fresh),
    async () => {
      await assert.rejects(provider.createSession("user-1", "ios", "k"));
    },
  );
});
