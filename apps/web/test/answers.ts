import { ERROR_MESSAGES, type ErrorCode } from "@curio/contracts";

/** What an action answers when it's refused, with a message for each field it names. */
export const refusal = (
  code: ErrorCode,
  fields: Record<string, string> = {},
) => ({
  ok: false as const,
  code,
  message: ERROR_MESSAGES[code],
  fields,
});
