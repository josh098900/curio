// S05 and S06: the version people accept at onboarding, and contents that lead to each section.
import { TERMS_VERSION } from "@curio/contracts";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LegalPage } from "./LegalPage";
import { PRIVACY, PRIVACY_INTRO } from "./privacy";
import { TERMS, TERMS_INTRO } from "./terms";

describe.each([
  ["S05 Terms of use", TERMS_INTRO, TERMS],
  ["S06 Privacy notice", PRIVACY_INTRO, PRIVACY],
])("%s", (title, intro, sections) => {
  it("names the version onboarding records", () => {
    render(<LegalPage title={title} intro={intro} sections={sections} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(title);
    expect(
      screen.getByText(new RegExp(`^Version ${TERMS_VERSION} · last updated`)),
    ).toBeVisible();
  });

  it("links each line of its contents to its own section", () => {
    render(<LegalPage title={title} intro={intro} sections={sections} />);
    const contents = within(
      screen.getByRole("navigation", { name: "Contents" }),
    ).getAllByRole("link");
    expect(contents).toHaveLength(sections.length);
    const ids = new Set<string>();
    for (const link of contents) {
      const id = link.getAttribute("href")!.slice(1);
      ids.add(id);
      expect(document.getElementById(id)).toHaveTextContent(link.textContent!);
    }
    expect(ids.size).toBe(sections.length);
  });
});
