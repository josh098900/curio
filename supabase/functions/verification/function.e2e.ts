// The served verification function on the local stack, with real tokens for the seeded cast and
// the simulated provider (`pnpm test:functions:e2e`, with the functions served). Tests that start
// a check make their own users, since rate-limit buckets persist and a token takes 8 hours to come
// back. /reconcile isn't called with the key here: it re-reads every open session, the cast's
// included, so handler.test.ts and store.e2e.ts cover it.
import assert from "node:assert/strict";
import { assertError, encode, keyPair, signToken } from "../_shared/testing.ts";
import { callFunction, database, signIn, withUser } from "../_shared/stack.ts";

const sql = database();

async function assertUnauthorized(response: Response, what: string) {
  assert.equal(response.status, 401, what);
  assert.deepEqual(await response.json(), { message: "Unauthorized" });
}

Deno.test("EF-VER-05 vic", async () => {
  const token = await signIn("vic@curio.test");
  await assertError(
    await callFunction("start", { token, body: { client: "web" } }),
    409,
    "ALREADY_VERIFIED",
  );
});

Deno.test("EF-VER-06 ref", async () => {
  const token = await signIn("ref@curio.test");
  await assertError(
    await callFunction("start", { token, body: { client: "web" } }),
    403,
    "VERIFICATION_FINAL",
  );
});

Deno.test("EF-VER-07 sam", async () => {
  const token = await signIn("sam@curio.test");
  await assertError(
    await callFunction("start", { token, body: { client: "ios" } }),
    403,
    "SUSPENDED",
  );
});

Deno.test("EF-VER-15 nova, who hasn't finished onboarding, gets NOT_ALLOWED", async () => {
  const token = await signIn("nova@curio.test");
  await assertError(
    await callFunction("start", { token, body: { client: "web" } }),
    403,
    "NOT_ALLOWED",
  );
});

Deno.test("EF-VER-16 pia, whose check is processing, gets NOT_VERIFIED", async () => {
  const token = await signIn("pia@curio.test");
  await assertError(
    await callFunction("start", { token, body: { client: "web" } }),
    403,
    "NOT_VERIFIED",
  );
});

Deno.test("EF-VER-09 no JWT, an expired JWT or another project's JWT", async () => {
  const vic = await signIn("vic@curio.test");
  const [header, payload, signature] = vic.split(".");
  const claims = JSON.parse(
    atob(payload.replace(/-/g, "+").replace(/_/g, "/")),
  );
  // A real token whose expiry was moved back no longer matches its signature; one signed by a
  // key this project doesn't publish is another project's.
  const backdated = encode({ ...claims, exp: claims.exp - 3600 });
  const other = await signToken(await keyPair("other-project"), claims);
  for (
    const [what, token] of [
      ["no JWT", undefined],
      ["not a JWT", "not-a-token"],
      ["an expired JWT", `${header}.${backdated}.${signature}`],
      ["another project's JWT", other],
    ] as const
  ) {
    await assertUnauthorized(
      await callFunction("start", { token, body: { client: "web" } }),
      what,
    );
  }
});

Deno.test("EF-VER-11 /reconcile with no key, or with a user JWT", async () => {
  await assertUnauthorized(await callFunction("reconcile"), "no key");
  await assertUnauthorized(
    await callFunction("reconcile", { token: await signIn("vic@curio.test") }),
    "a user JWT",
  );
});

Deno.test("EF-VER-01 /start from the web, first attempt", async () => {
  await withUser(sql, async ({ id, token }) => {
    const response = await callFunction("start", {
      token,
      body: { client: "web" },
    });
    assert.equal(response.status, 200);
    const { clientSecret } = await response.json();
    assert.match(clientSecret, /^vs_sim[0-9a-f]{24}_secret_[0-9a-f]{24}$/);

    // Recorded, and the profile pending.
    const sessions = await sql`
      select provider, provider_session_id, status, last_error_code
      from public.verification_sessions where user_id = ${id}::uuid
    `;
    assert.deepEqual(sessions.map((s) => ({ ...s })), [{
      provider: "simulated",
      provider_session_id: clientSecret.split("_secret_")[0],
      status: "requires_input",
      last_error_code: null,
    }]);
    const [profile] = await sql`
      select verification_status from public.profiles where id = ${id}::uuid
    `;
    assert.equal(profile.verification_status, "pending");
  });
});

Deno.test("EF-VER-02 /start from iOS", async () => {
  await withUser(sql, async ({ id, token }) => {
    const response = await callFunction("start", {
      token,
      body: { client: "ios" },
    });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.deepEqual(Object.keys(body).sort(), [
      "ephemeralKeySecret",
      "verificationSessionId",
    ]);
    assert.match(body.ephemeralKeySecret, /^ek_sim[0-9a-f]{24}$/);
    const [session] = await sql`
      select provider_session_id from public.verification_sessions where user_id = ${id}::uuid
    `;
    assert.equal(body.verificationSessionId, session.provider_session_id);
  });
});

Deno.test("EF-VER-13 the simulated provider", async () => {
  // The served function has no Stripe key: the simulated check passes, so the start after it
  // re-reads the session, applies the result and finds the person verified.
  await withUser(sql, async ({ id, token }) => {
    assert.equal(
      (await callFunction("start", { token, body: { client: "web" } })).status,
      200,
    );
    await assertError(
      await callFunction("start", { token, body: { client: "web" } }),
      409,
      "ALREADY_VERIFIED",
    );
    const [profile] = await sql`
      select verification_status, age_band, is_over_18
      from public.profiles where id = ${id}::uuid
    `;
    // The sandbox's date of birth, 12 January 1970.
    assert.deepEqual({ ...profile }, {
      verification_status: "verified",
      age_band: "55+",
      is_over_18: true,
    });
  });
});

Deno.test("EF-VER-04 a fourth start straight after three, and another before 8 hours have passed", async () => {
  await withUser(sql, async ({ id, token }) => {
    const start = () =>
      callFunction("start", { token, body: { client: "web" } });
    // Each start ends its session, as a cancelled check would, so the next starts a new one.
    for (let i = 1; i <= 3; i++) {
      assert.equal((await start()).status, 200, `start ${i}`);
      await sql`
        update public.verification_sessions set status = 'canceled' where user_id = ${id}::uuid
      `;
    }
    await assertError(await start(), 429, "RATE_LIMITED");

    // A token comes back 8 hours after the last one did: not a minute sooner.
    const backdate = (age: string) =>
      sql`
        update private.rate_limit_buckets
        set refilled_at = now() - ${age}::interval
        where user_id = ${id}::uuid and action = 'verify'
      `;
    await backdate("7 hours 59 minutes");
    await assertError(await start(), 429, "RATE_LIMITED");
    await backdate("8 hours 1 minute");
    assert.equal((await start()).status, 200);
    const [{ count }] = await sql`
      select count(*)::integer from public.verification_sessions where user_id = ${id}::uuid
    `;
    assert.equal(count, 4);
  });
});

Deno.test({
  name: "close the database connection",
  fn: () => sql.end(),
  sanitizeResources: false,
});
