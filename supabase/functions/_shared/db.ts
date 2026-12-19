// The direct database connection Supabase gives each function (SUPABASE_DB_URL), for the private
// schema the Data API never exposes. It goes through the pooler in transaction mode, which can't
// keep prepared statements.
import postgres from "postgres";
import { isLocalStack } from "./local.ts";

export type Sql = postgres.Sql;
export type TransactionSql = postgres.TransactionSql;

type Settings = { get(name: string): string | undefined };

/**
 * TLS everywhere but the local stack, whose database has none. "require" encrypts without
 * checking the server's certificate; checking it against Supabase's CA waits for a staging test.
 */
export function connectionOptions(settings: Settings, name: string) {
  return {
    prepare: false,
    max: 3,
    idle_timeout: 20,
    connect_timeout: 10,
    ssl: isLocalStack(settings) ? false as const : "require" as const,
    connection: { application_name: name },
  };
}

export function database(settings: Settings, name: string): Sql {
  const url = settings.get("SUPABASE_DB_URL");
  if (!url) throw new Error("SUPABASE_DB_URL isn't set");
  return postgres(url, connectionOptions(settings, name));
}
