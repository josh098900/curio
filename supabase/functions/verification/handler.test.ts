// The verification function's rules, with the database and the provider stood in for, and the
// time passed in. function.e2e.ts runs the served function against the local stack.
import assert from "node:assert/strict";
import { logger } from "../_shared/log.ts";
import type { ApplyOutcome, Result } from "../_shared/results.ts";
import type { ErrorContext } from "../_shared/sentry.ts";
import {
  assertError,
  type FetchCall,
  NOW,
  withStripe,
} from "../_shared/testing.ts";
import type { VerificationProvider } from "../_shared/verification/provider.ts";
import { SimulatedVerificationProvider } from "../_shared/verification/simulated.ts";
import { StripeIdentityProvider } from "../_shared/verification/stripe.ts";
import {
  type Dependencies,
  type Profile,
  type ProviderName,
  type Session,
  type Store,
  verificationHandler,
} from "./handler.ts";

const HOUR = 60 * 60 * 1000;
const USER = "0d4b5f3e-1c7a-4e8b-9a2f-6b1d3c5e7f90";
// A made-up key, long enough to pass the length check.
const CRON_KEY = "cron-".repeat(8);
const BASE = "http://kong:8000/verification";

// A Curio error as postgres.js reports one raised through private.raise_error.
const curioError = (code: string, status: number) =>
  Object.assign(new Error(code), {
    name: "PostgresError",
    code: `PT${status}`,
  });

/** The database's effect on the profile, enough for the handler's own checks. */
function profileStatus({ status, last_error_code, age_band }: Result) {
  if (status === "processing") return "pending";
  if (status === "canceled") return "unverified";
  if (status === "verified") return age_band ? "verified" : "requires_input";
  if (last_error_code === null) return "pending";
  return ["consent_declined", "under_supported_age"].includes(last_error_code)
    ? "refused"
    : "requires_input";
}

class FakeStore implements Store {
  profiles = new Map<string, Profile>([[USER, {
    accountStatus: "active",
    verificationStatus: "unverified",
    onboarded: true,
  }]]);
  sessions: (Session & { userId: string; provider: ProviderName })[] = [];
  applied: { sessionId: string; result: Result }[] = [];
  tokensLeft = 3;
  calls: string[] = [];
  openQuery: unknown[] = [];

  profile(userId: string) {
    this.calls.push("profile");
    return Promise.resolve(this.profiles.get(userId) ?? null);
  }

  consumeRateLimit(_userId: string) {
    this.calls.push("consumeRateLimit");
    if (this.tokensLeft < 1) {
      return Promise.reject(curioError("RATE_LIMITED", 429));
    }
    this.tokensLeft--;
    return Promise.resolve();
  }

  latestSession(userId: string) {
    this.calls.push("latestSession");
    return Promise.resolve(
      this.sessions.filter((s) => s.userId === userId).at(-1) ?? null,
    );
  }

  sessionCount(userId: string) {
    this.calls.push("sessionCount");
    return Promise.resolve(
      this.sessions.filter((s) => s.userId === userId).length,
    );
  }

  async recordSession(
    userId: string,
    provider: ProviderName,
    sessionId: string,
  ) {
    this.calls.push("recordSession");
    this.sessions.push({
      userId,
      provider,
      sessionId,
      status: "requires_input",
      createdAt: NOW,
    });
    return await this.apply(sessionId, {
      status: "requires_input",
      last_error_code: null,
      age_band: null,
    });
  }

  apply(sessionId: string, result: Result): Promise<ApplyOutcome> {
    this.calls.push("apply");
    const session = this.sessions.find((s) => s.sessionId === sessionId);
    if (!session) return Promise.resolve("ignored");
    this.applied.push({ sessionId, result });
    session.status = result.status;
    this.profiles.get(session.userId)!.verificationStatus = profileStatus(
      result,
    );
    return Promise.resolve("applied");
  }

