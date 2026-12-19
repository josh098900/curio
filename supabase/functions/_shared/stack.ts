// Helpers for the functions' tests that run against the local stack (`pnpm test:functions:e2e`),
// with the addresses and key `supabase status` prints; no function imports this. They refuse any
// other host, so a test can't reach a hosted project.
import postgres from "postgres";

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

/**
 * Runs `test` with a new account, onboarded as anyone who reaches the ID check is, with an empty
 * rate-limit bucket and no history; then deletes it, and with it its profile, sessions and buckets.
 */
export async function withUser(
  sql: postgres.Sql,
  test: (user: { id: string; token: string }) => Promise<void>,
): Promise<void> {
  const email = `ef-${crypto.randomUUID()}@example.com`;
  const { id } = await auth("/admin/users", {
    method: "POST",
    body: JSON.stringify({ email, email_confirm: true }),
  });
  try {
    await sql`
      update public.profiles
      set display_name = 'Test', over_18_declared_at = now(),
        terms_version = private.current_terms_version(), terms_accepted_at = now()
      where id = ${id}::uuid
    `;
    await test({ id, token: await signIn(email) });
  } finally {
    await auth(`/admin/users/${id}`, { method: "DELETE" });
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
