// S08: both boxes required, each refusal beside its box, and changed terms said plainly (DB-ONB-02).
import { PROFILE_MESSAGES, TERMS_VERSION } from "@curio/contracts";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { completeOnboarding } from "./actions";
import { DeclarationsForm } from "./DeclarationsForm";

vi.mock("./actions", () => ({ completeOnboarding: vi.fn() }));

const refused = (fields: Record<string, string>) => ({
  ok: false as const,
  code: "INVALID_INPUT" as const,
  message: "Check the highlighted fields",
  fields,
});

async function finish() {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Start exploring" }));
  });
}

afterEach(() => vi.resetAllMocks());

describe("DeclarationsForm", () => {
  it("UT-ERR-03 an unticked box is refused beside it, with Tick both boxes above", async () => {
    vi.mocked(completeOnboarding).mockResolvedValue(
      refused({ over_18: "Enter this", accepts_terms: "Enter this" }),
    );
    render(<DeclarationsForm displayName="Ana" next={null} />);
    await finish();
    expect(screen.getByRole("alert")).toHaveTextContent(
      PROFILE_MESSAGES.unticked,
    );
    expect(screen.getByLabelText("I'm 18 or over")).toHaveAccessibleDescription(
      expect.stringContaining(PROFILE_MESSAGES.over_18),
    );
    expect(
      screen.getByLabelText("I accept the terms of use and privacy notice"),
    ).toHaveAccessibleDescription(
      expect.stringContaining(PROFILE_MESSAGES.accepts_terms),
    );
  });

  it("sends both declarations with the terms version this page shows, and next", async () => {
    vi.mocked(completeOnboarding).mockResolvedValue(undefined as never);
    render(<DeclarationsForm displayName="Ana" next="/plans" />);
    fireEvent.click(screen.getByLabelText("I'm 18 or over"));
    fireEvent.click(
      screen.getByLabelText("I accept the terms of use and privacy notice"),
    );
    await finish();
    expect(completeOnboarding).toHaveBeenCalledWith({
      displayName: "Ana",
      over18: true,
      acceptsTerms: true,
      termsVersion: TERMS_VERSION,
      next: "/plans",
    });
  });

  it("terms that changed since the page loaded say so", async () => {
    vi.mocked(completeOnboarding).mockResolvedValue(
      refused({ terms_version: "Check this" }),
    );
    render(<DeclarationsForm displayName="Ana" next={null} />);
    await finish();
    expect(screen.getByRole("alert")).toHaveTextContent(
      PROFILE_MESSAGES.terms_changed,
    );
  });
});
