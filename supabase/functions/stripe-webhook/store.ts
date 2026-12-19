// The webhook's reads and writes, over the direct connection, each one statement in its own
// transaction. private.apply_verification_result takes its own locks, the profile then the
// session, so nothing here holds a lock across it.
import type { Sql } from "../_shared/db.ts";
import {
  type ApplyOutcome,
  applyResult,
  type Result,
} from "../_shared/results.ts";
import type { VerificationEvent } from "../_shared/verification/provider.ts";
import type { Inbox } from "./handler.ts";

export class PostgresInbox implements Inbox {
  #sql: Sql;

  constructor(sql: Sql) {
    this.#sql = sql;
  }

  async receive({ id, type }: VerificationEvent): Promise<boolean> {
    // A repeat is acknowledged and left alone: only the first delivery is processed. The time
    // received is the clean-up's, so it comes from the clock the rules read.
    const stored = await this.#sql`
      insert into private.webhook_events (id, type, received_at)
      values (${id}, ${type}, private.now())
      on conflict (id) do nothing
      returning id
    `;
    return stored.length === 1;
  }

  async sessionStarted(sessionId: string): Promise<Date | null> {
    const [row] = await this.#sql<{ created_at: Date }[]>`
      select s.created_at from public.verification_sessions as s
      where s.provider_session_id = ${sessionId}
    `;
    return row?.created_at ?? null;
  }

  async finish(eventId: string, failure: string | null): Promise<void> {
    await this.#sql`
      update private.webhook_events
      set status = case when ${failure}::text is null then 'processed' else 'failed' end,
        attempts = attempts + 1,
        last_error = ${failure},
        processed_at = case when ${failure}::text is null then private.now() end
      where id = ${eventId}
    `;
  }

  apply(sessionId: string, result: Result): Promise<ApplyOutcome> {
    return applyResult(this.#sql, sessionId, result);
  }
}
