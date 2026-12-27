import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import boundaries from "eslint-plugin-boundaries";
import { curio, dataAccessMessage, supabaseMessage } from "./eslint-rules.mjs";

const scripts = "{ts,tsx,mts,cts,js,jsx,mjs,cjs}";

// Outside src/server, nothing reaches the Supabase client or the backend calls directly
// (eslint-rules.mjs says why). import() gets the same refusals from curio/data-access-imports.
const dataAccessInternals = [
  "@/server/supabase",
  "@/server/backend",
  "**/server/supabase",
  "**/server/backend",
];
const restrictedImportPatterns = [
  { group: ["@supabase/*"], message: supabaseMessage },
  { group: dataAccessInternals, message: dataAccessMessage },
];
const nextLinkImport = {
  name: "next/link",
  message: "Use Link from src/shared/ui/Link.tsx, which never prefetches.",
};
const mapImport = {
  name: "@vis.gl/react-mapbox",
  importNames: ["Map", "default"],
  message:
    "Use CurioMap from src/shared/map, which asks before Mapbox keeps anything in the browser.",
};

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Curio's own rules (eslint-rules.mjs), and "use server" refused in every file lint sees,
  // outside src too; the blocks below turn the rest on where they apply.
  {
    files: [`**/*.${scripts}`],
    plugins: { curio },
    rules: { "curio/use-server-placement": "error" },
  },
  // Import boundaries: features stay separate, and server code stays on the server.
  {
    files: [`src/**/*.${scripts}`],
    plugins: { boundaries },
    settings: {
      "boundaries/root-path": import.meta.dirname,
      // The tests' shared fakes (test/), which only tests may import (curio/no-test-support).
      "boundaries/ignore": ["test/**"],
      // An import the resolver can't place counts as a local file in no element, which
      // no-unknown-dependencies refuses, so a broken resolver fails the build instead of
      // switching the boundaries off. Workspace packages (@curio/*) count as external.
      "boundaries/flag-as-external": {
        unresolvableAlias: false,
        customSourcePatterns: ["@curio/*"],
      },
      "boundaries/elements": [
        { type: "app", pattern: "src/app", partialMatch: false },
        {
          type: "feature",
          pattern: "src/features/*",
          capture: ["feature"],
          partialMatch: false,
        },
        { type: "server", pattern: "src/server", partialMatch: false },
        { type: "shared", pattern: "src/shared", partialMatch: false },
      ],
    },
    rules: {
      "boundaries/dependencies": [
        "error",
        {
          default: "disallow",
          policies: [
            { allow: { dependency: { relationship: { to: "internal" } } } },
            {
              from: { element: { type: "app" } },
              allow: {
                to: { element: { types: ["feature", "server", "shared"] } },
              },
            },
            {
              from: { element: { type: "feature" } },
              allow: { to: { element: { types: ["server", "shared"] } } },
            },
            // Report, block and safety tips appear on several screens, so other features may use
            // the safety feature's public index, as on iOS.
            {
              from: { element: { type: "feature" } },
              allow: {
                to: {
                  element: {
                    type: "feature",
                    captured: { feature: "safety" },
                    fileInternalPath: "index.ts",
                  },
                },
              },
            },
            {
              from: { element: { type: "server" } },
              allow: { to: { element: { type: "shared" } } },
            },
          ],
        },
      ],
      "boundaries/no-unknown-dependencies": "error",
    },
  },
  // Supabase is reached through the data access layer, so every call checks the user. src/proxy.ts
  // refreshes the session with it (T13). src/shared/realtime.ts is the browser client, for live
  // updates, loaded only when something listens (T24).
  {
    files: [`src/**/*.${scripts}`],
    ignores: [
      "src/server/**",
      "src/proxy.ts",
      "src/shared/realtime{,.test}.ts",
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [nextLinkImport, mapImport],
          patterns: restrictedImportPatterns,
        },
      ],
      "curio/data-access-imports": "error",
    },
  },
  // The shared Link may import next/link, and CurioMap Mapbox's map. A later no-restricted-imports
  // replaces an earlier one, so each keeps the other refusals.
  {
    files: ["src/shared/ui/Link.tsx"],
    rules: {
      "no-restricted-imports": [
        "error",
        { paths: [mapImport], patterns: restrictedImportPatterns },
      ],
    },
  },
  {
    files: ["src/shared/map/CurioMap.tsx"],
    rules: {
      "no-restricted-imports": [
        "error",
        { paths: [nextLinkImport], patterns: restrictedImportPatterns },
      ],
    },
  },
  // The one place "use server" may start a file, and nowhere inside a function there.
  {
    files: ["src/features/*/actions.ts"],
    rules: { "curio/use-server-placement": ["error", { inActions: true }] },
  },
  // Raw HTML, getSession() and inline styles everywhere in the app, src/server, src/proxy.ts and
  // the tests included (UT-VAL-13, WEB-ACT-03, WEB-ACT-12). Only tests use the shared fakes.
  {
    files: [`src/**/*.${scripts}`],
    rules: {
      "curio/no-raw-html": "error",
      "curio/no-get-session": "error",
      "curio/no-inline-style": "error",
      "curio/no-test-support": "error",
      "react/no-danger": ["error", { customComponentNames: ["*"] }],
      "no-eval": "error",
      "no-implied-eval": "error",
      "no-new-func": "error",
    },
  },
  // Tests may use the shared fakes, and load a module under test by a name worked out at run time.
  {
    files: ["src/**/*.test.*"],
    rules: {
      "curio/no-test-support": "off",
      "curio/data-access-imports": "off",
    },
  },
  {
    files: [`src/server/**/*.${scripts}`],
    ignores: ["src/server/**/*.test.*", "src/server/**/*.d.ts"],
    rules: { "curio/require-server-only": "error" },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "coverage/**",
    // Files that break the rules on purpose, linted by eslint.config.test.ts.
    "eslint-fixtures/**",
  ]),
]);

export default eslintConfig;
