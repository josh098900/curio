import "server-only";
import {
  ERROR_MESSAGES,
  parseApiError,
  type ApiError,
  type Database,
  type ErrorCode,
  type PhotoType,
} from "@curio/contracts";
import { FunctionsHttpError, type PostgrestError } from "@supabase/supabase-js";
import { reportFailure, unexplained, type FailureTags } from "./report";
import type { ServerSupabase } from "./supabase";

type Functions = Database["public"]["Functions"];
export type RpcName = keyof Functions;

/**
 * The Edge Function routes the web app calls as the user. The rest take only Stripe's
 * signature or the cron key.
 */
export type EdgeFunctionName = "verification/start" | "export-data";

/** What a failed backend call becomes: a signed-out caller, or one of the contract's errors. */
export type BackendFailureOutcome = { signedOut: true } | { error: ApiError };

/** Thrown by a backend call that failed, for the action wrapper to turn into its result. */
export class BackendFailure extends Error {
  constructor(readonly outcome: BackendFailureOutcome) {
    super("A backend call failed.");
    this.name = "BackendFailure";
  }
}

/**
 * The backend, as a server action sees it: one call at most, to an RPC function or an Edge
 * Function, signed in as the caller so RLS and each function's own checks apply.
 * Lint keeps the client itself inside src/server, so an action can't go round this.
 */
export type Backend = {
  rpc<Name extends RpcName>(
    name: Name,
    args: NullableArgs<Functions[Name]["Args"]>,
  ): Promise<Functions[Name]["Returns"]>;
  edgeFunction(
    name: EdgeFunctionName,
    body?: Record<string, unknown>,
  ): Promise<unknown>;
  /**
   * Writes a profile photo at `path`, replacing what was there. Storage's rules allow only the
   * caller's own two names, and only while their account is active.
   */
  uploadPhoto(
    path: string,
    photo: Blob,
    type: PhotoType,
  ): Promise<{ path: string }>;
  /** A profile photo, or null when there's none the caller may see. */
  readPhoto(path: string): Promise<Blob | null>;
};

/** Any argument of a Postgres function can be null, which the generated types leave out. */
type NullableArgs<Args> = { [Key in keyof Args]: Args[Key] | null };

// supabase-js can't infer the arguments of a function picked by a generic name, so the call is
// made untyped here. Backend's own signature keeps the names, arguments and results typed.
type UntypedRpc = (
  name: string,
  args: unknown,
) => PromiseLike<{
  data: unknown;
  error: PostgrestError | null;
  status: number;
}>;

export const unavailable: BackendFailureOutcome = {
  error: { code: null, message: ERROR_MESSAGES.UNAVAILABLE, fields: {} },
};

/** One of Curio's codes with its message, and each field's message, as the actions return them. */
export function apiError(code: ErrorCode, fields: Record<string, string> = {}) {
  return { code, message: ERROR_MESSAGES[code], fields };
}

/** A guard that allows one call and refuses the next, so an action can't go round the rule. */
export function oneCall(rule: string): () => void {
  let called = false;
  return () => {
    if (called) throw new Error(rule);
    called = true;
  };
}

/**
 * Turns a failed call's HTTP status and JSON body into its outcome. A 401 means the token was
 * refused, as an expired or revoked one is, so the caller is sent to sign in, whatever the body
 * says (T12). Otherwise only a Curio code counts: anything else, such as a Postgres
 * error, a gateway's page or an unreadable body, is UNAVAILABLE, and its text goes no further,
 * since it can repeat what was submitted.
 */
export function failureOutcome(
  status: number,
  body: unknown,
): BackendFailureOutcome {
  if (status === 401) return { signedOut: true };
  return { error: parseApiError(body) };
}

/**
 * Throws a failed call's outcome, reporting it first when it isn't a Curio code or a 401: those
 * are answers, and anything else is a fault someone should look at (UT-ERR-02). Sign-in's calls to
 * Auth (./auth.ts) end the same way.
 */
export async function fail(
  outcome: BackendFailureOutcome,
  error: unknown,
  tags: FailureTags,
): Promise<never> {
  if ("error" in outcome && outcome.error.code === null)
    await reportFailure(error, tags);
  throw new BackendFailure(outcome);
}

export function oneCallBackend(supabase: ServerSupabase): Backend {
  const claimTheCall = oneCall(
    "A server action makes exactly one backend call.",
  );

  return {
    async rpc(name, args) {
      claimTheCall();
      let result;
      try {
        result = await (supabase.rpc.bind(supabase) as UntypedRpc)(name, args);
      } catch (error) {
        return fail(unavailable, error, { backend_call: name });
      }
      if (!result.error)
        return result.data as Functions[typeof name]["Returns"];
      // A network failure comes back here too, with status 0.
      return fail(
        failureOutcome(result.status, result.error),
        unexplained("BackendError"),
        {
          backend_call: name,
          http_status: result.status,
          postgres_code: result.error.code || undefined,
        },
      );
    },

    async edgeFunction(name, body) {
      claimTheCall();
      let result;
      try {
        result = await supabase.functions.invoke(name, { body });
      } catch (error) {
        return fail(unavailable, error, { backend_call: name });
      }
      if (!result.error) return result.data;
      // A relay or network failure has no Curio body, so it's UNAVAILABLE.
      if (!(result.error instanceof FunctionsHttpError))
        return fail(unavailable, result.error, { backend_call: name });
      const response = result.error.context as Response;
      const errorBody = await response.json().catch(() => null);
      return fail(
        failureOutcome(response.status, errorBody),
        unexplained("EdgeFunctionError"),
        { backend_call: name, http_status: response.status },
      );
    },

    // storage-js returns every failure, network ones included, rather than throwing.
    async uploadPhoto(path, photo, type) {
      claimTheCall();
      const { error } = await supabase.storage
        .from("avatars")
        .upload(path, photo, { contentType: type, upsert: true });
      if (!error) return { path };
      // Storage's rules refusing the write: for the caller's own names, only an account that isn't
      // active, suspended or being deleted (WEB-ACT-15). An answer, so not reported.
      // Storage sends a refused token, a gateway's 403 or a missing grant much the same way, so
      // only its own rendering of Postgres's refusal counts; anything else is a fault, reported.
      if (
        error.status === 400 &&
        error.statusCode === "403" &&
        error.message === "new row violates row-level security policy"
      )
        throw new BackendFailure({ error: apiError("SUSPENDED") });
      return storageFailure("storage/upload", error);
    },

    async readPhoto(path) {
      claimTheCall();
      const { data, error } = await supabase.storage
        .from("avatars")
        .download(path);
      if (!error) return data;
      // No photo, or one the access rules hide: the same answer either way.
      if (error.status === 400 || error.status === 404) return null;
      return storageFailure("storage/download", error);
    },
  };
}

/**
 * Storage's other refusals aren't Curio's codes: past an action's own checks, each is a fault. A
 * failure that never reached Storage has no status, reported as 0.
 */
function storageFailure(
  call: string,
  { status = 0 }: { status?: number },
): Promise<never> {
  return fail(failureOutcome(status, null), unexplained("StorageError"), {
    backend_call: call,
    http_status: status,
  });
}
