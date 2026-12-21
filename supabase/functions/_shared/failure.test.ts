// A failure is described by its kind and its status or code alone, never by its message.
import assert from "node:assert/strict";
import { describeFailure } from "./failure.ts";
import { ProviderError } from "./verification/provider.ts";

Deno.test("UT-LOG-03 a failure is described by its kind and code, never its message", () => {
  const postgres = Object.assign(
    new Error("duplicate key value (email)=(ana@example.com)"),
    { name: "PostgresError", code: "23505" },
  );
  const cases: [unknown, ReturnType<typeof describeFailure>][] = [
    [new ProviderError(403), {
      fields: { error: "ProviderError", provider_status: 403 },
      context: { backendCall: "provider", httpStatus: 403 },
      label: "ProviderError:403",
    }],
    [postgres, {
      fields: { error: "PostgresError", postgres_code: "23505" },
      context: { backendCall: "database", postgresCode: "23505" },
      label: "PostgresError:23505",
    }],
    [new DOMException("Signal timed out.", "TimeoutError"), {
      fields: { error: "TimeoutError" },
      context: { backendCall: "provider" },
      label: "TimeoutError",
    }],
    [new TypeError("error sending request for url (https://api.stripe.com)"), {
      fields: { error: "TypeError" },
      context: {},
      label: "TypeError",
    }],
    ["thrown text", {
      fields: { error: "string" },
      context: {},
      label: "string",
    }],
    [null, { fields: { error: "object" }, context: {}, label: "object" }],
  ];
  for (const [error, described] of cases) {
    assert.deepEqual(describeFailure(error), described, String(error));
  }
});
