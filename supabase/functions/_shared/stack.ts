// Helpers for what runs against the local stack, with the addresses and key `supabase status`
// prints: the functions' tests (`pnpm test:functions:e2e`), `pnpm test:load:join` and
// `pnpm simulate:check`. No function imports this. They refuse any other host, so none can reach a
// hosted project.
import postgres from "postgres";
import {
  type Outcome,
  SimulatedVerificationProvider,
} from "./verification/simulated.ts";

const LOCAL = new Set(["127.0.0.1", "localhost"]);

/** A local stack address from the environment, refused if it names any other host. */
export function local(name: "API_URL" | "DB_URL"): string {
  const value = Deno.env.get(name) ?? "";
  if (!LOCAL.has(URL.parse(value)?.hostname ?? "")) {
    throw new Error(`${name} must be the local stack's`);
  }
  return value;
}

export const API_URL = local("API_URL");
const FUNCTION_URL = `${API_URL}/functions/v1/verification`;
const WEBHOOK_URL = `${API_URL}/functions/v1/stripe-webhook`;

/**
 * The local stack's webhook signing secret, which supabase/config.toml gives the served functions.
 * It signs nothing outside the local stack: the hosted projects have their own.
 */
export const LOCAL_WEBHOOK_SECRET = "whsec_local_simulated";

const secretKey = () => {
  const key = Deno.env.get("SECRET_KEY");
  if (!key) throw new Error("SECRET_KEY isn't set");
  return key;
};

/** The local database, as its owner, with the time the seed pins when `pinned` is set. */
export function database(pinned?: string) {
  return postgres(local("DB_URL"), {
    prepare: false,
    max: 2,
    onnotice: () => {},
    ...(pinned && { connection: { "curio.test_now": pinned } }),
  });
}

async function auth(path: string, init: RequestInit = {}) {
  const response = await fetch(`${API_URL}/auth/v1${path}`, {
    ...init,
    headers: {
      apikey: secretKey(),
      authorization: `Bearer ${secretKey()}`,
      "content-type": "application/json",
      ...init.headers,
    },
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`Auth answered ${response.status} to ${path}`);
  }
  return await response.json();
}

/** A user JWT for a seeded fixture or a test's own user: a one-time code from Auth's admin API. */
export async function signIn(email: string): Promise<string> {
  const { email_otp } = await auth("/admin/generate_link", {
    method: "POST",
    body: JSON.stringify({ type: "magiclink", email }),
  });
  const session = await auth("/verify", {
    method: "POST",
    body: JSON.stringify({ type: "email", email, token: email_otp }),
  });
  return session.access_token;
}

/** A new account, onboarded and signed in, with no rate-limit bucket and no history. */
export async function createUser(
  sql: postgres.Sql,
): Promise<{ id: string; token: string }> {
  const email = `ef-${crypto.randomUUID()}@example.com`;
  const { id } = await auth("/admin/users", {
    method: "POST",
    body: JSON.stringify({ email, email_confirm: true }),
  });
  await sql`
    update public.profiles
    set display_name = 'Test', over_18_declared_at = now(),
      terms_version = private.current_terms_version(), terms_accepted_at = now()
    where id = ${id}::uuid
  `;
  return { id, token: await signIn(email) };
}

/** Deletes an account, and with it its profile, sessions and buckets. */
export async function deleteUser(id: string): Promise<void> {
  await auth(`/admin/users/${id}`, { method: "DELETE" });
}

/** Runs `test` with a new account, then deletes it. */
export async function withUser(
  sql: postgres.Sql,
  test: (user: { id: string; token: string }) => Promise<void>,
): Promise<void> {
  const user = await createUser(sql);
  try {
    await test(user);
  } finally {
    await deleteUser(user.id);
  }
}

export async function callFunction(
  route: "start" | "reconcile",
  options: { token?: string; body?: unknown } = {},
): Promise<Response> {
  return await fetch(`${FUNCTION_URL}/${route}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(options.token && { authorization: `Bearer ${options.token}` }),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
}

/** Sends a signed event to stripe-webhook, as Stripe would. */
export async function deliverEvent(
  { rawBody, signature }: { rawBody: string; signature: string | null },
): Promise<Response> {
  return await fetch(WEBHOOK_URL, {
    method: "POST",
    headers: {
      "content-type": "application/json; charset=utf-8",
      ...(signature !== null && { "stripe-signature": signature }),
    },
    body: rawBody,
  });
}

/** An event's inbox row once its background processing has ended, waiting up to 10 seconds. */
export async function processedEvent(sql: postgres.Sql, id: string) {
  for (let tries = 0; tries < 50; tries++) {
    const [row] = await sql`
      select status, attempts, last_error from private.webhook_events where id = ${id}
    `;
    if (row && row.status !== "received") return { ...row };
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`${id} wasn't processed`);
}

/**
 * Finishes one try at a simulated check, as Stripe's window and webhooks would. The functions work
 * in the background and each event carries its result, so each is sent once the last is processed.
 */
export async function finishCheck(
  sql: postgres.Sql,
  sessionId: string,
  outcome: Outcome,
): Promise<void> {
  const provider = new SimulatedVerificationProvider({
    webhookSecret: LOCAL_WEBHOOK_SECRET,
    now: () => new Date(),
  });
  for (const event of await provider.events(sessionId, outcome)) {
    const { id, type } = JSON.parse(event.rawBody);
    const response = await deliverEvent(event);
    await response.body?.cancel();
    if (!response.ok) throw new Error(`${type} got ${response.status}`);
    const { status } = await processedEvent(sql, id);
    if (status !== "processed") throw new Error(`${type} ${status}`);
  }
}
