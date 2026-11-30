// What both clients check before asking Supabase Auth to sign someone in, and the messages for
// Auth's own refusals (spec §14.4, "Sign-in refusals"; T17). Auth checks everything again: these
// checks only give a clear message sooner. The messages aren't rule ids the database's
// raise_error sends, so they sit here, apart from FIELD_RULE_MESSAGES.

import {
  countCharacters,
  hasNoHiddenCharacters,
  type TextVerdict,
} from "./text";

export const SIGN_IN_MESSAGES = {
  captcha_failed: "Complete the check, then try again",
  code_rejected: "That code is wrong or has expired",
  oauth_failed: "That sign-in didn't finish. Try again, or use your email.",
} as const;

/** The longest address mail allows (RFC 5321). */
const EMAIL_MAX = 254;
/** Something@something.something with no spaces. Auth decides whether it's deliverable. */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** An email address, trimmed. */
export function checkEmail(raw: unknown): TextVerdict {
  if (typeof raw !== "string" || raw.trim() === "") return { rule: "required" };
  const email = raw.trim();
  if (countCharacters(email) > EMAIL_MAX) return { rule: "too_long" };
  if (!EMAIL.test(email) || !hasNoHiddenCharacters(email))
    return { rule: "invalid" };
  return { value: email };
}

/** The emailed code: six digits, with any spaces pasted along with it dropped. */
export function checkCode(raw: unknown): TextVerdict {
  if (typeof raw !== "string" || raw.trim() === "") return { rule: "required" };
  const code = raw.replace(/\s/g, "");
  return /^\d{6}$/.test(code) ? { value: code } : { rule: "invalid" };
}
