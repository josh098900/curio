import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { isLocalStack } from "../src/shared/supabase-settings";

// The end-to-end journeys: the built app against the local Supabase stack, whose Auth sends sign-in
// emails to its own inbox (Mailpit) and checks Turnstile with Cloudflare's public test keys. Build
// the app against the local stack first, with
// NEXT_PUBLIC_TURNSTILE_SITE_KEY=1x00000000000000000000AA, as CI does. The preview checks have
// their own config, in preview/.

// The journeys sign up new people and send them email, so they run only against the local stack.
// This runs before the app starts or any request is made, so a hosted project's settings can't
// reach staging or production. next build writes the Supabase address into the app's own code, so
// the build is checked too: one made with a hosted project's settings holds that address instead.
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const built = path.join(__dirname, "../.next/server");
const builtForIt =
  existsSync(built) &&
  readdirSync(built, { recursive: true, encoding: "utf8" }).some(
    (file) =>
      file.endsWith(".js") &&
      readFileSync(path.join(built, file), "utf8").includes(supabaseUrl),
  );
if (!isLocalStack(supabaseUrl) || !builtForIt)
  throw new Error(
    "The journeys run only against the local Supabase stack. Set NEXT_PUBLIC_SUPABASE_URL to its address (http://127.0.0.1:54321), then build the app with it.",
  );

export default defineConfig({
  testDir: ".",
  forbidOnly: true,
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: {
    // The full browser in its new headless mode, as the Lighthouse check uses.
    channel: "chromium",
    // The address the local stack's sign-in emails link to (supabase/config.toml, site_url).
    baseURL: "http://127.0.0.1:3000",
  },
  projects: [
    {
      name: "journeys",
      testIgnore: "budgets.spec.ts",
      use: devices["Desktop Chrome"],
    },
    // After the journeys, which would slow what it measures.
    {
      name: "budgets",
      testMatch: "budgets.spec.ts",
      dependencies: ["journeys"],
    },
  ],
  webServer: {
    command: "pnpm start --hostname 127.0.0.1 --port 3000",
    cwd: "..",
    url: "http://127.0.0.1:3000/api/health",
    // Never a server already running, which could be pointed at a hosted project.
    reuseExistingServer: false,
  },
});
