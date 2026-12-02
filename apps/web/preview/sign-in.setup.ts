import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { TERMS_VERSION } from "@curio/contracts";
import { expect, request, test as setup } from "@playwright/test";
import {
  auth,
  env,
  sessionFile,
  stateFile,
  supabaseUrl,
  testAccount,
  withoutCallLog,
} from "./support";

// Vercel's deployment protection, when it's on for previews. The bypass secret goes to the
// preview once, and Vercel answers with a cookie for the preview's own host, so the browser
// checks never send the secret anywhere else. Not following the redirect matters: Playwright
// would send the secret on to wherever it led.
setup("get past Vercel's deployment protection", async () => {
  const secret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  const context = await request.newContext();
  try {
    if (secret) {
      await withoutCallLog(
        context.get(env("PREVIEW_URL"), {
          headers: {
            "x-vercel-protection-bypass": secret,
            "x-vercel-set-bypass-cookie": "true",
          },
          maxRedirects: 0,
        }),
      );
    }
    const response = await withoutCallLog(context.get(env("PREVIEW_URL")));
    expect(
      response.status(),
      "Vercel refused the preview checks. Check the bypass secret.",
    ).toBe(200);
    await mkdir(path.dirname(stateFile), { recursive: true });
    await context.storageState({ path: stateFile });
  } finally {
    await context.dispose();
  }
});

// Signing in without an email or a password: the Auth admin API makes a one-time code with
// staging's `ci_preview` key, and the code is exchanged for a session. Only one run at a time
// signs in (preview.yml's concurrency group), so no other run's code can replace this one's.
setup("sign in as the staging test account", async () => {
  // The first run creates the account. After that, Auth says it exists.
  const created = await auth("/admin/users", {
    secret: true,
    body: { email: testAccount, email_confirm: true },
  });
  if (!created.ok) {
    const { error_code } = await created.json().catch(() => ({}));
    expect(
      error_code,
      `Auth didn't create the test account (HTTP ${created.status}).`,
    ).toBe("email_exists");
  }

  const link = await auth("/admin/generate_link", {
    secret: true,
    body: { type: "magiclink", email: testAccount },
  });
  expect(link.status, "Auth didn't make a one-time code.").toBe(200);
  const { email_otp } = await link.json();
  const verified = await auth("/verify", {
    body: { type: "email", email: testAccount, token: email_otp },
  });
  expect(verified.status, "Auth refused the one-time code.").toBe(200);
  const session: { access_token: string; user: { id: string } } =
    await verified.json();

  // The session is real if Auth answers to it.
  const user = await auth("/user", {
    method: "GET",
    token: session.access_token,
  });
  expect(user.status, "Auth didn't accept the session.").toBe(200);
  const { id } = await user.json();
  expect(id).toBe(session.user.id);

  // An account that has finished onboarding (T18), so the checks see Discover rather than S07.
  // Only one that hasn't is onboarded: a preview's terms version can be newer than staging's
  // until its pull request merges, and complete_onboarding refuses any but the current one.
  const rpc = (name: string, body: object) =>
    fetch(`${supabaseUrl()}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: {
        apikey: env("SUPABASE_PUBLISHABLE_KEY"),
        Authorization: `Bearer ${session.access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
  const profile = await rpc("my_profile", {});
  expect(profile.status, "Couldn't read the test account's profile.").toBe(200);
  if ((await profile.json()).terms_accepted_at === null) {
    const onboarded = await rpc("complete_onboarding", {
      display_name: "Preview checks",
      over_18: true,
      accepts_terms: true,
      terms_version: TERMS_VERSION,
    });
    expect(onboarded.status, "The test account didn't finish onboarding.").toBe(
      200,
    );
  }
  console.log(
    `Signed in as the staging test account (user ${id}), with no email or password.`,
  );
  await writeFile(sessionFile, JSON.stringify(session), { mode: 0o600 });
});
