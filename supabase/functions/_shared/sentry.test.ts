// A failure reaches Sentry without personal data, under the same rules as the web app, which these
// tests compare with the web app's own code.
import assert from "node:assert/strict";
import * as Sentry from "@sentry/deno";
import type { ErrorEvent } from "@sentry/deno";
import {
  scrubEvent as webScrubEvent,
  sentryOptions as webSentryOptions,
} from "../../../apps/web/src/shared/error-reporting.ts";
import {
  initSentry,
  reportError,
  scrubEvent,
  sentryOptions,
} from "./sentry.ts";

const REQUEST_ID = "3f0c8a3e-2b1d-4c5e-9f7a-6b8c0d1e2f3a";

/** An event carrying every kind of personal data an SDK or a careless call could add. */
function everything(): ErrorEvent {
  return {
    type: undefined,
    event_id: "e1",
    timestamp: 1,
    level: "error",
    platform: "javascript",
    release: "5f6ba10",
    environment: "staging",
    server_name: "edge-runtime-7",
    message: "Ana Smith <ana@example.com> started a check",
    transaction: "POST /verification/start?token=secret",
    exception: {
      values: [
        {
          type: "PostgresError",
          value:
            "duplicate key value violates unique constraint (email)=(ana@example.com)",
          mechanism: {
            type: "generic",
            handled: true,
            data: { input: "Ana Smith" },
          },
          stacktrace: {
            frames: [{
              filename: "file:///verification/handler.ts?v=1",
              abs_path: "file:///verification/handler.ts?v=1",
              function: "start",
              lineno: 12,
              vars: { dob: "1990-05-04" },
            }],
          },
        },
        { type: "Error", value: "UNAVAILABLE" },
      ],
    },
    request: {
      method: "POST",
      url: "http://kong:8000/verification/start?token=secret#x",
      query_string: "token=secret",
      data: { client: "web" },
      headers: {
        authorization: "Bearer eyJhbGciOiJFUzI1NiJ9.user.token",
        "x-request-id": REQUEST_ID,
      },
    },
    user: {
      id: "4b1e2f0a",
      email: "ana@example.com",
      ip_address: "81.2.69.160",
    },
    breadcrumbs: [{ message: "fetch https://api.stripe.com/v1/identity" }],
    extra: { secret: "vs_1_secret_abc" },
    tags: {
      postgres_code: "23505",
      backend_call: "database",
      email: "ana@example.com",
    },
    contexts: {
      runtime: { name: "deno", version: "2.1.4" },
      culture: { timezone: "Europe/London" },
      person: { email: "ana@example.com" },
    },
  };
}

Deno.test("UT-ERR-06 the functions' scrubber gives the web app's result for every event", () => {
  const variants: ErrorEvent[] = [everything()];
  // The tag wins over the header; a header that isn't a UUID is dropped; and no request at all.
  const tagged = everything();
  tagged.tags = { request_id: REQUEST_ID };
  tagged.request!.headers!["x-request-id"] =
    "7d2c1b0a-9e8f-4a6b-8c5d-3e2f1a0b9c8d";
  const chosen = everything();
  chosen.request!.headers!["x-request-id"] = "ana@example.com";
  const bare: ErrorEvent = { type: undefined, event_id: "e2", level: "error" };
  variants.push(tagged, chosen, bare);

  for (const event of variants) {
    assert.deepEqual(
      scrubEvent(structuredClone(event)),
      webScrubEvent(structuredClone(event)),
    );
  }

  const sent = JSON.stringify(scrubEvent(everything()));
  for (
    const leak of [
      "ana@example.com",
      "Ana Smith",
      "token=secret",
      "eyJhbGci",
      "1990-05-04",
      "81.2.69.160",
      "vs_1_secret",
      "api.stripe.com",
      "Europe/London",
      "edge-runtime-7",
    ]
  ) {
    assert.ok(!sent.includes(leak), leak);
  }
  assert.deepEqual(scrubEvent(everything()).tags, {
    postgres_code: "23505",
    backend_call: "database",
    request_id: REQUEST_ID,
  });
});

Deno.test("UT-ERR-06 the SDK collects what the web app's collects", () => {
  const settings = new Map([["SENTRY_DSN", "https://public@sentry.example/1"]]);
  assert.deepEqual(
    sentryOptions(settings).dataCollection,
    webSentryOptions().dataCollection,
  );
  assert.equal(sentryOptions(settings).beforeSend, scrubEvent);
  assert.equal(sentryOptions(settings).defaultIntegrations, false);
  assert.equal(sentryOptions(new Map()).environment, "development");
});

// Supabase's hosted runtime gives timers as objects and its Deno.unrefTimer takes only a number
// ("expected f64"), so starting the SDK must not unref a timer.
Deno.test("UT-ERR-07 the SDK starts where timers are objects, as on Supabase's hosted runtime", async () => {
  const realUnrefTimer = Deno.unrefTimer;
  Deno.unrefTimer = () => {
    throw new TypeError("expected f64");
  };
  try {
    initSentry(new Map([["SENTRY_DSN", "https://public@127.0.0.1/1"]]));
    assert.ok(Sentry.isInitialized());
  } finally {
    Deno.unrefTimer = realUnrefTimer;
    await Sentry.close(0);
  }
});

Deno.test("UT-ERR-06 without a DSN nothing starts and nothing is sent", async () => {
  initSentry(new Map());
  assert.ok(!Sentry.isInitialized());
  await reportError(new Error("UNAVAILABLE"), {
    requestId: REQUEST_ID,
    method: "POST",
    path: "/verification/start",
  });
});

Deno.test("UT-ERR-06 a report carries the request's id, call and status, and no message", async () => {
  const sent: unknown[] = [];
  Sentry.init({
    ...sentryOptions(
      new Map([
        ["SENTRY_DSN", "https://public@sentry.example/1"],
        ["SENTRY_ENVIRONMENT", "staging"],
        ["SENTRY_RELEASE", "5f6ba10"],
      ]),
    ),
    transport: () => ({
      send: (envelope) => {
        sent.push(envelope);
        return Promise.resolve({});
      },
      flush: () => Promise.resolve(true),
    }),
  });
  try {
    await reportError(new TypeError("Ana Smith's date of birth 1990-05-04"), {
      requestId: REQUEST_ID,
      method: "POST",
      path: "/verification/start",
      backendCall: "provider",
      httpStatus: 503,
    });
    assert.equal(sent.length, 1);
    const [, [[, event]]] = sent[0] as [unknown, [[unknown, ErrorEvent]]];
    assert.deepEqual(event.tags, {
      request_id: REQUEST_ID,
      backend_call: "provider",
      http_status: 503,
    });
    assert.deepEqual(event.request, {
      method: "POST",
      url: "/verification/start",
    });
    assert.equal(event.release, "5f6ba10");
    assert.equal(event.environment, "staging");
    assert.equal(event.exception?.values?.[0].type, "TypeError");
    const text = JSON.stringify(event);
    assert.ok(!text.includes("Ana Smith") && !text.includes("1990-05-04"));
  } finally {
    await Sentry.close();
  }
});
