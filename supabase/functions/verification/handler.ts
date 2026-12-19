// The verification function's two routes. POST /start opens an ID check for the signed-in user,
// reusing their open session; POST /reconcile, run hourly by pg_cron with the cron key, re-reads
// open checks that haven't changed for an hour, for webhooks that never arrived. The database, the
// provider, the clock and the reporting come in as dependencies, so the rules run in tests
// without them.
import { toAgeBand } from "../_shared/age.ts";
import { hasCronKey } from "../_shared/auth.ts";
import {
  type ErrorCode,
  errorResponse,
  HTTP_STATUS,
  isErrorCode,
  unauthorized,
} from "../_shared/errors.ts";
import { describeFailure } from "../_shared/failure.ts";
import { type Logger, requestId } from "../_shared/log.ts";
import {
  type ApplyOutcome,
  DOB_READABLE_FOR_MS,
  type Result,
} from "../_shared/results.ts";
import type { ErrorContext } from "../_shared/sentry.ts";
import type {
  Client,
  SessionHandle,
  VerificationProvider,
  VerificationResult,
  VerificationStatus,
} from "../_shared/verification/provider.ts";

export type ProviderName = "stripe" | "simulated";

export type Profile = {
  accountStatus: string;
  verificationStatus: string;
  /** Onboarding finished: the terms accepted. */
  onboarded: boolean;
};

export type Session = {
  sessionId: string;
  status: VerificationStatus;
  createdAt: Date;
};

/** The database, over the direct connection. Errors raised by Curio's functions keep their code. */
export interface Store {
  profile(userId: string): Promise<Profile | null>;
  consumeRateLimit(userId: string): Promise<void>;
  latestSession(userId: string): Promise<Session | null>;
  sessionCount(userId: string): Promise<number>;
  recordSession(
    userId: string,
    provider: ProviderName,
    sessionId: string,
  ): Promise<ApplyOutcome>;
  apply(sessionId: string, result: Result): Promise<ApplyOutcome>;
  /** Open sessions last changed after the second time and before the first. */
  openSessions(
    unchangedSince: Date,
    changedAfter: Date,
    limit: number,
  ): Promise<Session[]>;
}

export type Dependencies = {
  store: Store;
  provider: () => { provider: VerificationProvider; name: ProviderName };
  tokens: {
    userId(authorization: string | null, now: Date): Promise<string | null>;
  };
  cronKey: string | undefined;
  now: () => Date;
  log: (requestId: string) => Logger;
  report: (error: unknown, context: ErrorContext) => Promise<void>;
};

const HOUR_MS = 60 * 60 * 1000;
// A webhook gets an hour to arrive before the hourly job re-reads the session.
const UNCHANGED_FOR_MS = HOUR_MS;
// Checks unchanged for longer than this are left alone: someone who walked away from one starts
// again.
const RECONCILE_FOR_MS = 7 * 24 * HOUR_MS;
// Sessions re-read in one run, so a run stays well inside a function's time limit. The most
// recently changed come first.
const RECONCILE_LIMIT = 100;

/**
 * The result to apply from a session as the provider reports it now, or null to leave the
 * session as it is. A redacted session's date of birth is a placeholder, and a verified result
 * needs a known age: once the date of birth can't be read any more, the check is recorded as
 * verified without a band, which sends the person back to verify again. toAgeBand throws on a
 * malformed date, so nothing is applied.
 */
function toResult(
  result: VerificationResult,
  startedAt: Date,
  now: Date,
): Result | null {
  if (result.redacted) return null;
  if (result.status !== "verified") {
    return {
      status: result.status,
      last_error_code: result.lastErrorCode,
      age_band: null,
    };
  }
  if (result.dob === null) {
    return now.getTime() - startedAt.getTime() > DOB_READABLE_FOR_MS
      ? {
        status: "verified",
        last_error_code: "age_unreadable",
        age_band: null,
      }
      : null;
  }
  return {
    status: "verified",
    last_error_code: null,
    age_band: toAgeBand(result.dob, now),
  };
}

