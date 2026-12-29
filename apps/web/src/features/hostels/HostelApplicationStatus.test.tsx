// S41 (WEB-UI-27): where an application stands, by its status alone, and what was sent.
import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { alfamaRest } from "../../../test/hostels";
import { HostelApplicationStatus } from "./HostelApplicationStatus";

const applyAgain = () => screen.queryByRole("link", { name: "Apply again" });

it.each([
  ["pending", "Waiting for review", false],
  ["approved", "Approved", false],
  ["rejected", "Not approved", true],
] as const)(
  "WEB-UI-27 an application that's %s says %s, and can be sent again: %s",
  (status, heading, again) => {
    render(<HostelApplicationStatus application={{ ...alfamaRest, status }} />);
    expect(
      screen.getByRole("heading", { name: heading, level: 2 }),
    ).toBeVisible();
    if (again)
      expect(applyAgain()).toHaveAttribute("href", "/profile/hostel/apply");
    else expect(applyAgain()).toBeNull();
  },
);

it("WEB-UI-27 it lists what was sent, and when", () => {
  render(
    <HostelApplicationStatus
      application={{ ...alfamaRest, contact_phone: null }}
    />,
  );
  expect(screen.getByText("Submitted on 10 January 2027")).toBeVisible();
  const terms = screen.getAllByRole("term").map((term) => term.textContent);
  const details = screen
    .getAllByRole("definition")
    .map((detail) => detail.textContent);
  expect(
    Object.fromEntries(terms.map((term, i) => [term, details[i]])),
  ).toEqual({
    "Hostel name": "Alfama Rest",
    Address: "Rua do Teste 7",
    City: "Lisbon",
    Country: "Portugal",
    Website: "https://alfama-rest.example",
    "Contact email": "desk@alfama-rest.example",
    "Contact phone": "Not given",
    "Your role": "Manager",
  });
});