  openSessions(unchangedSince: Date, changedAfter: Date, limit: number) {
    this.calls.push("openSessions");
    this.openQuery = [unchangedSince, changedAfter, limit];
    return Promise.resolve(
      this.sessions.filter((s) =>
        s.status === "processing" || s.status === "requires_input"
      ),
    );
  }

  /** An earlier start's session, as /start would have recorded it. */
  open(
    sessionId: string,
    createdAt = NOW,
    userId = USER,
    status: Session["status"] = "requires_input",
  ) {
    this.sessions.push({
      userId,
      provider: "stripe",
      sessionId,
      status,
      createdAt,
    });
    this.profiles.get(userId)!.verificationStatus = "pending";
  }
}

type Setup = {
  provider?: VerificationProvider;
  name?: ProviderName;
  cronKey?: string;
};

function setup(options: Setup = {}) {
  const store = new FakeStore();
  const lines: string[] = [];
  const reports: { error: unknown; context: ErrorContext }[] = [];
  let providerBuilt = 0;
  const now = () => NOW;
  const deps: Dependencies = {
    store,
    provider: () => {
      providerBuilt++;
      return {
        provider: options.provider ?? stripe(),
        name: options.name ?? "stripe",
      };
    },
    tokens: {
      userId: (authorization) =>
        Promise.resolve(authorization === `Bearer user-token` ? USER : null),
    },
    cronKey: options.cronKey ?? CRON_KEY,
    now,
    log: (id) =>
      logger("verification", id, now, {
        info: (line) => lines.push(line),
        warn: (line) => lines.push(line),
        error: (line) => lines.push(line),
      }),
    report: (error, context) => {
      reports.push({ error, context });
      return Promise.resolve();
    },
  };
  const handle = verificationHandler(deps);
  return {
    store,
    lines,
    reports,
    providerBuilt: () => providerBuilt,
    start: (
      body: unknown = { client: "web" },
      authorization = "Bearer user-token",
    ) =>
      handle(
        new Request(`${BASE}/start`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            ...(authorization && { authorization }),
          },
          body: typeof body === "string" ? body : JSON.stringify(body),
        }),
      ),
    reconcile: (authorization: string | null = `Bearer ${CRON_KEY}`) =>
      handle(
        new Request(`${BASE}/reconcile`, {
          method: "POST",
          headers: authorization ? { authorization } : {},
        }),
      ),
    handle,
  };
}

const stripe = () =>
  new StripeIdentityProvider({ apiKey: "rk_test_key", now: () => NOW });

/** A fetch that fails the test if anything calls it. */
const noNetwork = (call: FetchCall): Response => {
  throw new Error(`Unexpected network call to ${call.url}`);
};

const method = (call: FetchCall) => call.init.method ?? "GET";
const pathOf = (call: FetchCall) => new URL(call.url).pathname;
const form = (call: FetchCall) => call.init.body as URLSearchParams;
const header = (call: FetchCall, name: string) =>
  new Headers(call.init.headers).get(name);

const isSessionCreate = (call: FetchCall) =>
  method(call) === "POST" &&
  pathOf(call) === "/v1/identity/verification_sessions";
const isRetrieve = (call: FetchCall) =>
  method(call) === "GET" &&
  pathOf(call).startsWith("/v1/identity/verification_sessions/");
const isResult = (call: FetchCall) =>
  isRetrieve(call) && new URL(call.url).searchParams.has("expand[0]");

const session = (fields: Record<string, unknown>) =>
  Response.json({
    id: "vs_new1",
    object: "identity.verification_session",
    status: "requires_input",
    client_secret: "vs_new1_secret_first",
    last_error: null,
    redaction: null,
    ...fields,
  });