/**
 * The refusal a profile gets before any check starts. Suspension comes first, so a suspended
 * account hears that it's suspended even when its ID is verified.
 */
function refusal(
  profile: Profile | null,
):
  | "NOT_ALLOWED"
  | "SUSPENDED"
  | "ALREADY_VERIFIED"
  | "VERIFICATION_FINAL"
  | null {
  if (!profile || profile.accountStatus === "deleted") return "NOT_ALLOWED";
  if (profile.accountStatus === "suspended") return "SUSPENDED";
  if (!profile.onboarded) return "NOT_ALLOWED";
  if (profile.verificationStatus === "verified") return "ALREADY_VERIFIED";
  if (profile.verificationStatus === "refused") return "VERIFICATION_FINAL";
  return null;
}

/** The Curio code an error raised through private.raise_error carries, if it is one. */
function curioCode(error: unknown): ErrorCode | null {
  const { code, message } = (error ?? {}) as {
    code?: unknown;
    message?: unknown;
  };
  return isErrorCode(message) && code === `PT${HTTP_STATUS[message]}`
    ? message
    : null;
}

async function readClient(
  request: Request,
): Promise<Client | "required" | "invalid"> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return "required";
  }
  const client = (body as { client?: unknown } | null)?.client;
  if (client === undefined || client === null) return "required";
  return client === "web" || client === "ios" ? client : "invalid";
}

function answer(handle: SessionHandle, client: Client): Response {
  if (client === "web") {
    return Response.json({ clientSecret: handle.clientSecret });
  }
  if (!handle.ephemeralKeySecret) {
    throw new Error("The session has no ephemeral key");
  }
  return Response.json({
    verificationSessionId: handle.sessionId,
    ephemeralKeySecret: handle.ephemeralKeySecret,
  });
}

