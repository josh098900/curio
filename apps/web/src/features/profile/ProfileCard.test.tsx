// S30's ID check, offered to someone who can still take it and never to someone refused, and its way
// to register a hostel.
import { ERROR_MESSAGES } from "@curio/contracts";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ana } from "../../../test/my-profile";
import { ProfileCard } from "./ProfileCard";

const verifyLink = () => screen.queryByRole("link", { name: "Verify my ID" });

describe("WEB-UI-17 S30's ID check", () => {
  it("WEB-UI-17 offers the check until it's done", () => {
    const { rerender } = render(<ProfileCard profile={ana} />);
    expect(verifyLink()).toHaveAttribute("href", "/verify");
    rerender(
      <ProfileCard profile={{ ...ana, verified: true, ageBand: "25-34" }} />,
    );
    expect(verifyLink()).toBeNull();
    expect(screen.getByText("ID verified")).toBeVisible();
    expect(screen.getByText("Age 25–34")).toBeVisible();
  });

  it("WEB-UI-17 offers no new check to someone refused, only where to see why", () => {
    render(<ProfileCard profile={{ ...ana, refused: true }} />);
    expect(verifyLink()).toBeNull();
    expect(
      screen.getByText(`${ERROR_MESSAGES.VERIFICATION_FINAL}.`),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "See why" })).toHaveAttribute(
      "href",
      "/verify",
    );
  });
});

it("WEB-UI-27 S30 leads to registering a hostel", () => {
  render(<ProfileCard profile={ana} />);
  expect(
    screen.getByRole("link", { name: /^Register a hostel/ }),
  ).toHaveAttribute("href", "/profile/hostel");
});
