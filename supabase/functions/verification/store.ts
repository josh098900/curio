// The verification function's reads and writes, over the direct connection. Each method is one
// statement in its own transaction, except recording a new session, which writes the session and
// its first result together. Errors raised by Curio's functions arrive with their PT code.
import type { Sql } from "../_shared/db.ts";
import {
  type ApplyOutcome,
  applyResult,
  type Result,
} from "../_shared/results.ts";
import type { Profile, ProviderName, Session, Store } from "./handler.ts";

type SessionRow = {
  provider_session_id: string;
  status: Session["status"];
  created_at: Date;
};

const toSession = (row: SessionRow): Session => ({
  sessionId: row.provider_session_id,
  status: row.status,
  createdAt: row.created_at,
});

// A new session waits for the person, which makes their profile pending.
const FIRST_RESULT: Result = {
  status: "requires_input",
  last_error_code: null,
  age_band: null,
};

export class PostgresStore implements Store {
  #sql: Sql;

  constructor(sql: Sql) {
    this.#sql = sql;
  }

  async profile(userId: string): Promise<Profile | null> {
    // Onboarded as private.has_onboarded() decides: the terms accepted.
    const [row] = await this.#sql<
      {
        account_status: string;
        verification_status: string;
        onboarded: boolean;
      }[]
    >`
      select p.account_status, p.verification_status,
        p.terms_accepted_at is not null as onboarded
      from public.profiles as p
      where p.id = ${userId}::uuid
    `;
    return row
      ? {
        accountStatus: row.account_status,
        verificationStatus: row.verification_status,
        onboarded: row.onboarded,
      }
      : null;
  }

  async consumeRateLimit(userId: string): Promise<void> {
    await this
      .#sql`select private.consume_rate_limit(${userId}::uuid, 'verify')`;
  }

  async latestSession(userId: string): Promise<Session | null> {
    const [row] = await this.#sql<SessionRow[]>`
      select s.provider_session_id, s.status, s.created_at
      from public.verification_sessions as s
      where s.user_id = ${userId}::uuid
      order by s.created_at desc, s.id desc
      limit 1
    `;
    return row ? toSession(row) : null;
  }

  async sessionCount(userId: string): Promise<number> {
    const [row] = await this.#sql<{ count: number }[]>`
      select count(*)::integer as count
      from public.verification_sessions as s
      where s.user_id = ${userId}::uuid
    `;
    return row.count;
  }

  async recordSession(
    userId: string,
    provider: ProviderName,
    sessionId: string,
  ): Promise<ApplyOutcome> {
    return await this.#sql.begin(async (sql) => {
      // A retry that got the same session back from Stripe finds it recorded already, and
      // leaves it as it is, since it may have moved on.
      const inserted = await sql`
        insert into public.verification_sessions
          (user_id, provider, provider_session_id, status, created_at, updated_at)
        values
          (${userId}::uuid, ${provider}, ${sessionId}, 'requires_input', private.now(), private.now())
        on conflict (provider_session_id) do nothing
        returning id
      `;
      return inserted.length
        ? await applyResult(sql, sessionId, FIRST_RESULT)
        : "unchanged";
    }) as ApplyOutcome;
  }

  async apply(sessionId: string, result: Result): Promise<ApplyOutcome> {
    return await applyResult(this.#sql, sessionId, result);
  }

  async openSessions(
    unchangedSince: Date,
    changedAfter: Date,
    limit: number,
  ): Promise<Session[]> {
    // Open: requires_input or processing, but not a refusal, which is final. The refusal codes
    // are private.apply_verification_result's.
    const rows = await this.#sql<SessionRow[]>`
      select s.provider_session_id, s.status, s.created_at
      from public.verification_sessions as s
      where (s.status = 'processing'
          or (s.status = 'requires_input'
            and s.last_error_code is distinct from 'consent_declined'
            and s.last_error_code is distinct from 'under_supported_age'))
        and s.updated_at < ${unchangedSince}
        and s.updated_at > ${changedAfter}
      order by s.updated_at desc
      limit ${limit}
    `;
    return rows.map(toSession);
  }
}