Deno.test("EF-VER-01 /start from the web, first attempt", async () => {
  const t = setup();
  await withStripe((call) => {
    assert.ok(isSessionCreate(call), "only the new session is asked for");
    // Nothing is recorded until Stripe has answered.
    assert.equal(t.store.sessions.length, 0);
    return session({});
  }, async (calls) => {
    const response = await t.start({ client: "web" });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      clientSecret: "vs_new1_secret_first",
    });

    // A document and a matching selfie, under the caller's key for their first attempt.
    assert.equal(calls.length, 1);
    assert.equal(form(calls[0]).get("type"), "document");
    assert.equal(
      form(calls[0]).get("options[document][require_matching_selfie]"),
      "true",
    );
    assert.equal(form(calls[0]).get("client_reference_id"), USER);
    assert.equal(header(calls[0], "idempotency-key"), `${USER}:0`);
  });

  // Recorded, and its first result applied, which makes the profile pending.
  assert.deepEqual(
    t.store.sessions.map(({ userId, provider, sessionId, status }) => ({
      userId,
      provider,
      sessionId,
      status,
    })),
    [{
      userId: USER,
      provider: "stripe",
      sessionId: "vs_new1",
      status: "requires_input",
    }],
  );
  assert.equal(t.store.profiles.get(USER)?.verificationStatus, "pending");
  assert.deepEqual(t.store.calls, [
    "profile",
    "latestSession",
    "consumeRateLimit",
    "sessionCount",
    "recordSession",
    "apply",
  ]);
  // The log names the session and the outcome, never the secret.
  assert.ok(t.lines.some((line) => line.includes('"event":"session_created"')));
  assert.ok(!t.lines.join("\n").includes("secret_first"));
});

Deno.test("EF-VER-18 /start takes client web or ios, and nothing else", async () => {
  const t = setup();
  await withStripe(noNetwork, async () => {
    for (
      const [body, rule] of [
        [{}, "required"],
        ["not json", "required"],
        ["", "required"],
        [[], "required"],
        ["null", "required"],
        [{ client: null }, "required"],
        [{ client: "android" }, "invalid"],
        [{ client: "WEB" }, "invalid"],
      ] as const
    ) {
      const response = await t.start(body);
      assert.equal(response.status, 422, JSON.stringify(body));
      assert.deepEqual(await response.json(), {
        code: "PT422",
        message: "INVALID_INPUT",
        details: JSON.stringify({ client: rule }),
        hint: null,
      });
    }
  });
  assert.deepEqual(t.store.calls, []);
});

Deno.test("EF-VER-02 /start from iOS", async () => {
  const t = setup();
  await withStripe(
    (call) =>
      pathOf(call) === "/v1/ephemeral_keys"
        ? Response.json({ secret: "ek_test_fresh" })
        : session({}),
    async (calls) => {
      const response = await t.start({ client: "ios" });
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), {
        verificationSessionId: "vs_new1",
        ephemeralKeySecret: "ek_test_fresh",
      });
      assert.equal(calls.length, 2);
      assert.equal(form(calls[1]).get("verification_session"), "vs_new1");
    },
  );
  assert.equal(t.store.sessions.length, 1);
  assert.ok(!t.lines.join("\n").includes("ek_test_fresh"));
});

Deno.test("EF-VER-03 /start again while a session is open", async () => {
  const t = setup();
  t.store.open("vs_open1");
  await withStripe((call) => {
    assert.ok(
      isRetrieve(call),
      "the session is retrieved, never created again",
    );
    return session({
      id: "vs_open1",
      client_secret: "vs_open1_secret_fresh",
      last_error: { code: "document_unverified_other" },
    });
  }, async (calls) => {
    const response = await t.start({ client: "web" });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      clientSecret: "vs_open1_secret_fresh",
    });
    // Re-read first, then retrieved for a fresh secret.
    assert.equal(calls.length, 2);
    assert.ok(isResult(calls[0]));
    assert.ok(isRetrieve(calls[1]) && !isResult(calls[1]));
  });
  // The re-read's reason to try again is applied, and no second session is made.
  assert.deepEqual(t.store.applied, [{
    sessionId: "vs_open1",
    result: {
      status: "requires_input",
      last_error_code: "document_unverified_other",
      age_band: null,
    },
  }]);
  assert.equal(t.store.sessions.length, 1);
  assert.ok(!t.store.calls.includes("recordSession"));
});

