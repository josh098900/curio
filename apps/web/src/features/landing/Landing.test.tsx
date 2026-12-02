// S01 Landing: the way in, an example that can't be joined, and the deleted-account state only on
// the page deleting an account leads to.
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Landing } from "./Landing";

describe("S01 Landing", () => {
  it("leads to sign-in, with the terms and privacy notice at its foot (NFR-PRI-02)", () => {
    render(<Landing deleted={false} />);
    expect(screen.getByRole("link", { name: "Get started" })).toHaveAttribute(
      "href",
      "/sign-in",
    );
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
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
    expect(example).toHaveTextContent("Sunset walk to the viewpoint");
    expect(example).toHaveTextContent("18–24, 25–34");
    expect(screen.queryByRole("button", { name: /join/i })).toBeNull();
    expect(screen.queryByRole("link", { name: /join/i })).toBeNull();
  });

  it("says the account has been deleted only after deleting one", () => {
    const { rerender } = render(<Landing deleted={false} />);
    expect(screen.queryByText("Your account has been deleted")).toBeNull();
    rerender(<Landing deleted />);
    expect(screen.getByText("Your account has been deleted")).toBeVisible();
  });
});
