// S01 Landing: the way in, sample plans that can't be joined, answers that say only what Curio
// does, and the deleted-account state only on the page deleting an account leads to.
import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { stubScreen } from "../../../test/fake-browser";
import { Landing } from "./Landing";
import { PosterCard } from "./PosterCard";
import { SAMPLE_PLANS } from "./samples";

// next/font runs only under Next's compiler.
vi.mock("./fonts", () => ({ campFonts: "" }));

beforeEach(() => {
  // jsdom has no matchMedia and can't draw, so the scene and sprites draw nothing here.
  stubScreen({ wide: false });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});

describe("S01 Landing", () => {
  it("leads to sign-in, with the terms and privacy notice at its foot (NFR-PRI-02)", () => {
    render(<Landing deleted={false} />);
    for (const name of ["Start exploring", "Sign in"])
      expect(screen.getByRole("link", { name })).toHaveAttribute(
        "href",
        "/sign-in",
      );
    expect(screen.getByRole("link", { name: "Terms of use" })).toHaveAttribute(
      "href",
      "/terms",
    );
    expect(
      screen.getByRole("link", { name: "Privacy notice" }),
    ).toHaveAttribute("href", "/privacy");
  });

  it("shows an example activity that can't be joined, with age bands rather than ages", () => {
    render(<Landing deleted={false} />);
    const example = screen.getByRole("figure", { name: "Example" });
    expect(example).toHaveTextContent("Northern lights walk");
    expect(example).toHaveTextContent("18–24, 25–34");
    expect(screen.queryByRole("button", { name: /join/i })).toBeNull();
    expect(screen.queryByRole("link", { name: /join/i })).toBeNull();
  });

  it.each([
    [2, "6 going, 2 spaces left"],
    [1, "6 going, 1 space left"],
    [0, "6 goingFull"],
  ])("WEB-UI-32 a plan's card with %i left says %s", (spacesLeft, counts) => {
    const plan = { ...SAMPLE_PLANS[0], going: 6, spacesLeft };
    render(<PosterCard plan={plan} city="Reykjavík" />);
    expect(screen.getByText(/going/).closest("p")).toHaveTextContent(counts);
  });

  it("lists sample plans as buttons with their counts, and keeps the pixel art from screen readers", () => {
    const { container } = render(<Landing deleted={false} />);
    const list = screen.getByRole("list", { name: "Coming up near Reykjavík" });
    const plans = within(list).getAllByRole("button");
    const names = [
      "Drinks at a harbour bar, 4 going",
      "Carpool to a glacier hike, 2 spaces left",
      "Northern lights walk, 6 going",
    ];
    expect(plans).toHaveLength(names.length);
    plans.forEach((plan, i) => expect(plan).toHaveAccessibleName(names[i]));
    for (const art of container.querySelectorAll("canvas"))
      expect(art).toHaveAttribute("aria-hidden", "true");
  });

  it("answers its questions without promising what Curio doesn't do", () => {
    render(<Landing deleted={false} />);
    const faq = screen.getByRole("region", { name: "Questions people ask" });
    expect(within(faq).getAllByRole("heading", { level: 3 })).toHaveLength(7);
    expect(faq).toHaveTextContent("Curio is free, and it never takes payment");
    expect(faq).toHaveTextContent("how many are going and their age bands");
    // The same caveat as the terms: the ID check runs in Stripe's test mode.
    expect(faq).toHaveTextContent("Stripe runs its checks in test mode");
  });

  it("says the account has been deleted only after deleting one", () => {
    const { rerender } = render(<Landing deleted={false} />);
    expect(screen.queryByText("Your account has been deleted")).toBeNull();
    rerender(<Landing deleted />);
    expect(screen.getByText("Your account has been deleted")).toBeVisible();
  });
});
