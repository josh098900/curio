// The inbox through the local stack's transaction pooler (`pnpm test:functions:e2e`, with
// supabase/config.toml's pooler on), as the functions reach the hosted databases: it works with the
// functions' own connection settings, prepare: false included.
import assert from "node:assert/strict";
import { database as functionDatabase } from "../_shared/db.ts";
import { NOW } from "../_shared/testing.ts";
import { database, local, withUser } from "../_shared/stack.ts";
import { PostgresInbox } from "./store.ts";

// The local pooler: supabase/config.toml's port, and the tenant the CLI names its user after.
const POOLER_PORT = "54329";
const POOLER_USER = "postgres.pooler-dev";

function poolerUrl(): string {
  const url = new URL(local("DB_URL"));
  url.username = POOLER_USER;
  url.port = POOLER_PORT;
  return url.toString();
}

const direct = database(NOW.toISOString());
// Built as the deployed functions build theirs, prepare: false included.
const pooled = functionDatabase(
  new Map([
    ["SUPABASE_DB_URL", poolerUrl()],
    ["SUPABASE_URL", "http://127.0.0.1:54321"],
  ]),
  "stripe-webhook",
);
const inbox = new PostgresInbox(pooled);

Deno.test("EF-WH-17 the inbox and private.apply_verification_result work through the transaction pooler", async () => {
  await withUser(direct, async ({ id }) => {
    const sessionId = `vs_e2e${id.slice(0, 8)}pooler`;
    const eventId = `evt_e2e${id.replaceAll("-", "")}`;
    await direct`
      insert into public.verification_sessions
        (user_id, provider, provider_session_id, status, created_at, updated_at)
      values (${id}::uuid, 'simulated', ${sessionId}, 'requires_input', ${NOW}, ${NOW})
    `;
    try {
      // Several rounds, so statements land on more than one server connection.
      for (let round = 0; round < 3; round++) {
        assert.equal(
          await inbox.receive({
            id: eventId,
            type: "identity.verification_session.verified",
            sessionId,
          }),
          round === 0,
        );
        assert.equal(
          await inbox.apply(sessionId, {
            status: "verified",
            last_error_code: null,
            age_band: "25-34",
          }),
          round === 0 ? "applied" : "unchanged",
        );
        await inbox.finish(eventId, null);
      }
      const [row] = await direct`
        select status, attempts from private.webhook_events where id = ${eventId}
      `;
      assert.deepEqual({ ...row }, { status: "processed", attempts: 3 });
    } finally {
      await direct`delete from private.webhook_events where id = ${eventId}`;
    }
  });
});

Deno.test({
  name: "close the database connections",
  fn: () => Promise.all([direct.end(), pooled.end()]).then(() => {}),
  sanitizeResources: false,
});
