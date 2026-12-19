// The stripe-webhook function, which only Stripe calls. Supabase's own JWT check is off for it
// (supabase/config.toml): Stripe sends no JWT, and the signature over the raw body is checked
// before anything is stored.
import { database } from "../_shared/db.ts";
import { logger } from "../_shared/log.ts";
import { initSentry, reportError } from "../_shared/sentry.ts";
import { verificationProvider } from "../_shared/verification/index.ts";
import { webhookHandler } from "./handler.ts";
import { PostgresInbox } from "./store.ts";

// Supabase's runtime keeps a function alive for the tasks given to it, after the response.
declare const EdgeRuntime: { waitUntil(task: Promise<unknown>): void };

const now = () => new Date();

initSentry(Deno.env);

Deno.serve(webhookHandler({
  inbox: new PostgresInbox(database(Deno.env, "stripe-webhook")),
  // Built per request, so a setting that's wrong fails that request alone, and reported: without
  // the secret every event would be refused as unsigned, which isn't reported.
  provider: () => {
    if (!Deno.env.get("STRIPE_WEBHOOK_SECRET")) {
      throw new Error("STRIPE_WEBHOOK_SECRET isn't set");
    }
    return verificationProvider(Deno.env, now);
  },
  now,
  log: (id) => logger("stripe-webhook", id, now),
  report: reportError,
  waitUntil: (task) => EdgeRuntime.waitUntil(task),
}));