Deno.test("EF-VER-16 a check still processing gets NOT_VERIFIED, using no try", async () => {
  // Stored as processing: refused before the rate limit, without asking Stripe.
  const t = setup();
  t.store.open("vs_open1", NOW, USER, "processing");
  await withStripe(noNetwork, async () => {
    await assertError(await t.start(), 403, "NOT_VERIFIED");
  });
  assert.deepEqual(t.store.calls, ["profile", "latestSession"]);
  assert.equal(t.providerBuilt(), 0);

  // Found processing when re-read: neither resumed nor replaced, so its result still reaches
  // the profile.
  const reread = setup();
  reread.store.open("vs_open1");
  await withStripe(
    (call) => {
      assert.ok(isResult(call));
      return session({
        id: "vs_open1",
        status: "processing",
        client_secret: null,
      });
    },
    async (calls) => {
      await assertError(await reread.start(), 403, "NOT_VERIFIED");
      assert.equal(calls.length, 1);
    },
  );
  assert.equal(reread.store.sessions.length, 1);
  assert.equal(reread.store.profiles.get(USER)?.verificationStatus, "pending");
});

Deno.test("EF-VER-19 a result that can't be applied yet leaves the open session as it is", async () => {
  // Verified, but the date of birth missing within 48 hours: neither resumed nor replaced.
  const t = setup();
  t.store.open("vs_open1", new Date(NOW.getTime() - 2 * HOUR));
  await withStripe(
    () =>
      session({
        id: "vs_open1",
        status: "verified",
        client_secret: null,
        verified_outputs: { dob: null },
      }),
    async (calls) => {
      await assertError(await t.start(), 503, "UNAVAILABLE");
      assert.equal(calls.length, 1);
    },
  );
  assert.deepEqual(t.store.applied, []);
  assert.equal(t.store.sessions.length, 1);
});

Deno.test("EF-VER-20 a session that ended is replaced by a new one, under a new key", async () => {
  for (const ended of ["canceled", "verified_unreadable"]) {
    const t = setup();
    // Started more than 48 hours before, so a verified result without a date of birth is final.
    t.store.open("vs_old1", new Date(NOW.getTime() - 49 * HOUR));
    await withStripe(
      (call) => {
        if (isResult(call)) {
          return session({
            id: "vs_old1",
            client_secret: null,
            ...(ended === "canceled"
              ? { status: "canceled" }
              : { status: "verified", verified_outputs: { dob: null } }),
          });
        }
        assert.ok(isSessionCreate(call));
        assert.equal(header(call, "idempotency-key"), `${USER}:1`);
        return session({ id: "vs_new2", client_secret: "vs_new2_secret" });
      },
      async () => {
        const response = await t.start();
        assert.deepEqual(await response.json(), {
          clientSecret: "vs_new2_secret",
        });
      },
    );
    assert.deepEqual(t.store.sessions.map((s) => s.sessionId), [
      "vs_old1",
      "vs_new2",
    ]);
    assert.equal(
      t.store.profiles.get(USER)?.verificationStatus,
      "pending",
      ended,
    );
  }
});

Deno.test("EF-VER-04 a start the rate limit refuses reaches neither Stripe nor the sessions", async () => {
  const t = setup();
  t.store.tokensLeft = 0;
  await withStripe(noNetwork, async () => {
    await assertError(await t.start(), 429, "RATE_LIMITED");
  });
  assert.deepEqual(t.store.calls, [
    "profile",
    "latestSession",
    "consumeRateLimit",
  ]);
  assert.equal(t.providerBuilt(), 0);
});

