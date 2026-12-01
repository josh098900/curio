"use server";

// Signing in by email (ADR-010; S02 to S04). These are sign-in actions: for people signed out, the
// one exception to WEB-ACT-01, and each makes one call to Auth.
import { checkCode, checkEmail, type FieldRule } from "@curio/contracts";
import { redirect } from "next/navigation";
import {
  fieldsOf,
  noInput,
  signInAction,
  type InputParser,
} from "@/server/action";
import { safeNextPath, SIGN_IN_PATH } from "@/shared/navigation";
import { isLinkToken } from "./link";

const codeRequest: InputParser<{ email: string; captchaToken: string }> = (
  raw,
) => {
  const { email, captchaToken } = fieldsOf(raw);
  const checked = checkEmail(email);
  if ("rule" in checked) return { fields: { email: checked.rule } };
  // A missing token goes to Auth, which refuses it with the CAPTCHA's own message (WEB-ACT-13).
  return {
    value: {
      email: checked.value,
      captchaToken: typeof captchaToken === "string" ? captchaToken : "",
    },
  };
};

const codeEntry: InputParser<{
  email: string;
  code: string;
  next: string | null;
}> = (raw) => {
  const fields = fieldsOf(raw);
  const email = checkEmail(fields.email);
  const code = checkCode(fields.code);
  const problems: Record<string, FieldRule> = {};
  if ("rule" in email) problems.email = email.rule;
  if ("rule" in code) problems.code = code.rule;
  if ("value" in email && "value" in code)
    return {
      value: {
        email: email.value,
        code: code.value,
        next: safeNextPath(fields.next),
      },
    };
  return { fields: problems };
};

const linkConfirmation: InputParser<{ tokenHash: string }> = (raw) => {
  const { token_hash } = fieldsOf(raw);
  return isLinkToken(token_hash)
    ? { value: { tokenHash: token_hash } }
    : { fields: { token: "invalid" } };
};

/** S02: emails a code and a link, once Auth has checked the CAPTCHA. */
export const requestCode = signInAction({
  input: codeRequest,
  run: ({ input, signIn }) =>
    signIn.requestCode(input.email, input.captchaToken),
});

/** S03: signs in with the emailed code, then goes back to `next`, if it's a path on Curio. */
export const signInWithCode = signInAction({
  input: codeEntry,
  run: async ({ input, signIn }) => {
    await signIn.checkCode(input.email, input.code);
    redirect(input.next ?? "/");
  },
});

/**
 * Signs this browser out, then goes to sign-in (S07, for someone who isn't who the link said; T17's
 * reviews). A sign-in action, since it needs no working session.
 */
export const signOut = signInAction({
  input: noInput,
  run: async ({ signIn }) => {
    await signIn.signOut();
    redirect(SIGN_IN_PATH);
  },
});

/**
 * S04's Sign in button: spends the link's token only now, never when the page opens, so an email
 * scanner can't use it up (spec §13.2; WEB-ACT-06 to WEB-ACT-08). Signed in, it goes on; S04 shows
 * any refusal (LinkSignIn).
 */
export const confirmSignIn = signInAction({
  input: linkConfirmation,
  run: async ({ input, signIn }) => {
    await signIn.confirmLink(input.tokenHash);
    redirect("/");
  },
});
