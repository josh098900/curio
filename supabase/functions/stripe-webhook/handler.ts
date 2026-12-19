// The stripe-webhook function: Stripe's events about ID checks, whose signature over the raw body
// is the only credential. Each event is stored in the inbox and acknowledged with 200 before any
// processing; the session is then re-read from Stripe in the background and its state now
// applied, so repeated, late and out-of-order events all end in the right status. Stripe hears
// only 200 or 400: a failure after the event is stored stays in the inbox, and the hourly
// reconciliation re-reads the session. The database, the provider, the clock, the reporting and
// the background runner come in as dependencies, so the rules run in tests without them.
import { toAgeBand } from "../_shared/age.ts";
import { describeFailure } from "../_shared/failure.ts";
import { type Logger, requestId } from "../_shared/log.ts";
import {
  type ApplyOutcome,
  DOB_READABLE_FOR_MS,
  type Result,
} from "../_shared/results.ts";
import type { ErrorContext } from "../_shared/sentry.ts";
import type {
  VerificationEvent,
  VerificationProvider,
  VerificationResult,
} from "../_shared/verification/provider.ts";

/** The inbox and the results, over the direct connection. */
export interface Inbox {
  /** Stores the event, and says whether it's new: false for one stored already. */
  receive(event: VerificationEvent): Promise<boolean>;
  /** When Curio started the session, or null for one it doesn't know. */
  sessionStarted(sessionId: string): Promise<Date | null>;
  /** Counts an attempt, and marks the event processed, or failed with the failure's label. */
  finish(eventId: string, failure: string | null): Promise<void>;
  apply(sessionId: string, result: Result): Promise<ApplyOutcome>;
}

export type Dependencies = {
  inbox: Inbox;
  provider: () => VerificationProvider;
  now: () => Date;
  log: (requestId: string) => Logger;
  report: (error: unknown, context: ErrorContext) => Promise<void>;
  /** Keeps the function running until the task settles; the response doesn't wait for it. */
  waitUntil: (task: Promise<void>) => void;
};

// Stripe's events are a few KB, and each signature check hashes the whole body.
export const MAX_BODY_BYTES = 64 * 1024;
// The only events Curio acts on. Any other type is stored and left alone.
const SESSION_EVENT = "identity.verification_session.";

/** A verified session without its date of birth, as when the key lacks the permission to read it. */
class NoDateOfBirth extends Error {
  override name = "NoDateOfBirth";

  constructor() {
    super("The verified session has no date of birth");
  }
}

/**
 * The result to apply from the session as the provider reports it now. A verified result needs
 * its date of birth, which Stripe gives for 48 hours: without it nothing is applied, and
 * reconciliation tries again. toAgeBand throws on a malformed date, so nothing is applied then
 * either.
 */
function toResult(result: VerificationResult, now: Date): Result {
  if (result.status !== "verified") {
    return {
      status: result.status,
      last_error_code: result.lastErrorCode,
      age_band: null,
    };
  }
  if (result.dob === null) throw new NoDateOfBirth();
  return {
    status: "verified",
    last_error_code: null,
    age_band: toAgeBand(result.dob, now),
  };
}

/**
 * The raw body, or why it can't be had: over the limit, or an upload that broke off. A declared
 * length over the limit is refused before any of the body is read, and a missing or false one
 * when the read passes it.
 */
async function readBody(
  request: Request,
): Promise<string | { refused: "too_large" | "body" }> {
  if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES) {
    return { refused: "too_large" };
  }
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  try {
    // Leaving the loop early cancels the rest of the stream.
    for await (const chunk of request.body ?? []) {
      size += chunk.byteLength;
      if (size > MAX_BODY_BYTES) return { refused: "too_large" };
      chunks.push(chunk);
    }
  } catch {
    return { refused: "body" };
  }
  return await new Blob(chunks).text();
}

const acknowledged = () => new Response(null, { status: 200 });
const refused = () => new Response(null, { status: 400 });

