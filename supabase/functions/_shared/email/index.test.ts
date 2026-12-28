import assert from "node:assert/strict";
import { emailProvider } from "./index.ts";
import { LocalInboxEmailProvider } from "./local-inbox.ts";

const HOSTED = "https://abcdefghijklmnopqrst.supabase.co";

// A hosted project's settings; each case changes some of them.
const settings = (changes: Record<string, string | undefined>) =>
  new Map(
    Object.entries({
      EMAIL_MODE: "live",
      RESEND_API_KEY: "re_test",
      EMAIL_FROM: "Curio <hello@example.com>",
      EMAIL_REDIRECT_TO: "developer@example.com",
      SUPABASE_URL: HOSTED,
      ...changes,
    }),
  );

const missing = [undefined, ""];

Deno.test("UT-MAIL-01 live and redirect modes need Resend's key and a sender", () => {
  for (const mode of ["live", "redirect"]) {
    for (const name of ["RESEND_API_KEY", "EMAIL_FROM"]) {
      for (const value of missing) {
        assert.throws(
          () => emailProvider(settings({ EMAIL_MODE: mode, [name]: value })),
          new RegExp(name),
        );
      }
    }
  }
});

Deno.test("UT-MAIL-01 an unset or unknown mode is refused", () => {
  for (const mode of [undefined, "", "Live", "smtp"]) {
    assert.throws(
      () => emailProvider(settings({ EMAIL_MODE: mode })),
      /EMAIL_MODE/,
      `${mode} is refused`,
    );
  }
});

Deno.test("UT-MAIL-03 redirect mode with no developer address sends nothing and reports an error", () => {
  for (const value of missing) {
    // With no provider to send through, nothing can be sent.
    assert.throws(
      () =>
        emailProvider(
          settings({ EMAIL_MODE: "redirect", EMAIL_REDIRECT_TO: value }),
        ),
      /EMAIL_REDIRECT_TO/,
    );
  }
});

Deno.test("UT-MAIL-04 log mode runs only on the local stack, with no Resend settings", () => {
  const local = new Map([
    ["EMAIL_MODE", "log"],
    ["SUPABASE_URL", "http://kong:8000"],
  ]);
  assert.ok(emailProvider(local) instanceof LocalInboxEmailProvider);
  for (const url of [HOSTED, undefined]) {
    assert.throws(
      () => emailProvider(settings({ EMAIL_MODE: "log", SUPABASE_URL: url })),
      /local stack/,
      `${url} is refused`,
    );
  }
});

Deno.test("UT-MAIL-01 a provider never shows its key or the developer's address", () => {
  for (const mode of ["live", "redirect"]) {
    const provider = emailProvider(settings({ EMAIL_MODE: mode }));
    for (const shown of [Deno.inspect(provider), JSON.stringify(provider)]) {
      assert.ok(!shown.includes("re_test"), mode);
      assert.ok(!shown.includes("developer@example.com"), mode);
    }
  }
});
