// The performance budget (NFR-PER-01), for the preview checks and the journeys. Lighthouse's default
// run is a mobile phone on a slow 4G connection, simulated, as NF-PERF-01 asks.
import { appendFile } from "node:fs/promises";
import { chromium, expect } from "@playwright/test";
import lighthouse from "lighthouse";

const budgets = [
  { label: "LCP", audit: "largest-contentful-paint", most: 2500, unit: " ms" },
  { label: "TBT", audit: "total-blocking-time", most: 200, unit: " ms" },
  { label: "CLS", audit: "cumulative-layout-shift", most: 0.1, unit: "" },
] as const;
// Compressed JavaScript before the map opens.
const mostScriptKB = 200;
const runs = 3;
const port = 9222;

type Report = NonNullable<Awaited<ReturnType<typeof lighthouse>>>["lhr"];

function median(values: number[]) {
  return [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
}

function scriptKB(report: Report) {
  const details = report.audits["resource-summary"]?.details;
  const rows =
    details && "items" in details
      ? (details.items as Record<string, unknown>[])
      : [];
  const scripts = rows.find((row) => row.resourceType === "script");
  return typeof scripts?.transferSize === "number"
    ? scripts.transferSize / 1024
    : 0;
}

/**
 * A browser for Lighthouse, which drives it through a debugging port. A persistent context is the
 * browser's default one, where Lighthouse opens its tab, so the context's cookies reach it.
 */
export const launchForLighthouse = () =>
  chromium.launchPersistentContext("", {
    channel: "chromium",
    viewport: null,
    args: [`--remote-debugging-port=${port}`],
  });

/**
 * Holds a page to the budgets, in the browser launched for Lighthouse, and reports what it measured.
 * Lighthouse sends the headers to every site the page loads, so never a cookie or a secret.
 */
export async function expectWithinBudgets(
  page: string,
  url: string,
  extraHeaders?: Record<string, string>,
) {
  // The median of three runs, as Lighthouse CI does, so one slow run doesn't fail the check.
  const reports: Report[] = [];
  const measure = () =>
    lighthouse(url, {
      port,
      logLevel: "error",
      onlyCategories: ["performance"],
      extraHeaders,
    });
  for (let run = 0; run < runs; run++) {
    // Now and then Lighthouse fails to record the page load at all (NO_NAVSTART, about one preview
    // run in eight), and says to run it again: such a run gets one more try (T17). Any other
    // failure, or a page over budget, still fails the check.
    let result = await measure();
    if (result?.lhr.runtimeError?.code === "NO_NAVSTART")
      result = await measure();
    expect(
      result?.lhr.runtimeError,
      "Lighthouse couldn't load the page.",
    ).toBeUndefined();
    reports.push(result!.lhr);
  }

  const measured = [
    ...budgets.map(({ label, audit, most, unit }) => ({
      label,
      most,
      unit,
      value: median(
        reports.map((report) => report.audits[audit]?.numericValue ?? NaN),
      ),
    })),
    {
      label: "JavaScript",
      most: mostScriptKB,
      unit: " KB",
      value: median(reports.map(scriptKB)),
    },
  ];
  const summary = measured
    .map(({ label, value, most, unit }) => {
      const shown = unit ? Math.round(value) : Math.round(value * 1000) / 1000;
      return `${label} ${shown}${unit} (at most ${most}${unit})`;
    })
    .join(", ");
  console.log(`${page}: ${summary}`);
  if (process.env.GITHUB_STEP_SUMMARY)
    await appendFile(
      process.env.GITHUB_STEP_SUMMARY,
      `**Lighthouse on \`${page}\`:** ${summary}\n\n`,
    );

  for (const { label, value, most } of measured)
    expect.soft(value, `${label} is over budget`).toBeLessThanOrEqual(most);
}