Deno.test("EF-VER-04 every start, a resumed one included, uses a token", async () => {
  const t = setup({
    provider: new SimulatedVerificationProvider({
      now: () => NOW,
      outcome: "requires_input",
    }),
    name: "simulated",
  });
  await withStripe(noNetwork, async () => {
    for (let i = 0; i < 3; i++) {
      assert.equal((await t.start()).status, 200, `start ${i + 1}`);
    }
    await assertError(await t.start(), 429, "RATE_LIMITED");
  });
  assert.equal(t.store.sessions.length, 1);
});

Deno.test("EF-VER-05 a verified person gets ALREADY_VERIFIED, using no token", async () => {
  const t = setup();
  t.store.profiles.get(USER)!.verificationStatus = "verified";
  await withStripe(noNetwork, async () => {
    await assertError(await t.start(), 409, "ALREADY_VERIFIED");
  });
  assert.deepEqual(t.store.calls, ["profile"]);
});

Deno.test("EF-VER-05 a result that verified the open session gives ALREADY_VERIFIED", async () => {
  const t = setup();
  t.store.open("vs_open1");
  await withStripe(
    () =>
      session({
        id: "vs_open1",
        status: "verified",
        client_secret: null,
        verified_outputs: { dob: { year: 1990, month: 5, day: 4 } },
      }),
    async () => {
      await assertError(await t.start(), 409, "ALREADY_VERIFIED");
    },
  );
  assert.deepEqual(t.store.applied[0].result, {
    status: "verified",
    last_error_code: null,
    age_band: "35-44",
  });
});

Deno.test("EF-VER-06 a refused person gets VERIFICATION_FINAL, using no token", async () => {
  const t = setup();
  t.store.profiles.get(USER)!.verificationStatus = "refused";
  await withStripe(noNetwork, async () => {
    await assertError(await t.start(), 403, "VERIFICATION_FINAL");
  });
  assert.deepEqual(t.store.calls, ["profile"]);
});

Deno.test("EF-VER-14 consent declined before its webhook arrives is final: no client secret", async () => {
  const t = setup();
  t.store.open("vs_open1");
  await withStripe((call) => {
    assert.ok(isResult(call), "the declined session is never resumed");
    return session({
      id: "vs_open1",
      client_secret: "vs_open1_secret_must_not_leave",
      last_error: { code: "consent_declined" },
    });
  }, async (calls) => {
    await assertError(await t.start(), 403, "VERIFICATION_FINAL");
    assert.equal(calls.length, 1);
  });
  assert.equal(t.store.profiles.get(USER)?.verificationStatus, "refused");
  assert.equal(t.store.sessions.length, 1);
});

Deno.test("EF-VER-07 a suspended person gets SUSPENDED, even when verified", async () => {
  for (
    const [verificationStatus, onboarded] of [
      ["verified", true],
      ["unverified", true],
      ["refused", true],
      ["unverified", false],
    ] as const
  ) {
    const t = setup();
    t.store.profiles.set(USER, {
      accountStatus: "suspended",
      verificationStatus,
      onboarded,
    });
    await withStripe(noNetwork, async () => {
      await assertError(await t.start(), 403, "SUSPENDED");
    });
    assert.deepEqual(t.store.calls, ["profile"]);
  }
});

Deno.test("EF-VER-17 an account with no profile, or one being deleted, gets NOT_ALLOWED", async () => {
  for (
    const profile of [null, {
      accountStatus: "deleted",
      verificationStatus: "verified",
      onboarded: true,
    }]
  ) {
    const t = setup();
    if (profile) t.store.profiles.set(USER, profile);
    else t.store.profiles.clear();
    await withStripe(noNetwork, async () => {
      await assertError(await t.start(), 403, "NOT_ALLOWED");
    });
    assert.deepEqual(t.store.calls, ["profile"]);
  }
  // The rate limiter's own refusal of a profile deleted since.
  const t = setup();
  t.store.consumeRateLimit = () =>
    Promise.reject(curioError("NOT_ALLOWED", 403));
  await assertError(await t.start(), 403, "NOT_ALLOWED");
});

