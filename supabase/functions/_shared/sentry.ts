// Error reports to Sentry (NFR-OBS-01), off without SENTRY_DSN. The settings and the scrubber are
// a copy of the web app's (apps/web/src/shared/error-reporting.ts), which sentry.test.ts compares,
// so both send the same fields and nothing else.
import * as Sentry from "@sentry/deno";
import type { ErrorEvent, Exception } from "@sentry/deno";
import { isErrorCode } from "./errors.ts";
import { REQUEST_ID_HEADER, UUID } from "./log.ts";

/** Which call failed, for a report's tags; never its message. */
export type ErrorContext = {
  requestId: string;
  method: string;
  path: string;
  backendCall?: string;
  httpStatus?: number;
  postgresCode?: string;
};

const isRequestId = (value: unknown): value is string =>
  typeof value === "string" && UUID.test(value);

const TAGS = ["backend_call", "http_status", "postgres_code"];
/** The software the error ran on, not the person it ran for. */
const CONTEXTS = ["runtime", "os"];

type Settings = { get(name: string): string | undefined };

/**
 * The SDK collects nothing about the person, as on the web. Its default integrations are off as
 * well: the runtime serves many requests from one isolate and the SDK can't keep them apart, so
 * each report carries only what reportError gives it.
 */
export function sentryOptions(settings: Settings) {
  return {
    dsn: settings.get("SENTRY_DSN"),
    environment: settings.get("SENTRY_ENVIRONMENT") ?? "development",
    release: settings.get("SENTRY_RELEASE"),
    defaultIntegrations: false as const,
    // Client reports (Sentry's counts of dropped events) unref a timer, which crashes Supabase's
    // hosted runtime at start-up: its timers are objects and its Deno.unrefTimer takes a number.
    // The runtime-metrics integration does the same, so it stays out.
    sendClientReports: false,
    // Nothing reads what these set up: module hooks that rewrite third-party code as it loads,
    // and a global tracer.
    enableRuntimeChannelInjection: false,
    enableOpenTelemetrySetup: false,
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: { request: { allow: [REQUEST_ID_HEADER] }, response: false },
      httpBodies: [],
      urlQueryParams: false,
      stackFrameVariables: false,
    },
    beforeSend: scrubEvent,
  } satisfies Parameters<typeof Sentry.init>[0];
}

/** Starts the SDK once, when a DSN is set. */
export function initSentry(settings: Settings): void {
  const options = sentryOptions(settings);
  if (options.dsn) Sentry.init(options);
}

/** Sends one report, scoped to this request, and waits for it before the response ends. */
export async function reportError(
  error: unknown,
  context: ErrorContext,
): Promise<void> {
  if (!Sentry.isInitialized()) return;
  Sentry.withScope((scope) => {
    scope.setTag("request_id", context.requestId);
    if (context.backendCall) scope.setTag("backend_call", context.backendCall);
    if (context.httpStatus) scope.setTag("http_status", context.httpStatus);
    if (context.postgresCode) {
      scope.setTag("postgres_code", context.postgresCode);
    }
    scope.addEventProcessor((event) => ({
      ...event,
      request: { method: context.method, url: context.path },
    }));
    Sentry.captureException(error);
  });
  await Sentry.flush(2000);
}

/**
 * Builds the report afresh from what finds a fault: the error's type and stack, where and when it
 * ran, the release and the request id. Everything else is left behind, so a field an SDK adds
 * later can't carry personal data out. An error's message goes only when it's one of Curio's
 * codes, since any other can repeat what was submitted, and an address loses its query.
 */
export function scrubEvent(event: ErrorEvent): ErrorEvent {
  // The tag first: the header copy may be one the caller chose.
  const requestId = event.tags?.request_id ??
    event.request?.headers?.[REQUEST_ID_HEADER];
  const tags = Object.fromEntries(
    Object.entries(event.tags ?? {}).filter(([name]) => TAGS.includes(name)),
  );
  if (isRequestId(requestId)) tags.request_id = requestId;
  return {
    type: event.type,
    event_id: event.event_id,
    timestamp: event.timestamp,
    level: event.level,
    platform: event.platform,
    release: event.release,
    dist: event.dist,
    environment: event.environment,
    sdk: event.sdk,
    fingerprint: event.fingerprint,
    debug_meta: event.debug_meta,
    transaction: withoutQuery(event.transaction),
    exception: event.exception && {
      values: event.exception.values?.map(scrubException),
    },
    request: event.request && {
      method: event.request.method,
      url: withoutQuery(event.request.url),
    },
    contexts: Object.fromEntries(
      Object.entries(event.contexts ?? {}).filter(([name]) =>
        CONTEXTS.includes(name)
      ),
    ),
    tags,
  };
}

function scrubException({ value, mechanism, stacktrace, ...rest }: Exception) {
  return {
    ...rest,
    value: isErrorCode(value) ? value : undefined,
    mechanism: mechanism && { ...mechanism, data: undefined },
    stacktrace: stacktrace && {
      ...stacktrace,
      frames: stacktrace.frames?.map((frame) => ({
        ...frame,
        filename: withoutQuery(frame.filename),
        abs_path: withoutQuery(frame.abs_path),
        vars: undefined,
      })),
    },
  };
}

function withoutQuery(address: string | undefined) {
  return address?.split(/[?#]/)[0];
}