export function verificationHandler(
  deps: Dependencies,
): (request: Request) => Promise<Response> {
  async function start(
    request: Request,
    userId: string,
    now: Date,
    log: Logger,
  ): Promise<Response> {
    const client = await readClient(request);
    if (client === "required" || client === "invalid") {
      return errorResponse("INVALID_INPUT", { client });
    }

    const refused = refusal(await deps.store.profile(userId));
    if (refused) {
      log.info("start_refused", { code: refused });
      return errorResponse(refused);
    }
    // A check being processed can't be resumed or replaced, and its result is on its way: no
    // try is used and Stripe isn't asked.
    const latest = await deps.store.latestSession(userId);
    if (latest?.status === "processing") {
      log.info("start_refused", {
        code: "NOT_VERIFIED",
        session: latest.sessionId,
      });
      return errorResponse("NOT_VERIFIED");
    }

    // Its own short transaction: the bucket's lock is never held across a call to Stripe. A
    // token used by a start that then fails isn't given back.
    try {
      await deps.store.consumeRateLimit(userId);
    } catch (error) {
      const code = curioCode(error);
      if (code !== "RATE_LIMITED" && code !== "NOT_ALLOWED") throw error;
      log.info("start_refused", { code });
      return errorResponse(code);
    }

    const { provider, name } = deps.provider();
    if (latest?.status === "requires_input") {
      // Re-read first: a refusal, such as consent declined, or a submission may have happened
      // since without its webhook arriving yet, and resuming would hide it.
      const result = toResult(
        await provider.fetchResult(latest.sessionId),
        latest.createdAt,
        now,
      );
      if (result) {
        const outcome = await deps.store.apply(latest.sessionId, result);
        log.info("result_applied", {
          session: latest.sessionId,
          outcome,
          status: result.status,
          last_error_code: result.last_error_code,
        });
        const after = refusal(await deps.store.profile(userId));
        if (after) {
          log.info("start_refused", { code: after });
          return errorResponse(after);
        }
      }
      if (result?.status === "requires_input") {
        const handle = await provider.resumeSession(
          latest.sessionId,
          client,
          `${userId}:${latest.sessionId}:${crypto.randomUUID()}`,
        );
        log.info("session_resumed", { session: latest.sessionId, client });
        return answer(handle, client);
      }
      if (result?.status === "processing") {
        log.info("start_refused", {
          code: "NOT_VERIFIED",
          session: latest.sessionId,
        });
        return errorResponse("NOT_VERIFIED");
      }
      // A result that can't be applied yet: a new session now would stop it reaching the
      // profile.
      if (!result) {
        log.warn("result_skipped", { session: latest.sessionId });
        return errorResponse("UNAVAILABLE");
      }
      // Canceled, or verified without a readable age: the person starts a new check.
    }

    // One key per attempt: a retry after a failure gets Stripe's same session back, and a check
    // after an ended one gets a new session.
    const attempt = await deps.store.sessionCount(userId);
    const handle = await provider.createSession(
      userId,
      client,
      `${userId}:${attempt}`,
    );
    const response = answer(handle, client);
    // Recorded only once Stripe has answered, so a failure leaves nothing half-written.
    const outcome = await deps.store.recordSession(
      userId,
      name,
      handle.sessionId,
    );
    log.info("session_created", { session: handle.sessionId, outcome, client });
    return response;
  }

  async function reconcile(
    now: Date,
    log: Logger,
    reportOnce: (error: unknown) => Promise<void>,
  ): Promise<Response> {
    const { provider } = deps.provider();
    const sessions = await deps.store.openSessions(
      new Date(now.getTime() - UNCHANGED_FOR_MS),
      new Date(now.getTime() - RECONCILE_FOR_MS),
      RECONCILE_LIMIT,
    );
    let updated = 0;
    for (const session of sessions) {
      try {
        const result = toResult(
          await provider.fetchResult(session.sessionId),
          session.createdAt,
          now,
        );
        if (!result) {
          log.warn("result_skipped", { session: session.sessionId });
          continue;
        }
        const outcome = await deps.store.apply(session.sessionId, result);
        log.info("result_applied", {
          session: session.sessionId,
          outcome,
          status: result.status,
          last_error_code: result.last_error_code,
        });
        if (outcome === "applied") updated++;
      } catch (error) {
        // One session's failure doesn't stop the rest; the next run tries it again.
        log.error("result_failed", {
          session: session.sessionId,
          ...describeFailure(error).fields,
        });
        await reportOnce(error);
      }
    }
    log.info("reconciled", { checked: sessions.length, updated });
    return Response.json({ checked: sessions.length, updated });
  }

  return async (request) => {
    const id = requestId(request.headers);
    const log = deps.log(id);
    const path = new URL(request.url).pathname;
    let reported = false;
    const report = async (error: unknown) => {
      if (reported) return;
      reported = true;
      await deps.report(error, {
        requestId: id,
        method: request.method,
        path,
        ...describeFailure(error).context,
      });
    };
    try {
      // The credential first, so a caller without one learns nothing, not even which routes
      // exist. The cron key is checked first, so the scheduled route never needs the signing keys.
      const now = deps.now();
      const authorization = request.headers.get("authorization");
      const cron = await hasCronKey(authorization, deps.cronKey);
      const userId = cron ? null : await deps.tokens.userId(authorization, now);
      if (!cron && !userId) return unauthorized();

      const route = `${request.method} ${path}`;
      if (route === "POST /verification/start") {
        return userId ? await start(request, userId, now, log) : unauthorized();
      }
      if (route === "POST /verification/reconcile") {
        return cron ? await reconcile(now, log, report) : unauthorized();
      }
      return errorResponse("NOT_FOUND");
    } catch (error) {
      // Stripe, the database or a bug: the caller learns only that it failed.
      log.error("failed", describeFailure(error).fields);
      await report(error);
      return errorResponse("UNAVAILABLE");
    }
  };
}
