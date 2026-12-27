import "server-only";
import {
  FIELD_RULE_MESSAGES,
  type ErrorCode,
  type FieldRule,
} from "@curio/contracts";
import { headers } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import { oneCallSignIn, type SignIn } from "./auth";
import {
  apiError,
  BackendFailure,
  oneCallBackend,
  type Backend,
} from "./backend";
import { reportFailure, unexplained } from "./report";
import {
  cameWithSession,
  checkSession,
  sendToSignIn,
  type SessionUser,
} from "./session";
import { createSupabase } from "./supabase";

export type ActionFailure = {
  ok: false;
  code: ErrorCode;
  message: string;
  /** Field name to the message shown next to it, for INVALID_INPUT. */
  fields: Record<string, string>;
};

export type ActionResult<Output> = { ok: true; data: Output } | ActionFailure;

type Parsed<Input> =
  | { value: Input }
  | { fields: Record<string, FieldRule> }
  | { messages: Record<string, string> };

/**
 * Checks an action's input with the check functions in packages/contracts (no schema library;
 * T18): it returns the value, or each failing field with one of the contract's rule ids, or with
 * its message where the check gives a clearer one than the rule's. It may be async, to read a
 * file's first bytes.
 */
export type InputParser<Input> = (
  raw: unknown,
) => Parsed<Input> | Promise<Parsed<Input>>;

/** An action's fields, from the object its caller sends. */
export function fieldsOf(raw: unknown): Record<string, unknown> {
  return typeof raw === "object" && raw !== null
    ? (raw as Record<string, unknown>)
    : {};
}

/** For an action that takes nothing: anything given is refused. */
export const noInput: InputParser<undefined> = (raw) =>
  raw === undefined ? { value: undefined } : { fields: { input: "invalid" } };

export type ActionCall<Input> = {
  user: SessionUser;
  input: Input;
  backend: Backend;
};

const MARK = Symbol.for("curio.server-action");
/** Marks a sign-in action, which the tests check apart from the rest (WEB-ACT-01's exception). */
const SIGN_IN = Symbol.for("curio.sign-in-action");

export type ServerAction<Output> = ((
  input?: unknown,
) => Promise<ActionResult<Output>>) & { readonly [MARK]: true };

function failure(
  code: ErrorCode,
  fields: Record<string, string> = {},
): ActionFailure {
  return { ok: false, ...apiError(code, fields) };
}

/**
 * Makes a server action. Every one is made this way (.claude/rules/frontend/web.md), and the tests find
 * each one in src/features/<feature>/actions.ts and check it (WEB-ACT-01, 02 and 04). A server
 * action is a public endpoint, so in order it:
 * 1. checks the session with getClaims(), sending anyone signed out to sign in, or to S56 if their
 *    session stopped working, and back to the page they posted from afterwards (E2E-20);
 * 2. validates the input, refusing it with field messages before anything reaches the backend;
 * 3. runs `run`, which makes exactly one backend call and turns what it returns into a DTO;
 * 4. maps a failure to its code and message from packages/contracts (WEB-ACT-05), reporting
 *    anything that isn't a Curio code to Sentry without its text (UT-ERR-02).
 */
export function action<Input, Output>(definition: {
  input: InputParser<Input>;
  run: (call: ActionCall<Input>) => Promise<Output>;
}): ServerAction<Output> {
  async function serverAction(raw?: unknown): Promise<ActionResult<Output>> {
    let supabase;
    try {
      supabase = await createSupabase();
    } catch (error) {
      await reportFailure(error);
      return failure("UNAVAILABLE");
    }

    const hadSession = await cameWithSession();
    const session = await checkSession(supabase);
    if ("signedOut" in session)
      return sendToSignIn(await postedFrom(), hadSession);
    if ("unavailable" in session) {
      await reportFailure(unexplained("SessionCheckUnavailable"));
      return failure("UNAVAILABLE");
    }

    return settle(definition.input, raw, (input) =>
      definition.run({
        user: session.user,
        input,
        backend: oneCallBackend(supabase),
      }),
    );
  }
  return Object.assign(serverAction, { [MARK]: true as const });
}

/**
 * Makes a sign-in action, for src/features/auth/actions.ts alone: the one exception to WEB-ACT-01,
 * since signing in is for people signed out (T17). It checks no session, and makes one call to
 * Auth instead of the backend, through `signIn`; otherwise it works as action() does, from step 2.
 * Next refuses any server action posted from another site, so these can't be either (WEB-ACT-14).
 */
export function signInAction<Input, Output>(definition: {
  input: InputParser<Input>;
  run: (call: { input: Input; signIn: SignIn }) => Promise<Output>;
}): ServerAction<Output> {
  const serverAction = (raw?: unknown): Promise<ActionResult<Output>> =>
    settle(definition.input, raw, async (input) =>
      definition.run({
        input,
        signIn: oneCallSignIn(await createSupabase()),
      }),
    );
  return Object.assign(serverAction, {
    [MARK]: true as const,
    [SIGN_IN]: true as const,
  });
}

/** Steps 2 to 4 of every action: validate, run, and turn a failure into its code and message. */
async function settle<Input, Output>(
  parse: InputParser<Input>,
  raw: unknown,
  run: (input: Input) => Promise<Output>,
): Promise<ActionResult<Output>> {
  try {
    const parsed = await parse(raw);
    if ("messages" in parsed) return failure("INVALID_INPUT", parsed.messages);
    if ("fields" in parsed) {
      const fields: Record<string, string> = {};
      for (const [field, rule] of Object.entries(parsed.fields))
        fields[field] = FIELD_RULE_MESSAGES[rule];
      return failure("INVALID_INPUT", fields);
    }
    return { ok: true, data: await run(parsed.value) };
  } catch (error) {
    // Next's own redirects and not-found pass straight through.
    unstable_rethrow(error);
    // The backend has already reported anything that wasn't an answer.
    if (error instanceof BackendFailure) {
      // The backend refused the token, so the caller came with a session.
      if ("signedOut" in error.outcome)
        return sendToSignIn(await postedFrom(), true);
      const { code, message, fields } = error.outcome.error;
      return { ok: false, code: code ?? "UNAVAILABLE", message, fields };
    }
    // A bug in the action.
    await reportFailure(error);
    return failure("UNAVAILABLE");
  }
}

/**
 * The page a server action was posted from, which the browser names in the Referer header. Next
 * refuses actions posted from other sites (WEB-ACT-14), and sendToSignIn() keeps only a path on
 * Curio, so this can only name one of Curio's own pages.
 */
async function postedFrom(): Promise<string | null> {
  const referer = URL.parse((await headers()).get("referer") ?? "");
  return referer && referer.pathname + referer.search;
}

/** Whether a value was made by action(), which the tests use to check every export. */
export function isServerAction(value: unknown): value is ServerAction<unknown> {
  return (
    typeof value === "function" &&
    (value as unknown as Record<symbol, unknown>)[MARK] === true
  );
}

/** Whether a server action was made by signInAction(). */
export function isSignInAction(value: unknown): boolean {
  return (
    isServerAction(value) &&
    (value as unknown as Record<symbol, unknown>)[SIGN_IN] === true
  );
}
