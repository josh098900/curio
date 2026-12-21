// The inbox's SQL against the local database (`pnpm test:functions:e2e`), with private.now() pinned
// to the seed's time. Each test removes the rows it made.
import assert from "node:assert/strict";
import { NOW } from "../_shared/testing.ts";
import { database } from "../_shared/stack.ts";
import { PostgresInbox } from "./store.ts";

const sql = database(NOW.toISOString());
const inbox = new PostgresInbox(sql);

const eventId = () => `evt_e2e${crypto.randomUUID().replaceAll("-", "")}`;
const TYPE = "identity.verification_session.verified";

async function row(id: string) {
  const [found] = await sql`
    select type, status, attempts, last_error, received_at, processed_at
    from private.webhook_events where id = ${id}
  `;
  return found && { ...found };
}

Deno.test("EF-WH-16 the inbox stores each event once, and records how its processing ended", async () => {
  const id = eventId();
  try {
    const event = { id, type: TYPE, sessionId: "vs_e2einbox" };
    assert.equal(await inbox.receive(event), true);
    assert.equal(await inbox.receive(event), false, "a repeat isn't new");
    assert.deepEqual(await row(id), {
      type: TYPE,
      status: "received",
      attempts: 0,
      last_error: null,
      received_at: NOW,
      processed_at: null,
    });

    await inbox.finish(id, "ProviderError:503");
    assert.deepEqual(await row(id), {
      type: TYPE,
      status: "failed",
      attempts: 1,
      last_error: "ProviderError:503",
      received_at: NOW,
      processed_at: null,
    });

    await inbox.finish(id, null);
    assert.deepEqual(await row(id), {
      type: TYPE,
      status: "processed",
      attempts: 2,
      last_error: null,
      received_at: NOW,
      processed_at: NOW,
    });
  } finally {
    await sql`delete from private.webhook_events where id = ${id}`;
  }
});

Deno.test({
  name: "close the database connection",
  fn: () => sql.end(),
  sanitizeResources: false,
});
