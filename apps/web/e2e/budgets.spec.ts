// The performance budget (NFR-PER-01) where there's something on, and the size of what's built.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { expect, test } from "@playwright/test";
import { expectWithinBudgets, launchForLighthouse } from "../test/lighthouse";
import { connectionAt, publish, quietSpot } from "./activities";
import { onboard } from "./support";

const MOST_MAP_KB = 600;

test("NF-PERF-01 Discover's feed, with activities on it, keeps within the Lighthouse budgets", async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const spot = quietSpot();
  await publish(
    browser,
    ["Sunset walk", "Quiz night", "Harbour swim"].map((title) => ({
      title,
      at: spot,
    })),
  );
  const context = await launchForLighthouse();
  try {
    await context.setExtraHTTPHeaders(connectionAt(spot));
    const page = await context.newPage();
    await onboard(page, "Nova");
    await expect(page.getByRole("article")).toHaveCount(3);
    await expectWithinBudgets(
      "Discover's feed, with activities",
      page.url(),
      connectionAt(spot),
    );
  } finally {
    await context.close();
  }
});

test(`NF-PERF-01 no file of JavaScript, the map's included, is over ${MOST_MAP_KB} KB compressed`, () => {
  const built = path.join(__dirname, "../.next/static");
  const tooBig = readdirSync(built, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".js"))
    .map((file) => ({
      file,
      kB: gzipSync(readFileSync(path.join(built, file))).length / 1024,
    }))
    .filter(({ kB }) => kB > MOST_MAP_KB);
  expect(tooBig).toEqual([]);
});
