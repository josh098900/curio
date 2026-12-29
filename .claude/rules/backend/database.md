---
paths:
  - "supabase/**"
---

# Database and Edge Function rules

Read these with spec §8.5, §9, §11 (interface contracts), §13, §14.4 and §14.5, the data dictionary, and sections 3 and 4 of the test specification.

## Migrations

- Every change is a new file made with `pnpm supabase migration new <name>`. A migration counts as applied once it's merged into `main`: from then on, never edit, rename or delete it (a hook enforces this). Fix forward with a new migration. One committed only on an unmerged branch can still change.
- Never change a database by hand, through the dashboard or with remote CLI commands outside a task that says so. CI applies migrations to staging, and to production after approval.
- Each migration must work with the app that's live when it lands. The deploy migrates first and ships the new app after, and a pull request's preview runs against staging before its migration reaches it, so for a while the old app runs on the new schema and the new app on the old one. Add before you take away: a column, function, parameter or policy the live app uses is removed or renamed only in a later migration, once no deployed code needs it.
- Keep the first migration's revokes: Postgres's default `execute` privilege on functions, and Supabase's default grants of new functions, tables and sequences in `public`.
- If a change needs a table, column, value or index the data dictionary doesn't list, stop and ask. The dictionary changes first.

## Schema

The data dictionary's conventions, which are applied everywhere:

- Ids are `uuid default gen_random_uuid()`, except the outbox's generated `bigint` and Stripe's own event ids.
- Times are `timestamptz`, stored in UTC. Positions are `geography(Point, 4326)`; `activities.approx_location` has the GiST index that "near me" searches use.
- Allowed values are `text` columns with a CHECK constraint. The only enum type is `activity_category`.
- A CHECK that calls a function needs the writing role to have `execute` on it. So a private CHECK helper may sit only on a table that `security definer` functions write; tables clients write directly, such as `messages`, use built-in functions only. The helpers hold the text and code rules (trimmed lengths, hidden characters, the ISO lists, time zones), and `packages/contracts` copies each one: the text rules in `text.ts`, the ISO lists and formats from T18 and T36.
- Columns are `not null` unless the dictionary says optional.
- Lengths count characters after trimming, not bytes. Text is stored in NFC form.
- Foreign keys cascade or set null exactly as the dictionary says. Every foreign key has an index that starts with its column, unless a primary or unique key already does; a partial index doesn't count (DB-SCH-07).
- `approx_location` is snapped to a fixed grid of about 1 km, deterministically, never randomly offset. The exact point exists only in `activity_locations`.
- Activity status comes from the `activity_status` view. Only cancellation is stored. Clients get no grant on the view, because as its reader they'd count only the participant rows they can see: only `security definer` functions read it.
- Views in `public` are `security_invoker`, so RLS applies through them. No materialized views or foreign tables in `public` (DB-SCH-01).
- `outbox_events`, `webhook_events`, `rate_limit_buckets` and every helper function live in `private`, which the Data API never exposes.
- Extensions go in the `extensions` schema (`create extension … with schema extensions`), never `public` or `private` (DB-SCH-09).

## Access rules (RLS)

- Every table in `public` has RLS on (DB-SCH-01), with the rules in spec §9's access table.
- Policies name their role (`to authenticated`), wrap `(select auth.uid())`, and index every column they look rows up by: a foreign key, an id or a path matched against another table, not a status a row is then filtered by.
- Where §9 says a table is written "through" a function, clients get no insert, update or delete policy on it. Columns the dictionary marks server only are written only by functions.
- Policy helpers (`private.is_participant`, `private.is_admin`, `private.is_blocked`, from T18 `private.is_active` and `private.has_onboarded`, and from T28 `private.can_see_host`) are read-only, `security definer` and `set search_path = ''`, with every name schema-qualified. They read the caller from `(select auth.uid())`, never from a parameter, so a policy can't be used to ask about other people. `is_participant` and `is_admin` count only active accounts: `is_participant` the `joined` row of a caller who is active and verified, `is_admin` an active admin. Someone whose verification is revoked keeps their place, so whether they're still going is their own `joined` row, never `is_participant` (T33). `is_active` says whether the caller's account is active; `has_onboarded` doesn't look at the status, so a policy calling it calls `is_active` too. A policy's host branch checks the host is active too. `can_see_host(host_id)` is the one rule for who sees what a host runs, for policies and `security definer` reads alike. Pass the helpers only columns of rows the caller can already read, never a function's own parameter (but `is_participant`, which answers only about the caller, may take one): a public read function calling `private.is_blocked(<parameter>)` would tell anyone who has blocked them.
- Blocks hide people both ways and never reveal who blocked whom. Suspended and deleted accounts are hidden from everyone but admins.

## RPC functions