Deno.test("EF-VER-15 an account that hasn't finished onboarding gets NOT_ALLOWED, using no token", async () => {
  const t = setup();
  t.store.profiles.get(USER)!.onboarded = false;
  await withStripe(noNetwork, async () => {
    await assertError(await t.start(), 403, "NOT_ALLOWED");
  });
  assert.deepEqual(t.store.calls, ["profile"]);
});

Deno.test("EF-VER-08 Stripe errors or times out", async () => {
  const failures: [string, (call: FetchCall) => Response][] = [
    ["an error", () =>
      Response.json(
        {
          error: {
            message: "Invalid API key rk_test_key for user@example.com",
          },
        },
        { status: 401 },
      )],
    ["a timeout", () => {
      throw new DOMException("Signal timed out.", "TimeoutError");
    }],
    ["no network", () => {
      throw new TypeError(
        "error sending request for url (https://api.stripe.com/v1/x)",
      );
    }],
  ];
  for (const [what, failure] of failures) {
    for (const client of ["web", "ios"]) {
      const t = setup();
      // For iOS the session is made, then the ephemeral key fails.
      await withStripe(
        (call) =>
          client === "ios" && isSessionCreate(call)
            ? session({})
            : failure(call),
        async () => {
          await assertError(await t.start({ client }), 503, "UNAVAILABLE");
        },
      );
      // Nothing half-written: no session, and the profile as it was.
      assert.equal(t.store.sessions.length, 0, `${what}, ${client}`);
      assert.equal(
        t.store.profiles.get(USER)?.verificationStatus,
        "unverified",
      );
      // Logged and reported with the status at most, never Stripe's words.
      const logged = t.lines.join("\n");
      for (
        const leak of [
          "Invalid API key",
          "rk_test_key",
          "user@example.com",
          "api.stripe.com",
        ]
      ) {
        assert.ok(!logged.includes(leak), `${what} logs ${leak}`);
      }
      assert.equal(t.reports.length, 1);
      assert.equal(
        t.reports[0].context.backendCall,
        what === "no network" ? undefined : "provider",
      );
    }
  }

  // An open session whose re-read fails is left as it was.
  const t = setup();
  t.store.open("vs_open1");
  await withStripe(() => new Response("{}", { status: 500 }), async () => {
    await assertError(await t.start(), 503, "UNAVAILABLE");
  });
  assert.deepEqual(t.store.applied, []);
  assert.deepEqual(t.reports[0].context, {
    requestId: t.reports[0].context.requestId,
    method: "POST",
    path: "/verification/start",
    backendCall: "provider",
    httpStatus: 500,
  });
});

Deno.test("EF-VER-21 a database failure is UNAVAILABLE, with its code alone", async () => {
  const t = setup();
  t.store.profile = () =>
    Promise.reject(
      Object.assign(new Error("duplicate key value (email)=(a@b.c)"), {
        name: "PostgresError",
        code: "23505",
      }),
    );
  await assertError(await t.start(), 503, "UNAVAILABLE");
  assert.ok(!t.lines.join("\n").includes("a@b.c"));
  assert.ok(t.lines.some((line) => line.includes('"postgres_code":"23505"')));
  assert.equal(t.reports[0].context.backendCall, "database");
  assert.equal(t.reports[0].context.postgresCode, "23505");

  // A Curio code where none is expected is a fault too.
  const applying = setup();
  applying.store.open("vs_open1");
  applying.store.apply = () => Promise.reject(curioError("INVALID_INPUT", 422));
  await withStripe(() => session({ id: "vs_open1" }), async () => {
    await assertError(await applying.start(), 503, "UNAVAILABLE");
  });
  assert.equal(applying.reports[0].context.postgresCode, "PT422");

  // So is the rate limiter failing for any reason but its own two.
  const limiting = setup();
  limiting.store.consumeRateLimit = () =>
    Promise.reject(Object.assign(new Error("terminating connection"), {
      name: "PostgresError",
      code: "57P01",
    }));
  await assertError(await limiting.start(), 503, "UNAVAILABLE");
  assert.equal(limiting.reports[0].context.postgresCode, "57P01");
});

