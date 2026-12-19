// The served stripe-webhook function on the local stack (`pnpm test:functions:e2e`, with the
// functions served), sent events signed as Stripe signs them by the simulated provider. Each test
// makes its own user and removes the inbox rows it caused.
import assert from "node:assert/strict";
import { SimulatedVerificationProvider } from "../_shared/verification/simulated.ts";
import { API_URL, callFunction, database, withUser } from "../_shared/stack.ts";

// The local stack's signing secret, which supabase/config.toml gives the served functions. It
// signs nothing outside the local stack: the hosted projects have their own.
const SECRET = "whsec_local_simulated";

const WEBHOOK_URL = `${API_URL}/functions/v1/stripe-webhook`;

const sql = database();
const stripe = new SimulatedVerificationProvider({
  webhookSecret: SECRET,
  now: () => new Date(),
  outcome: "verified",
});

const deliver = (
  { rawBody, signature }: { rawBody: string; signature: string | null },
) =>
  fetch(WEBHOOK_URL, {
    method: "POST",
    headers: {
      "content-type": "application/json; charset=utf-8",
      ...(signature !== null && { "stripe-signature": signature }),
    },
    body: rawBody,
  });

const eventId = (rawBody: string): string => JSON.parse(rawBody).id;

/** The inbox row once the background processing has finished with it, waiting up to 10 seconds. */
async function processed(id: string) {
  for (let tries = 0; tries < 50; tries++) {
    const [row] = await sql`
      select status, attempts, last_error from private.webhook_events where id = ${id}
    `;
    if (row && row.status !== "received") return { ...row };
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`${id} wasn't processed`);
}

/** A user with an open check, started through the verification function as the app starts one. */
async function withOpenCheck(
  test: (user: { id: string; sessionId: string }) => Promise<void>,
) {
  await withUser(sql, async ({ id, token }) => {
    const response = await callFunction("start", {
      token,
      body: { client: "web" },
    });
    assert.equal(response.status, 200);
    const { clientSecret } = await response.json();
    const sessionId = clientSecret.split("_secret_")[0];
    try {
      await test({ id, sessionId });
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
    const verified = (await stripe.events(sessionId)).at(-1)!;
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
    assert.ok(!JSON.stringify(rows).includes("1970"));
  });
});

Deno.test("EF-WH-02 a bad or missing signature", async () => {
  await withOpenCheck(async ({ sessionId }) => {
    const [created] = await stripe.events(sessionId);
    const other = new SimulatedVerificationProvider({
      webhookSecret: "whsec_another_secret",
      now: () => new Date(),
      outcome: "verified",
    });
    const [forged] = await other.events(sessionId);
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
    const processing = (await stripe.events(sessionId))[1];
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
  const verified = (await stripe.events(sessionId)).at(-1)!;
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
