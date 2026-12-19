// The store's SQL against the local database (`pnpm test:functions:e2e`), with private.now()
// pinned to the seed's time, so the times compared are the ones passed in. Each test makes its
// own user and deletes it afterwards.
import assert from "node:assert/strict";
import { NOW } from "../_shared/testing.ts";
import { database, withUser } from "../_shared/stack.ts";
import { PostgresStore } from "./store.ts";

const HOUR = 60 * 60 * 1000;
const sql = database(NOW.toISOString());
const store = new PostgresStore(sql);

const hoursBefore = (hours: number) => new Date(NOW.getTime() - hours * HOUR);

Deno.test("EF-VER-10 the sessions re-read are open, unchanged for an hour, and changed within a week", async () => {
  await withUser(sql, async ({ id }) => {
    const prefix = `vs_e2e${id.slice(0, 8)}`;
    const add = (
      suffix: string,
      status: string,
      lastErrorCode: string | null,
      startedHoursBefore: number,
      changedHoursBefore: number,
    ) => {
      const sessionId = prefix + suffix;
      const started = hoursBefore(startedHoursBefore);
      const changed = hoursBefore(changedHoursBefore);
      return sql`
        insert into public.verification_sessions (user_id, provider, provider_session_id,
          status, last_error_code, created_at, updated_at)
        values (${id}::uuid, 'simulated', ${sessionId}, ${status}, ${lastErrorCode},
          ${started}, ${changed})
      `;
    };
    await add("waiting", "requires_input", null, 3, 3);
    await add("submitted", "processing", null, 2, 2);
    await add("retrying", "requires_input", "document_expired", 4, 2.5);
    await add("recent", "processing", null, 1, 0.5);
    await add("declined", "requires_input", "consent_declined", 2, 2);
    await add("young", "requires_input", "under_supported_age", 2, 2);
    // Started over a week ago, but changed since: still re-read.
    await add("old", "requires_input", null, 8 * 24, 3 * 24);
    await add("stale", "requires_input", null, 9 * 24, 8 * 24);
    await add("verified", "verified", null, 5, 5);
    await add("canceled", "canceled", null, 5, 5);

    const open = await store.openSessions(
      hoursBefore(1),
      hoursBefore(7 * 24),
      100,
    );
    // The latest change first.
    assert.deepEqual(
      open.filter((s) => s.sessionId.startsWith(prefix)).map((s) =>
        s.sessionId
      ),
      [
        `${prefix}submitted`,
        `${prefix}retrying`,
        `${prefix}waiting`,
        `${prefix}old`,
      ],
    );
    assert.deepEqual(open.find((s) => s.sessionId === `${prefix}waiting`), {
      sessionId: `${prefix}waiting`,
      status: "requires_input",
      createdAt: hoursBefore(3),
    });
    assert.ok(
      (await store.openSessions(hoursBefore(1), hoursBefore(7 * 24), 1))
        .length <= 1,
    );
  });
});

Deno.test("EF-VER-01 a new session is recorded with its first result, once", async () => {
  await withUser(sql, async ({ id }) => {
    assert.deepEqual(await store.profile(id), {
      accountStatus: "active",
      verificationStatus: "unverified",
      onboarded: true,
    });
    assert.equal(await store.sessionCount(id), 0);
    assert.equal(await store.latestSession(id), null);

    const sessionId = `vs_e2e${id.slice(0, 8)}new`;
    assert.equal(
      await store.recordSession(id, "simulated", sessionId),
      "applied",
    );
    assert.equal((await store.profile(id))?.verificationStatus, "pending");
    assert.deepEqual(await store.latestSession(id), {
      sessionId,
      status: "requires_input",
      createdAt: NOW,
    });

    // A retry that got the same session back leaves the session as it has moved on.
    await sql`
      update public.verification_sessions set status = 'processing'
      where provider_session_id = ${sessionId}
    `;
    assert.equal(
      await store.recordSession(id, "simulated", sessionId),
      "unchanged",
    );
    assert.equal((await store.latestSession(id))?.status, "processing");
    assert.equal(await store.sessionCount(id), 1);
  });
  assert.equal(await store.profile(crypto.randomUUID()), null);
  // Onboarded as private.has_onboarded() decides: nova hasn't, vic has.
  const [nova] =
    await sql`select id from auth.users where email = 'nova@curio.test'`;
  assert.equal((await store.profile(nova.id))?.onboarded, false);
  const [vic] =
    await sql`select id from auth.users where email = 'vic@curio.test'`;
  assert.equal((await store.profile(vic.id))?.onboarded, true);
});

Deno.test({
  name: "close the database connection",
  fn: () => sql.end(),
  sanitizeResources: false,
});
