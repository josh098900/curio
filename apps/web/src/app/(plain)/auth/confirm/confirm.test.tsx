// S04 Confirm sign-in. Opening the link, as an email scanner does, shows the Sign in button and
// sends nothing to Auth (WEB-ACT-06). Pressing it runs the real confirmSignIn against a fake Auth,
// and S04 shows every answer but signing in, which features/auth/actions.test.ts tests (WEB-ACT-07),
// as does the whole journey on the local stack in e2e/ (E2E-02).
import { ERROR_MESSAGES } from "@curio/contracts";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { cookies } from "next/headers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  authRefuses,
  cookieJar,
  fakeNetwork,
  LINK_TOKEN,
  useSupabaseSettings,
} from "../../../../../test/fake-supabase";
import ConfirmSignIn from "./page";

vi.mock("next/headers", () => ({
  cookies: vi.fn(),
  headers: vi.fn(async () => new Headers()),
}));

async function open(
  query: Record<string, string | undefined>,
  routes: Parameters<typeof fakeNetwork>[0] = {},
) {
  vi.mocked(cookies).mockResolvedValue(cookieJar() as never);
  const network = fakeNetwork(routes);
  render(
    await ConfirmSignIn({
      params: Promise.resolve({}),
      searchParams: Promise.resolve(query),
    }),
  );
  return network;
}

async function pressSignIn() {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  });
}

beforeEach(() => {
  useSupabaseSettings();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("WEB-ACT-06 opening a sign-in link", () => {
  it("WEB-ACT-06 shows the Sign in button and leaves the token unused", async () => {
    const network = await open({ token_hash: LINK_TOKEN, type: "email" });
    expect(
      screen.getByRole("button", { name: "Sign in" }).closest("form"),
    ).not.toBeNull();
    expect(network.calls).toEqual([]);
  });
});

describe("WEB-ACT-07 a link Auth turned away this time", () => {
  it.each([
    ["too many requests", 429, "over_request_rate_limit", "RATE_LIMITED"],
    ["an Auth failure", 500, "unexpected_failure", "UNAVAILABLE"],
  ] as const)(
    "WEB-ACT-07 %s shows why above the Sign in button, which stays for another try",
    async (_, status, errorCode, code) => {
      const network = await open(
        { token_hash: LINK_TOKEN },
        { verify: authRefuses(status, errorCode) },
      );
      await pressSignIn();
      expect(screen.getByRole("alert")).toHaveTextContent(ERROR_MESSAGES[code]);
      // Another try sends the same token.
      await pressSignIn();
      expect(
        network.backendCalls().map(({ body }) => JSON.parse(body).token_hash),
      ).toEqual([LINK_TOKEN, LINK_TOKEN]);
    },
  );

  it("WEB-ACT-07 a client for Auth that can't be made is UNAVAILABLE, shown above the button", async () => {
    const network = await open({ token_hash: LINK_TOKEN });
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    await pressSignIn();
    expect(screen.getByRole("alert")).toHaveTextContent(
      ERROR_MESSAGES.UNAVAILABLE,
    );
    expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
    expect(network.calls).toEqual([]);
  });
});

describe("WEB-ACT-08 a link that can't sign in", () => {
  function expectExpired() {
    expect(screen.getByRole("alert")).toHaveTextContent(
      "This link has expired or been used",
    );
    expect(
      screen.getByRole("link", { name: "Get a new code" }),
    ).toHaveAttribute("href", "/sign-in");
    expect(screen.queryByRole("button", { name: "Sign in" })).toBeNull();
  }

  it("WEB-ACT-08 one already used or expired says so once pressed, and offers a new code", async () => {
    await open(
      { token_hash: LINK_TOKEN },
      { verify: authRefuses(403, "otp_expired") },
    );
    await pressSignIn();
    expectExpired();
  });

  it.each([
    ["one with no token", {}],
    ["one whose token isn't Auth's", { token_hash: "not-a-token" }],
  ])("WEB-ACT-08 %s says so, and offers a new code", async (_, query) => {
    const network = await open(query);
    expectExpired();
    expect(network.calls).toEqual([]);
  });
});
