// The error response every Edge Function gives the web and iOS apps: the body PostgREST gives
// an error raised through private.raise_error, so one parser in packages/contracts reads both
// (UT-ERR-05). The codes and statuses are a copy of packages/contracts/src/errors.ts, which
// errors.test.ts compares, so the deployed bundle needs nothing from outside this folder.

export const HTTP_STATUS = {
  NOT_VERIFIED: 403,
  VERIFICATION_FINAL: 403,
  ALREADY_VERIFIED: 409,
  FULL: 409,
  BLOCKED: 403,
  CLOSED: 409,
  SUSPENDED: 403,
  NOT_ALLOWED: 403,
  NOT_FOUND: 404,
  INVALID_INPUT: 422,
  RATE_LIMITED: 429,
  UNAVAILABLE: 503,
} as const;

export type ErrorCode = keyof typeof HTTP_STATUS;

/** The rule ids INVALID_INPUT's details may name, as private.raise_error allows. */
export type FieldRule =
  | "required"
  | "too_short"
  | "too_long"
  | "hidden_characters"
  | "invalid";

export function isErrorCode(value: unknown): value is ErrorCode {
  return typeof value === "string" && Object.hasOwn(HTTP_STATUS, value);
}

/**
 * The code as the message and its PT code beside it, as PostgREST sends them. Field errors go
 * only with INVALID_INPUT, as a string holding the JSON, as PostgREST sends a raised detail.
 */
export function errorResponse(
  code: "INVALID_INPUT",
  fields: Record<string, FieldRule>,
): Response;
export function errorResponse(
  code: Exclude<ErrorCode, "INVALID_INPUT">,
): Response;
export function errorResponse(
  code: ErrorCode,
  fields?: Record<string, FieldRule>,
): Response {
  const status = HTTP_STATUS[code];
  return Response.json(
    {
      code: `PT${status}`,
      message: code,
      details: fields ? JSON.stringify(fields) : null,
      hint: null,
    },
    { status },
  );
}

/** A request without the route's credential. It names no reason, so it tells a caller nothing. */
export function unauthorized(): Response {
  return Response.json({ message: "Unauthorized" }, {
    status: 401,
    headers: { "WWW-Authenticate": "Bearer" },
  });
}