- Follow the interface contract in §11 to the letter: the parameters, the checks in the order listed, stopping at the first that fails, and only the errors listed for that function.
- Raise errors only through `private.raise_error(code, details)`, never with `raise exception` directly. Details go only with `INVALID_INPUT`, as `{field: rule}` pairs of short lower-case ids; `raise_error` refuses anything else.
- A function that writes values a client supplied ends with `exception when check_violation or not_null_violation then`, reading the table, constraint and column with `get stacked diagnostics` and passing them to `private.raise_constraint_error()`. It's a backstop behind the function's own checks: without it, Postgres puts the whole failing row in the error and the log (DB-ERR-02). Functions that write only values the server chose, such as the rate limiter and the sign-up trigger, don't need it. Such a function stores text trimmed and in NFC form, as `toStoredText` does in `packages/contracts`. Policies only filter and never raise: a policy that raised would turn "hidden" into an error that shows the row exists. The code is the message, the HTTP status comes from §14.4 through PostgREST's `PT` codes, and `INVALID_INPUT` carries the field details. DB-SCH-08 fails the build on any other code.
- A function whose unique or foreign key can hold submitted text also catches `unique_violation` and `foreign_key_violation` and raises a Curio code, since their detail repeats the value (open question 38). Today every such key holds ids only.
- Each function runs in one transaction. A refusal raises, so nothing partial is written and no rate-limit token is used (DB-RATE-06). Calling again with the same arguments never repeats an effect.
- Locks go in one order: people's profiles, then activities, then participant rows, several of a kind in id order. `create_activity` and `join_activity` start with the caller's profile (`for share`). So a function that suspends, revokes or deletes someone updates their profile first and looks for activities to cancel after, in a new statement: one being created then commits first and is found, and neither call can deadlock with the other.
- What changes who can join an activity locks its row (`for no key update`) and makes its checks after, in statements of their own, since the statement that waits for a lock reads what was there before it. `join_activity` does (T33), and so does a function that cancels or changes an activity, removes someone or blocks a person (DB-JOIN-19 to DB-JOIN-22). A function for its host or its hostel's staff starts with `private.lock_to_manage()`, which locks it and checks they are (T35). `leave_activity` needs no lock: it changes only the caller's own row, and only frees a place.
- After waiting for that lock, any `cancelled_at` means cancelled. Never ask `activity_status`, which compares it with `private.now()`: that's when the call began, and a cancellation can begin after it and still lock first (DB-JOIN-20).
- An activity's fields are checked in one place, `private.check_activity()`, which `create_activity` and `update_activity` share.
- Rate-limited actions call `private.consume_rate_limit(user_id, action)` where the contract puts it. It raises `RATE_LIMITED` itself, so the caller just calls it; the error rolls back the whole call, so a refused action uses no token. Pass the signed-in user's id, `(select auth.uid())` in functions and triggers or the verified JWT's `sub` in Edge Functions, never a parameter or a column a client wrote, and the action as a literal.
- Client roles can't use the `private` schema (DB-SCH-04), and a PL/pgSQL function running as the caller can't call into it. So functions and triggers that write, or that need PL/pgSQL, are `security definer`: set `search_path = ''`, check the caller inside, filter what you return as RLS would, and qualify every name (DB-SCH-03). Read-only functions that should respect RLS run as the caller and are SQL with `begin atomic` bodies, which resolve names when they're created; they raise errors through `private.raise_error`.
- Public RPC functions are granted to `authenticated` only, except `public.health()`, which reads nothing and only `anon` can run, for the health check (DB-HLT-01). In `private`, `authenticated` gets `execute` only on what policies, views and those read functions call: the policy helpers, `private.now()`, `private.raise_error()` and `private.cancel_reason()`. It still can't call them, because it can't use the schema. A new function goes on the DB-SCH-02 allow-list in `supabase/tests/schema_guards.test.sql` in the same change; a new private policy helper also goes on the list in `.github/scripts/database-checks.sql`, which checks the hosted projects after each deploy.
- Every sign-in account has a profile, made by the sign-up trigger (T08). A function that reads the caller's profile still treats a missing one as `NOT_ALLOWED`, never as a pass. Nothing trusts the account's metadata (`raw_user_meta_data`, or `user_metadata` in the JWT): any client can set it.
- Business rules read the time from `private.now()`, never `now()` directly. Column defaults use `now()`, as the data dictionary says, so a function that records a time the rules compare later (`joined_at`, `updated_at`, `cancelled_at`, `time_changed_at`) sets it from `private.now()`.
- Side effects go into `private.outbox_events` in the same transaction, with ids only in the payload and only the event types in §11. Consumers are idempotent: emails use the outbox event id as the idempotency key, notifications a unique `dedupe_key`.
- Admin functions check `private.is_admin()` and write their `audit_log` row in the same transaction (DB-MOD-07). Every action that affects someone needs a reason, which that person sees; only dismissing a report and approving a hostel may go without (DB-MOD-09). Admins' own notes go in `details`, which only admins read. `resolve_report` also writes a `report_resolved` event for the reporter, with the report's id only (DB-MOD-08). The dispatcher looks up the outcome and stores it in the reporter's notification, because reporters can't read reports.
- Realtime notices carry ids only (`realtime.send`), never message text or personal data.

