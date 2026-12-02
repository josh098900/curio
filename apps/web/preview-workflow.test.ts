// @vitest-environment node
// The preview checks' job: no step that holds a secret comes after a check starts, so the checks'
// dependencies (Playwright, axe, Lighthouse) never run before a step they could tamper with, such
// as ZAP's scan with Vercel's bypass secret.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const workflow = readFileSync(
  new URL("../../.github/workflows/preview.yml", import.meta.url),
  "utf8",
);

/** The checks job's steps, each as its text. */
function checkSteps(): string[] {
  const job = workflow.slice(workflow.indexOf("\n  checks:\n"));
  return job
    .slice(job.indexOf("    steps:\n"))
    .split(/\n {6}- /)
    .slice(1);
}

describe("the preview checks' secrets", () => {
  it("every step that names a secret runs before the first check", () => {
    const steps = checkSteps();
    const firstCheck = steps.findIndex((step) =>
      /--project (smoke|budgets)\b/.test(step),
    );
    expect(firstCheck).toBeGreaterThan(0);
    const late = steps
      .slice(firstCheck)
      .filter((step) => step.includes("secrets."))
      .map((step) => step.split("\n")[0]);
    expect(late).toEqual([]);
  });
});
