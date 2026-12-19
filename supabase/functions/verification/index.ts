// The verification Edge Function: POST /start for the apps, with a user's JWT, and POST
// /reconcile for the hourly pg_cron job, with the cron key. Supabase's own JWT check is off for
// this function (supabase/config.toml), since one route takes no JWT; each route checks its
// credential first.
import { UserTokens } from "../_shared/auth.ts";
import { database } from "../_shared/db.ts";
import { logger } from "../_shared/log.ts";
import { initSentry, reportError } from "../_shared/sentry.ts";
import { verificationProvider } from "../_shared/verification/index.ts";
import { type ProviderName, verificationHandler } from "./handler.ts";
import { PostgresStore } from "./store.ts";

const now = () => new Date();

initSentry(Deno.env);

Deno.serve(verificationHandler({
  store: new PostgresStore(database(Deno.env, "verification")),
  // Built when a route needs it, so a setting that's wrong fails that request alone. The
  // selector accepts only stripe or simulated.
  provider: () => ({
    provider: verificationProvider(Deno.env, now),
    name: Deno.env.get("VERIFICATION_PROVIDER") as ProviderName,
  }),
  tokens: new UserTokens(Deno.env.get("SUPABASE_JWKS")),
  cronKey: Deno.env.get("CRON_SECRET"),
  now,
  log: (id) => logger("verification", id, now),
  report: reportError,
}));
