// Structured logs: one JSON object a line, each with the request's id, so one request can be
// followed from the web app into the functions. Callers log ids, codes, statuses and counts only:
// never a name, email address, date of birth, location, token or provider message.

export const REQUEST_ID_HEADER = "x-request-id";

/** A UUID in any case: request ids and user ids. */
export const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The id the web app's proxy gave the request, or a new one. Stripe, pg_net and the iOS app call
 * without one, and a value that isn't a UUID could be text a caller chose.
 */
export function requestId(headers: Headers): string {
  const id = headers.get(REQUEST_ID_HEADER);
  return id !== null && UUID.test(id) ? id.toLowerCase() : crypto.randomUUID();
}

export type LogFields = Record<string, string | number | boolean | null>;

export type Logger = {
  info(event: string, fields?: LogFields): void;
  warn(event: string, fields?: LogFields): void;
  error(event: string, fields?: LogFields): void;
};

type Sink = (line: string) => void;

export function logger(
  fn: string,
  id: string,
  now: () => Date,
  sinks: { info: Sink; warn: Sink; error: Sink } = console,
): Logger {
  const write =
    (level: keyof typeof sinks) => (event: string, fields: LogFields = {}) =>
      sinks[level](JSON.stringify({
        ...fields,
        level,
        time: now().toISOString(),
        function: fn,
        request_id: id,
        event,
      }));
  return { info: write("info"), warn: write("warn"), error: write("error") };
}
