// @vitest-environment node
// The sign-in actions, against a fake Auth: what each sends, and what each of Auth's answers
// becomes (spec §14.4, "Sign-in refusals"). The local stack's journeys in e2e/ show the real Auth
// refusing a missing CAPTCHA and a second code within 60 seconds, with no email sent.
import {
  ERROR_MESSAGES,
  FIELD_RULE_MESSAGES,
  SIGN_IN_MESSAGES,
} from "@curio/contracts";
import { cookies } from "next/headers";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  authRefuses,
  COOKIE_NAME,
  cookieJar,
  fakeNetwork,
  givesASession,
  LINK_TOKEN,
  pinTheClock,
  redirectTarget,
  signedIn,
  useSupabaseSettings,
  type CookieJar,
} from "../../../test/fake-supabase";
import { captureReports, sentReports } from "../../../test/fake-sentry";
import { confirmSignIn, requestCode, signInWithCode, signOut } from "./actions";

vi.mock("next/headers", () => ({
  cookies: vi.fn(),
  headers: vi.fn(async () => new Headers()),
}));

/** Runs an action with nobody signed in, as sign-in always is. */
async function run(
  serverAction: (input?: unknown) => Promise<unknown>,
  input: unknown,
  routes: Parameters<typeof fakeNetwork>[0] = {},
) {
  const jar: CookieJar = cookieJar();
  vi.mocked(cookies).mockResolvedValue(jar as never);
  const network = fakeNetwork(routes);
  const session = () =>
    jar.written.some(({ name, value }) => name === COOKIE_NAME && value);
  try {
    return { result: await serverAction(input), network, session };
  } catch (error) {
    const redirect = redirectTarget(error);
    if (redirect === null) throw error;
    return { redirect, network, session };
  }
}