// Resolves on a later turn of the event loop: by then the handler has returned its response, so
// the 200 never waits on Stripe and is on its way before Stripe is called.
const afterResponse = () =>
  new Promise<void>((resolve) => setTimeout(resolve, 0));

export function webhookHandler(
  deps: Dependencies,
): (request: Request) => Promise<Response> {
  async function process(
    event: VerificationEvent,
    provider: VerificationProvider,
    log: Logger,
    report: (error: unknown) => Promise<void>,
  ): Promise<void> {
    const fields = { event_id: event.id, session: event.sessionId };
    const sessionId = event.type.startsWith(SESSION_EVENT)
      ? event.sessionId
      : null;
    let startedAt: Date | null = null;
    try {
      if (sessionId !== null) {
        startedAt = await deps.inbox.sessionStarted(sessionId);
      }
      if (sessionId === null || startedAt === null) {
        // Stripe isn't asked about a session Curio didn't start, such as another environment's
        // in the same sandbox.
        log.info("event_ignored", {
          ...fields,
          type: event.type,
          reason: sessionId === null ? "unused_type" : "unknown_session",
        });
      } else {
        // The event's own copy of the session may be stale or out of order: only Stripe's
        // record now is applied.
        const current = await provider.fetchResult(sessionId);
        if (current.redacted) {
          // Its date of birth is a placeholder that reads as an adult: recorded, never applied.
          log.info("result_redacted", fields);
        } else {
          const result = toResult(current, deps.now());
          // A session deleted since the lookup is "ignored", and changes nothing.
          const outcome = await deps.inbox.apply(sessionId, result);
          log.info("result_applied", {
            ...fields,
            outcome,
            status: result.status,
            last_error_code: result.last_error_code,
          });
        }
      }
      await deps.inbox.finish(event.id, null);
    } catch (error) {
      const failure = describeFailure(error);
      // After 48 hours Stripe no longer gives the date of birth, and reconciliation records the
      // check without one: recorded here too, but not reported.
      const expected = error instanceof NoDateOfBirth && startedAt !== null &&
        deps.now().getTime() - startedAt.getTime() > DOB_READABLE_FOR_MS;
      if (expected) {
        log.warn("event_failed", { ...fields, ...failure.fields });
      } else {
        log.error("event_failed", { ...fields, ...failure.fields });
        await report(error);
      }
      await deps.inbox.finish(event.id, failure.label).catch((marking) =>
        // Left as received; reconciliation still re-reads the session.
        log.error("event_unmarked", {
          event_id: event.id,
          ...describeFailure(marking).fields,
        })
      );
    }
  }

  return async (request) => {
    const id = requestId(request.headers);
    const log = deps.log(id);
    const where = {
      requestId: id,
      method: request.method,
      path: new URL(request.url).pathname,
    };
    const report = (error: unknown) =>
      deps.report(error, { ...where, ...describeFailure(error).context });
    try {
      const rawBody = await readBody(request);
      if (typeof rawBody !== "string") {
        log.warn("event_refused", { reason: rawBody.refused });
        return refused();
      }
      const provider = deps.provider();
      let event: VerificationEvent;
      try {
        event = await provider.parseEvent(
          rawBody,
          request.headers.get("stripe-signature"),
        );
      } catch {
        // Anyone can call this address, so a bad signature is logged but not reported.
        log.warn("event_refused", { reason: "signature" });
        return refused();
      }
      if (!(await deps.inbox.receive(event))) {
        log.info("event_repeated", { event_id: event.id });
        return acknowledged();
      }
      log.info("event_received", { event_id: event.id, type: event.type });
      deps.waitUntil(
        afterResponse().then(() => process(event, provider, log, report)),
      );
      return acknowledged();
    } catch (error) {
      // Not stored, so Stripe should send it again, as it does after any answer but a 2xx.
      log.error("failed", describeFailure(error).fields);
      await report(error);
      return refused();
    }
  };
}
