import { ERROR_MESSAGES, type ErrorCode } from "@curio/contracts";

/** What an action answers when it's refused. */
export const refusal = (code: ErrorCode) => ({
  ok: false as const,
  code,
  message: ERROR_MESSAGES[code],
  fields: {},
});