beforeEach(() => {
  pinTheClock();
  useSupabaseSettings();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("WEB-ACT-13 asking for a code", () => {
  it("WEB-ACT-13 sends the address and the CAPTCHA's token to Auth, which checks it", async () => {
    const { result, network } = await run(requestCode, {
      email: " ana@example.com ",
      captchaToken: "turnstile-token",
    });
    expect(result).toEqual({ ok: true, data: undefined });
    const [call] = network.backendCalls();
    expect(call.path).toBe("/auth/v1/otp");
    expect(JSON.parse(call.body)).toMatchObject({
      email: "ana@example.com",
      create_user: true,
      gotrue_meta_security: { captcha_token: "turnstile-token" },
    });
  });

  it("WEB-ACT-13 a CAPTCHA Auth refuses gets a plain message beside the check", async () => {
    const { result } = await run(
      requestCode,
      { email: "ana@example.com", captchaToken: "" },
      { otp: authRefuses(400, "captcha_failed") },
    );
    expect(result).toEqual({
      ok: false,
      code: "INVALID_INPUT",
      message: ERROR_MESSAGES.INVALID_INPUT,
      fields: { captcha: SIGN_IN_MESSAGES.captcha_failed },
    });
  });

  it("WEB-ACT-13 an address Auth won't send to gets the field's message", async () => {
    const { result } = await run(
      requestCode,
      { email: "ana@example.com", captchaToken: "turnstile-token" },
      { otp: authRefuses(400, "email_address_invalid") },
    );
    expect(result).toEqual({
      ok: false,
      code: "INVALID_INPUT",
      message: ERROR_MESSAGES.INVALID_INPUT,
      fields: { email: FIELD_RULE_MESSAGES.invalid },
    });
  });

  it("WEB-ACT-13 a second code within 60 seconds gets a plain message", async () => {
    const { result } = await run(
      requestCode,
      { email: "ana@example.com", captchaToken: "turnstile-token" },
      { otp: authRefuses(429, "over_email_send_rate_limit") },
    );
    expect(result).toEqual({
      ok: false,
      code: "RATE_LIMITED",
      message: ERROR_MESSAGES.RATE_LIMITED,
      fields: {},
    });
  });
});

describe("WEB-ACT-07 and WEB-ACT-08 the link's Sign in button", () => {
  it("WEB-ACT-07 a valid token signs the person in and goes on", async () => {
    const { redirect, network, session } = await run(
      confirmSignIn,
      { token_hash: LINK_TOKEN },
      { verify: await givesASession() },
    );
    expect(redirect).toBe("/");
    expect(session()).toBe(true);
    expect(JSON.parse(network.backendCalls()[0].body)).toMatchObject({
      token_hash: LINK_TOKEN,
      type: "email",
    });
  });

  it("WEB-ACT-08 an expired or used token is INVALID_INPUT, signed out", async () => {
    const { result, session } = await run(
      confirmSignIn,
      { token_hash: LINK_TOKEN },
      { verify: authRefuses(403, "otp_expired") },
    );
    expect(result).toMatchObject({ ok: false, code: "INVALID_INPUT" });
    expect(session()).toBe(false);
  });

  it.each(["not-a-token", "a".repeat(39)])(
    "WEB-ACT-08 a token Auth couldn't have made, %j, is refused without asking Auth",
    async (token_hash) => {
      const { result, network } = await run(confirmSignIn, { token_hash });
      expect(result).toMatchObject({ ok: false, code: "INVALID_INPUT" });
      expect(network.backendCalls()).toEqual([]);
    },
  );
});

describe("WEB-ACT-08 and WEB-ACT-09 the emailed code", () => {
  it("WEB-ACT-08 a wrong or expired code gets a clear message beside it", async () => {
    const { result, session } = await run(
      signInWithCode,
      { email: "ana@example.com", code: "123456" },
      { verify: authRefuses(403, "otp_expired") },
    );
    expect(result).toMatchObject({
      code: "INVALID_INPUT",
      fields: { code: SIGN_IN_MESSAGES.code_rejected },
    });
    expect(session()).toBe(false);
  });

  it("WEB-ACT-09 a right code signs the person in and goes back to a path on Curio", async () => {
    const { redirect, network, session } = await run(
      signInWithCode,
      { email: "ana@example.com", code: "123 456", next: "/plans?tab=past" },
      { verify: await givesASession() },
    );
    expect(redirect).toBe("/plans?tab=past");
    expect(session()).toBe(true);
    expect(JSON.parse(network.backendCalls()[0].body)).toMatchObject({
      email: "ana@example.com",
      token: "123456",
      type: "email",
    });
  });

  it.each(["//evil.example", "https://evil.example", "/\\evil.example"])(
    "WEB-ACT-09 next %s is ignored, and the person stays on Curio",
    async (next) => {
      const { redirect } = await run(
        signInWithCode,
        { email: "ana@example.com", code: "123456", next },
        { verify: await givesASession() },
      );
      expect(redirect).toBe("/");
    },
  );
});

describe("UT-ERR-02 an Auth failure that isn't an answer", () => {
  beforeAll(captureReports);

  it("UT-ERR-02 is UNAVAILABLE, and reaches Sentry without Auth's words", async () => {
    const { result } = await run(
      requestCode,
      { email: "ana@example.com", captchaToken: "turnstile-token" },
      { otp: authRefuses(500, "unexpected_failure") },
    );
    expect(result).toMatchObject({ ok: false, code: "UNAVAILABLE" });
    const reports = await sentReports();
    expect(reports).toHaveLength(1);
    expect(reports[0].tags).toMatchObject({
      backend_call: "auth/otp",
      http_status: 500,
    });
    expect(JSON.stringify(reports)).not.toContain("ana@example.com");
    expect(JSON.stringify(reports)).not.toContain("Auth's own words");
  });
});

describe("signOut (S07, the profile menu)", () => {
  async function signOutSignedIn(
    routes: Parameters<typeof fakeNetwork>[0] = {},
  ) {
    const session = await signedIn();
    const jar = cookieJar([session.cookie]);
    vi.mocked(cookies).mockResolvedValue(jar as never);
    const network = fakeNetwork({ keys: session.keys, ...routes });
    const outcome = await signOut().catch(redirectTarget);
    const cleared = jar.written.some(
      ({ name, value }) => name === COOKIE_NAME && value === "",
    );
    return { outcome, network, cleared };
  }

  it("ends this browser's session with Auth, clears its cookie and goes to sign-in", async () => {
    const { outcome, network, cleared } = await signOutSignedIn();
    expect(outcome).toBe("/sign-in");
    expect(network.backendCalls().map(({ path }) => path)).toEqual([
      "/auth/v1/logout?scope=local",
    ]);
    expect(cleared).toBe(true);
  });

  it("Auth failing to answer is UNAVAILABLE, shown rather than a silent stay", async () => {
    const { outcome } = await signOutSignedIn({
      logout: () => new Response(null, { status: 500 }),
    });
    expect(outcome).toMatchObject({ ok: false, code: "UNAVAILABLE" });
  });
});
