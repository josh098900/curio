// S02 as the routes send people to it: after a Google or Apple sign-in that didn't finish
// (WEB-ACT-10), and with `next` carried on to Google only if it's a path on Curio (WEB-ACT-09).
// EmailSignInForm.test.tsx tests the form itself.
import { SIGN_IN_MESSAGES } from "@curio/contracts";
import { render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import SignIn from "./page";

vi.mock("next/headers", () => ({
  cookies: vi.fn(),
  headers: vi.fn(async () => new Headers()),
}));
vi.mock("@/features/auth/Turnstile", () => ({ Turnstile: () => null }));

async function open(query: Record<string, string>) {
  render(
    await SignIn({
      params: Promise.resolve({}),
      searchParams: Promise.resolve(query),
    }),
  );
}

afterEach(() => vi.unstubAllEnvs());

it("WEB-ACT-10 a sign-in that didn't finish is refused with a message", async () => {
  await open({ error: "oauth" });
  expect(screen.getByRole("alert")).toHaveTextContent(
    SIGN_IN_MESSAGES.oauth_failed,
  );
});

it.each([
  ["/plans", "/auth/google?next=%2Fplans"],
  ["//evil.example", "/auth/google"],
])("WEB-ACT-09 next %s reaches Google's link as %s", async (next, href) => {
  await open({ next });
  expect(
    screen.getByRole("link", { name: "Continue with Google" }),
  ).toHaveAttribute("href", href);
});

// Sign in with Apple (FR-ACC-06) appears only while APPLE_SIGN_IN is on (ADR-010).
it.each([
  ["off", 0],
  ["on", 1],
])(
  "offers Apple while APPLE_SIGN_IN is %s: %i link",
  async (setting, links) => {
    vi.stubEnv("APPLE_SIGN_IN", setting);
    await open({});
    expect(
      screen.queryAllByRole("link", { name: "Continue with Apple" }),
    ).toHaveLength(links);
  },
);
