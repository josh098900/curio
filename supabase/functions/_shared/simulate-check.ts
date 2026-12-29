// Finishes an ID check on the local stack by hand, as Stripe's window and webhooks would:
//   pnpm simulate:check <outcome> [session id]
// Press Start in the app first, with the functions served. Without a session id it picks the open
// check changed last; a refused one is final. It reaches only the local stack (stack.ts), and no
// function imports it.
import { database, finishCheck } from "./stack.ts";
import { type Outcome, OUTCOMES } from "./verification/simulated.ts";

const [outcome, given] = Deno.args;
if (!OUTCOMES.includes(outcome as Outcome)) {
  console.error(`Give an outcome: ${OUTCOMES.join(", ")}`);
  Deno.exit(1);
}

const sql = database();
const [latest] = given ? [] : await sql<{ id: string }[]>`
  select s.provider_session_id as id
  from public.verification_sessions as s
  where s.provider_session_id like 'vs_sim%'
    and s.status in ('requires_input', 'processing')
    and s.last_error_code is distinct from 'consent_declined'
    and s.last_error_code is distinct from 'under_supported_age'
  order by s.updated_at desc
  limit 1
`;
const sessionId = given ?? latest?.id;
if (!sessionId) {
  console.error(
    "No check is open. Press Start on the Verify my ID page first.",
  );
  Deno.exit(1);
}
await finishCheck(sql, sessionId, outcome as Outcome);
await sql.end();
console.log(`${sessionId}: ${outcome}`);