Deno.test("EF-VER-09 no JWT, or one that isn't valid, gets 401 before the handler runs", async () => {
  const t = setup();
  await withStripe(noNetwork, async () => {
    for (const authorization of ["Bearer expired", `Bearer ${CRON_KEY}`]) {
      const response = await t.start({ client: "web" }, authorization);
      assert.equal(response.status, 401, authorization);
      assert.deepEqual(await response.json(), { message: "Unauthorized" });
    }
  });
  assert.deepEqual(t.store.calls, []);
  assert.equal(t.providerBuilt(), 0);
});

const otherRoutes = [
  ["GET", "/start"],
  ["POST", "/"],
  ["POST", "/starts"],
  ["POST", "/start/x"],
  ["DELETE", "/reconcile"],
];

Deno.test("EF-VER-22 a request without a credential gets 401 on any route, before the route is matched", async () => {
  const t = setup();
  for (const [method, path] of otherRoutes) {
    const response = await t.handle(
      new Request(`${BASE}${path}`, { method }),
    );
    assert.equal(response.status, 401, `${method} ${path}`);
  }
  assert.deepEqual(t.store.calls, []);
});

Deno.test("EF-VER-22 with a valid credential, only POST /start and POST /reconcile exist", async () => {
  const t = setup();
  for (const authorization of ["Bearer user-token", `Bearer ${CRON_KEY}`]) {
    for (const [method, path] of otherRoutes) {
      const response = await t.handle(
        new Request(`${BASE}${path}`, { method, headers: { authorization } }),
      );
      await assertError(response, 404, "NOT_FOUND");
    }
  }
  assert.deepEqual(t.store.calls, []);
});

Deno.test("EF-VER-10 /reconcile with the cron key", async () => {
  const t = setup();
  const other = "1e2d3c4b-5a69-4788-8796-a5b4c3d2e1f0";
  t.store.profiles.set(other, {
    accountStatus: "active",
    verificationStatus: "pending",
    onboarded: true,
  });
  t.store.open("vs_waiting", new Date(NOW.getTime() - 3 * HOUR));
  t.store.open("vs_done", new Date(NOW.getTime() - 2 * HOUR), other);
  await withStripe((call) => {
    assert.ok(isResult(call));
    return pathOf(call).endsWith("/vs_done")
      ? session({
        id: "vs_done",
        status: "verified",
        client_secret: null,
        verified_outputs: { dob: { year: 2000, month: 1, day: 11 } },
      })
      : session({ id: "vs_waiting" });
  }, async (calls) => {
    const response = await t.reconcile();
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { checked: 2, updated: 2 });
    assert.equal(calls.length, 2);
  });
  // Open, and last changed between a week and an hour ago, by the time passed in.
  assert.deepEqual(t.store.openQuery, [
    new Date(NOW.getTime() - HOUR),
    new Date(NOW.getTime() - 7 * 24 * HOUR),
    100,
  ]);
  assert.equal(t.store.profiles.get(other)?.verificationStatus, "verified");
  assert.deepEqual(t.store.applied.map((a) => a.result.age_band), [
    null,
    "25-34",
  ]);
});

Deno.test("EF-VER-10 one session's failure doesn't stop the others", async () => {
  const t = setup();
  t.store.open("vs_fails", new Date(NOW.getTime() - 3 * HOUR));
  t.store.open("vs_later", new Date(NOW.getTime() - 2 * HOUR));
  await withStripe(
    (call) =>
      pathOf(call).endsWith("/vs_fails")
        ? new Response("{}", { status: 500 })
        : session({ id: "vs_later", status: "canceled", client_secret: null }),
    async () => {
      const response = await t.reconcile();
      assert.deepEqual(await response.json(), { checked: 2, updated: 1 });
    },
  );
  assert.deepEqual(t.store.applied.map((a) => a.sessionId), ["vs_later"]);
  assert.equal(t.reports.length, 1);
  assert.ok(t.lines.some((line) => line.includes('"provider_status":500')));
});

