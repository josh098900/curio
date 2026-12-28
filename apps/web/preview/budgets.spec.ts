import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { SESSION_COOKIE } from "../src/shared/session-cookie";
import { expectWithinBudgets, launchForLighthouse } from "../test/lighthouse";
import { env, stateFile } from "./support";

// NF-PERF-01 measures Discover, which opens near this machine's own connection, where nothing may
// be on: the journeys measure its feed with activities on it. NF-PERF-03 holds the signed-out
// landing page (S01) to the same budget, since it runs a script of its own.
const pages = [
  { id: "NF-PERF-01", path: "/", signedIn: true },
  { id: "NF-PERF-03", path: "/", signedIn: false },
];

for (const { id, path, signedIn } of pages) {
  const page = `${path} (${signedIn ? "signed in" : "signed out"})`;
  test(`${id} ${page} keeps within the Lighthouse budgets`, async () => {
    test.setTimeout(240_000);
    const context = await launchForLighthouse();
    try {
      const { cookies } = JSON.parse(await readFile(stateFile, "utf8"));
      await context.addCookies(cookies);
      // Signed out means the session cookie existed and is gone, so a renamed cookie can't leave
      // this run quietly signed in.
      if (!signedIn) {
        expect(
          (await context.cookies()).some(({ name }) =>
            SESSION_COOKIE.test(name),
          ),
          "the stored state holds the session cookie",
        ).toBe(true);
        await context.clearCookies({ name: SESSION_COOKIE });
      }
      await expectWithinBudgets(page, new URL(path, env("PREVIEW_URL")).href);
    } finally {
      await context.close();
    }
  });
}
