// S08: both boxes required, each refusal beside its box, and changed terms said plainly (DB-ONB-02).
import {
  ERROR_MESSAGES,
  PROFILE_MESSAGES,
  TERMS_VERSION,
} from "@curio/contracts";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { refusal } from "../../../test/answers";
import { completeOnboarding } from "./actions";
import { DeclarationsForm } from "./DeclarationsForm";

vi.mock("./actions", () => ({ completeOnboarding: vi.fn() }));

async function finish() {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Start exploring" }));
  });
}

afterEach(() => vi.resetAllMocks());

describe("DeclarationsForm", () => {
  it("UT-ERR-03 an unticked box is refused beside it, with Tick both boxes above", async () => {
    vi.mocked(completeOnboarding).mockResolvedValue(
      refusal("INVALID_INPUT", {
        over_18: "Enter this",
        accepts_terms: "Enter this",
      }),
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

  it("WEB-UI-28 a lost connection says so, and keeps both ticks", async () => {
    vi.mocked(completeOnboarding).mockRejectedValue(new TypeError("offline"));
    render(<DeclarationsForm displayName="Ana" next={null} />);
    for (const box of screen.getAllByRole("checkbox")) fireEvent.click(box);
    await finish();
    expect(screen.getByRole("alert")).toHaveTextContent(
      ERROR_MESSAGES.UNAVAILABLE,
    );
    for (const box of screen.getAllByRole("checkbox"))
      expect(box).toBeChecked();
  });

  it("terms that changed since the page loaded say so", async () => {
    vi.mocked(completeOnboarding).mockResolvedValue(
      refusal("INVALID_INPUT", { terms_version: "Check this" }),
    );
    render(<DeclarationsForm displayName="Ana" next={null} />);
    await finish();
    expect(screen.getByRole("alert")).toHaveTextContent(
      PROFILE_MESSAGES.terms_changed,
    );
  });
});