Deno.test("EF-VER-11 /reconcile with no key, or with a user JWT", async () => {
  const t = setup();
  t.store.open("vs_waiting", new Date(NOW.getTime() - 3 * HOUR));
  await withStripe(noNetwork, async () => {
    for (const authorization of [null, "Bearer user-token"]) {
      const response = await t.reconcile(authorization);
      assert.equal(response.status, 401, String(authorization));
      assert.deepEqual(await response.json(), { message: "Unauthorized" });
    }
  });
  assert.deepEqual(t.store.calls, []);
});

Deno.test("EF-VER-12 /reconcile more than 48 hours after a check, when the date of birth can no longer be read", async () => {
  for (const [hours, applied] of [[49, true], [47, false]] as const) {
    const t = setup();
    t.store.open("vs_late", new Date(NOW.getTime() - hours * HOUR));
    await withStripe(
      () =>
        session({
          id: "vs_late",
          status: "verified",
          client_secret: null,
          verified_outputs: { dob: null },
        }),
      async () => {
        const response = await t.reconcile();
        assert.deepEqual(await response.json(), {
          checked: 1,
          updated: applied ? 1 : 0,
        });
      },
    );
    if (applied) {
      // Verified, but with no band: the person verifies again.
      assert.deepEqual(t.store.applied, [{
        sessionId: "vs_late",
        result: {
          status: "verified",
          last_error_code: "age_unreadable",
          age_band: null,
        },
      }]);
      assert.equal(
        t.store.profiles.get(USER)?.verificationStatus,
        "requires_input",
      );
    } else {
      // Before then a missing date of birth is a fault to retry, never a verified person.
      assert.deepEqual(t.store.applied, []);
      assert.equal(t.store.profiles.get(USER)?.verificationStatus, "pending");
    }
  }
});

Deno.test("EF-VER-12 a redacted or unreadable result is never applied", async () => {
  const t = setup();
  t.store.open("vs_redacted", new Date(NOW.getTime() - 3 * HOUR));
  t.store.open("vs_bad_date", new Date(NOW.getTime() - 3 * HOUR));
  await withStripe(
    (call) =>
      pathOf(call).endsWith("/vs_redacted")
        ? session({
          id: "vs_redacted",
          status: "verified",
          client_secret: null,
          verified_outputs: { dob: { year: 1, month: 1, day: 1 } },
          redaction: { status: "processing" },
        })
        : session({
          id: "vs_bad_date",
          status: "verified",
          client_secret: null,
          verified_outputs: { dob: { year: 1990, month: 2, day: 30 } },
        }),
    async () => {
      const response = await t.reconcile();
      assert.deepEqual(await response.json(), { checked: 2, updated: 0 });
    },
  );
  assert.deepEqual(t.store.applied, []);
  assert.ok(!t.lines.join("\n").includes("1990"));
});

Deno.test("EF-VER-13 the simulated provider", async () => {
  // Its checks pass with no network: reconciling an open one verifies the person.
  const t = setup({
    provider: new SimulatedVerificationProvider({
      now: () => NOW,
      outcome: "verified",
    }),
    name: "simulated",
  });
  t.store.open("vs_sim1", new Date(NOW.getTime() - 2 * HOUR));
  await withStripe(noNetwork, async () => {
    assert.deepEqual(await (await t.reconcile()).json(), {
      checked: 1,
      updated: 1,
    });
  });
  assert.equal(t.store.profiles.get(USER)?.verificationStatus, "verified");
  // The sandbox's date of birth, 12 January 1970.
  assert.equal(t.store.applied[0].result.age_band, "55+");
});
