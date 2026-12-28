// Picks the email provider from EMAIL_MODE, the one setting that decides where emails go. Callers
// import only this, provider.ts and templates.ts.
import { isLocalStack } from "../local.ts";
import { LocalInboxEmailProvider } from "./local-inbox.ts";
import type { EmailProvider } from "./provider.ts";
import { RedirectEmailProvider } from "./redirect.ts";
import { ResendEmailProvider } from "./resend.ts";

/** Fails closed: an unknown mode, a missing setting, or the local inbox on a hosted project. */
export function emailProvider(
  settings: { get(name: string): string | undefined },
): EmailProvider {
  const required = (name: string) => {
    const value = settings.get(name);
    if (!value) throw new Error(`${name} isn't set`);
    return value;
  };
  const resend = () =>
    new ResendEmailProvider({
      apiKey: required("RESEND_API_KEY"),
      from: required("EMAIL_FROM"),
    });

  switch (settings.get("EMAIL_MODE")) {
    case "live":
      return resend();
    case "redirect":
      return new RedirectEmailProvider(resend(), required("EMAIL_REDIRECT_TO"));
    case "log":
      if (!isLocalStack(settings)) {
        throw new Error("The log mode runs only on the local stack");
      }
      return new LocalInboxEmailProvider();
    default:
      throw new Error("EMAIL_MODE must be live, redirect or log");
  }
}
