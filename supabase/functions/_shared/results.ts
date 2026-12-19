// A check's result as private.apply_verification_result takes it, for both functions that apply
// one: never a date of birth, only the age band worked out from it in memory.
import type { AgeBand } from "./age.ts";
import type { Sql, TransactionSql } from "./db.ts";
import type { VerificationStatus } from "./verification/provider.ts";

export type Result = {
  status: VerificationStatus;
  last_error_code: string | null;
  age_band: AgeBand | "under_18" | null;
};

/** "ignored" for a session Curio doesn't know. */
export type ApplyOutcome = "applied" | "unchanged" | "ignored";

// Stripe returns a verified date of birth only for 48 hours after the check.
export const DOB_READABLE_FOR_MS = 48 * 60 * 60 * 1000;

export async function applyResult(
  sql: Sql | TransactionSql,
  sessionId: string,
  result: Result,
): Promise<ApplyOutcome> {
  const [row] = await sql<{ outcome: ApplyOutcome }[]>`
    select private.apply_verification_result(${sessionId}, ${
    sql.json(result)
  }::jsonb) as outcome
  `;
  return row.outcome;
}
