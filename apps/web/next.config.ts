import { withSentryConfig } from "@sentry/nextjs/config";
import type { NextConfig } from "next";
import { FIXED_HEADERS } from "./src/shared/security-headers";

const nextConfig: NextConfig = {
  transpilePackages: ["@curio/contracts"],
  // next dev would otherwise write an AGENTS.md into the app.
  agentRules: false,
  // No "X-Powered-By: Next.js" (ZAP's low alert 10037, T14).
  poweredByHeader: false,
  // next dev would otherwise print what each server action is sent, exact meeting points included.
  logging: { serverFunctions: false },
  // A profile photo may be up to the avatars bucket's 2 MB, sent as form data (T18); Next's
  // default for a server action's body is 1 MB.
  experimental: { serverActions: { bodySizeLimit: "3mb" } },
  // The fixed security headers on every path, static files included; src/proxy.ts adds the CSP to
  // pages (src/shared/security-headers.ts, WEB-ACT-12).
  async headers() {
    return [{ source: "/(.*)", headers: [...FIXED_HEADERS] }];
  },
};

// Sentry's build step. With SENTRY_AUTH_TOKEN, it uploads the source maps to
// the SENTRY_ORG and SENTRY_PROJECT named, under the commit, and deletes them from the build;
// without it, nothing is uploaded. Curio doesn't trace, so that code is left out of the browser's
// Sentry chunk, and Sentry's own build telemetry is off.
export default withSentryConfig(nextConfig, {
  telemetry: false,
  bundleSizeOptimizations: {
    excludeDebugStatements: true,
    excludeTracing: true,
  },
});