## Edge Functions (`supabase/functions`)

- There are four: `verification`, `stripe-webhook`, `dispatcher` and `export-data`. Each accepts exactly one kind of credential, as §11 lists: a user JWT, the `cron` secret key, or Stripe's signature, with `verify_jwt` set to match.
- Secrets come from Edge Function secrets through `Deno.env`. Never log, return or store them.
- Reach Stripe and Resend only through the providers in `_shared`, chosen by `VERIFICATION_PROVIDER` and `EMAIL_MODE`. Handlers never import Stripe or Resend directly.
- Emails come only from `_shared/email/templates.ts`, in the one plain layout: no images, fonts or tracking, no meeting point, meeting note or moderation reason, and one button to the page in Curio, whose address the caller builds from the site's setting, a fixed route and ids. A title is in quotes and never starts a subject, since a host writes it. The removal email gives no time and never links to the activity, so it can't tell someone they were blocked or where the activity moved to.
- Stripe: sandbox only, the Identity-restricted key, idempotency keys on anything that creates, and a timeout on every call. `stripe-webhook` checks the signature on the raw body, stores the event, replies 200, then processes it in the background after re-reading the session from Stripe.
- A date of birth exists only in memory. It never reaches a column, a log line or Sentry (EF-WH-10).
- A function acting for a user uses the caller's JWT, so RLS applies. A function that needs `private` uses the direct pooled connection, which runs in transaction mode, so no prepared statements (D27).
- Call only the fixed Stripe and Resend addresses. Never fetch a URL taken from input.
- Send no CORS headers: only Curio's server, the iOS app, Stripe and pg_net call these functions, never a browser.
- Errors to the web and iOS apps use the codes and HTTP statuses in §14.4, in the same JSON body as a database error (the code as `message`, field errors in `details`), built by one helper in `_shared` (UT-ERR-05). A Stripe or Resend failure becomes `UNAVAILABLE`; never pass a provider's error through. `stripe-webhook` answers Stripe with 200 or 400 only.
- Logs are structured JSON with the request id, and contain no names, email addresses, locations or message text.

## Comments

- Comments, in tests and functions alike, never cite the git-ignored docs: no spec sections, open questions, differences, decision or ADR numbers, or dates. The repo is public and the docs aren't, so say the reason itself. Applied migrations keep theirs, since they never change. Test IDs, requirement IDs and task IDs are fine.

## Tests (`supabase/tests`)

- pgTAP tests named by their test specification ID, each inside a transaction that rolls back.
- `seed.sql` holds, in order: the test-clock mark, a comment on the database (`private.now()` honours `curio.test_now` only on a database carrying it); the hourly clean-up job paused, since it reads the real time and would delete the cast (tests call `private.delete_expired_data()` themselves); the test helpers in the `tests` schema; and the test cast. The hosted projects never run the seed, so neither the mark nor the helpers ever reach them, and the seed refuses to run on a database that already has sign-in accounts, as both hosted projects do.
- Act as the seed fixtures: `anon`, `nova`, `uma`, `pia`, `vic`, `hal`, `bea`, `sam`, `rex`, `ref`, `sta` and `adm`, with activities A1–A7 and hostels H1 and H2. `seed.sql` holds exactly the cast in test specification §1, including its note on how the fixtures connect. Changing it means changing the test specification first, so ask. Use `tests.id('vic')`, `tests.id('A1')` or `tests.id('H1')` for a fixture's id, `tests.act_as('vic')` or `tests.act_as('anon')` to act as one, `tests.stop_acting()` to stop (not `reset role`, which keeps the last fixture's claims), and `tests.set_clock()` to pin the seed's time.
- Every RPC function and policy has at least one passing and one refusing test (NFR-MAI-01).
- Pin time with `select tests.set_clock('<time>')`, which sets `curio.test_now` for `private.now()`; with no argument it pins the seed's time. Never sleep to let time pass. The one wait is the race tests', bounded, for another connection to reach a lock (`tests.second_waits_for_first()`).

## Commands

- Run the CLI through pnpm, from the repo root (`pnpm supabase …`). Since v3 it targets the local stack unless given `--remote`, which means the linked project.
- Local, any time: `start`, `stop`, `db reset`, `test db`, `migration new <name>`, `gen types --lang typescript --schema public > packages/contracts/src/database.types.ts` (Swift types join with the iOS app, T71), `functions serve`.
- Remote, staging only, and only when a task calls for it: `link`, `db push --remote`, `functions deploy`. Production is never a target (a hook enforces this). Never `secrets set`: it also uploads `config.toml`'s local `[edge_runtime.secrets]`, so function secrets are set in the dashboard, and the deploy sets `SENTRY_RELEASE` through the Management API.
- Never wrap a remote Supabase command in a `package.json` script. The production hook sees only the command line, so a script would hide it. The one exception is `.github/scripts/deploy-functions.sh`, which runs only in CI and refuses to start without the access token that only GitHub's deploy environments hold.
