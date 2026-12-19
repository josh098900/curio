// What a log line, an error report and the webhook inbox may say about a failure: its kind and
// its status or code, never its message, which can repeat input or a provider's answer.
import type { LogFields } from "./log.ts";
import type { ErrorContext } from "./sentry.ts";
import { ProviderError } from "./verification/provider.ts";

export type Failure = {
  fields: LogFields;
  context: Pick<ErrorContext, "backendCall" | "httpStatus" | "postgresCode">;
  /** The kind with its status or code, such as `ProviderError:503`, for webhook_events.last_error. */
  label: string;
};

export function describeFailure(error: unknown): Failure {
  const name = error instanceof Error ? error.name : typeof error;
  if (error instanceof ProviderError) {
    return {
      fields: { error: name, provider_status: error.status },
      context: { backendCall: "provider", httpStatus: error.status },
      label: `${name}:${error.status}`,
    };
  }
  const code = (error as { code?: unknown } | null)?.code;
  if (name === "PostgresError" && typeof code === "string") {
    return {
      fields: { error: name, postgres_code: code },
      context: { backendCall: "database", postgresCode: code },
      label: `${name}:${code}`,
    };
  }
  // Only the provider's calls have a timeout.
  if (name === "TimeoutError") {
    return {
      fields: { error: name },
      context: { backendCall: "provider" },
      label: name,
    };
  }
  return { fields: { error: name }, context: {}, label: name };
}
