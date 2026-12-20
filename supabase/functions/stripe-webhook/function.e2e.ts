// The served stripe-webhook function on the local stack (`pnpm test:functions:e2e`, with the
// functions served), sent events signed as Stripe signs them by the simulated provider. Each test
// makes its own user and removes the inbox rows it caused.
import assert from "node:assert/strict";
import { assertError, mentionsYear } from "../_shared/testing.ts";
import {
  type Outcome,
  SimulatedVerificationProvider,
} from "../_shared/verification/simulated.ts";
import {
  callFunction,
  database,
  deliverEvent as deliver,
  finishCheck,
  LOCAL_WEBHOOK_SECRET,
  processedEvent,
  withUser,
} from "../_shared/stack.ts";

const sql = database();
const stripe = new SimulatedVerificationProvider({
  webhookSecret: LOCAL_WEBHOOK_SECRET,
  now: () => new Date(),
});

const eventId = (rawBody: string): string => JSON.parse(rawBody).id;

const processed = (id: string) => processedEvent(sql, id);

const start = (token: string) =>
  callFunction("start", { token, body: { client: "web" } });

/** A user with an open check, started through the verification function as the app starts one. */
async function withOpenCheck(
  test: (
    user: { id: string; token: string; sessionId: string },
  ) => Promise<void>,
) {
  await withUser(sql, async ({ id, token }) => {
    const response = await start(token);
    assert.equal(response.status, 200);
    const { clientSecret } = await response.json();
    const sessionId = clientSecret.split("_secret_")[0];
    try {
      await test({ id, token, sessionId });
    } finally {
      await sql`
        delete from private.webhook_events where id like ${`%${
        sessionId.slice(6)
      }`}
      `;
    }
  });
}

Deno.test("EF-WH-01 a valid signed event", async () => {
  await withOpenCheck(async ({ id, sessionId }) => {
    const verified = (await stripe.events(sessionId, "verified")).at(-1)!;
    const response = await deliver(verified);
    assert.equal(response.status, 200);
    await response.body?.cancel();

    assert.deepEqual(await processed(eventId(verified.rawBody)), {
      status: "processed",
      attempts: 1,
      last_error: null,
    });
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
    const [session] = await sql`
      select status from public.verification_sessions
      where provider_session_id = ${sessionId}
    `;
    assert.equal(session.status, "verified");

    // EF-WH-10: the date of birth is in none of the rows the check touched.
    const rows = await sql`
      select to_jsonb(p) - 'id' as row from public.profiles as p where p.id = ${id}::uuid
      union all
      select to_jsonb(s) - 'id' - 'user_id' from public.verification_sessions as s
      where s.user_id = ${id}::uuid
      union all
      select to_jsonb(w) from private.webhook_events as w
      where w.id = ${eventId(verified.rawBody)}
    `;
    assert.equal(rows.length, 3);
    assert.ok(!mentionsYear(JSON.stringify(rows), 1970));
  });
});

/** Finishes one try at a check, and gives the person's status. */
async function statusAfter(id: string, sessionId: string, outcome: Outcome) {
  await finishCheck(sql, sessionId, outcome);
  const [profile] = await sql`
    select verification_status as status from public.profiles where id = ${id}::uuid
  `;
  return profile.status;
}

Deno.test("EF-VER-13 an expired document can be retried on the same check until the tries run out", async () => {
  await withOpenCheck(async ({ id, token, sessionId }) => {
    for (let tries = 1; tries <= 3; tries++) {
      assert.equal(
        await statusAfter(id, sessionId, "document_expired"),
        "requires_input",
        `try ${tries}`,
      );
      const again = await start(token);
      if (tries === 3) return await assertError(again, 429, "RATE_LIMITED");
      assert.equal(again.status, 200, `start ${tries + 1}`);
      const { clientSecret } = await again.json();
      assert.ok(clientSecret.startsWith(`${sessionId}_secret_`));
    }
  });
});

Deno.test("EF-VER-13 a declined check is final, and one nobody finishes stays open", async () => {
  await withOpenCheck(async ({ id, token, sessionId }) => {
    const again = await start(token);
    assert.equal(again.status, 200);
    await again.body?.cancel();

    assert.equal(
      await statusAfter(id, sessionId, "consent_declined"),
      "refused",
    );
    await assertError(await start(token), 403, "VERIFICATION_FINAL");
  });
});

Deno.test("EF-WH-02 a bad or missing signature", async () => {
  await withOpenCheck(async ({ sessionId }) => {
    const [created] = await stripe.events(sessionId, "verified");
    const other = new SimulatedVerificationProvider({
      webhookSecret: "whsec_another_secret",
      now: () => new Date(),
    });
    const [forged] = await other.events(sessionId, "verified");
    for (
      const [what, delivery] of [
        ["another secret", forged],
        ["no signature", { ...created, signature: null }],
      ] as const
    ) {
      const response = await deliver(delivery);
      assert.equal(response.status, 400, what);
      await response.body?.cancel();
    }
    const stored = await sql`
      select id from private.webhook_events where id = ${
      eventId(created.rawBody)
    }
    `;
    assert.equal(stored.length, 0);
  });
});

Deno.test("EF-WH-03 the same event delivered twice", async () => {
  await withOpenCheck(async ({ sessionId }) => {
    const processing = (await stripe.events(sessionId, "verified"))[1];
    for (const delivery of [processing, processing]) {
      const response = await deliver(delivery);
      assert.equal(response.status, 200);
      await response.body?.cancel();
    }
    assert.deepEqual(await processed(eventId(processing.rawBody)), {
      status: "processed",
      attempts: 1,
      last_error: null,
    });
  });
});

Deno.test("EF-WH-06 an event for a session Curio doesn't know", async () => {
  const sessionId = `vs_sim${
    crypto.randomUUID().replaceAll("-", "").slice(0, 24)
  }`;
  const verified = (await stripe.events(sessionId, "verified")).at(-1)!;
  try {
    const response = await deliver(verified);
    assert.equal(response.status, 200);
    await response.body?.cancel();
    assert.equal(
      (await processed(eventId(verified.rawBody))).status,
      "processed",
    );
    const sessions = await sql`
      select id from public.verification_sessions where provider_session_id = ${sessionId}
    `;
    assert.equal(sessions.length, 0);
  } finally {
    await sql`delete from private.webhook_events where id = ${
      eventId(verified.rawBody)
    }`;
  }
});

Deno.test({
  name: "close the database connection",
  fn: () => sql.end(),
  sanitizeResources: false,
});
