// Each log line is JSON carrying the request's id, which follows a request from the web app, and
// only the fields the caller gave.
import assert from "node:assert/strict";
import { logger, requestId } from "./log.ts";
import { NOW } from "./testing.ts";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

Deno.test("UT-LOG-01 a request keeps the web app's id, and gets its own without one", () => {
  const id = "3F0C8A3E-2B1D-4C5E-9F7A-6B8C0D1E2F3A";
  assert.equal(
    requestId(new Headers({ "x-request-id": id })),
    id.toLowerCase(),
  );
  // Stripe, pg_net and the iOS app send none; text a caller chose isn't kept.
  for (const header of [undefined, "", "ana@example.com", `${id} x`]) {
    const made = requestId(
      new Headers(header === undefined ? {} : { "x-request-id": header }),
    );
    assert.match(made, UUID, String(header));
    assert.notEqual(made, header);
  }
});

Deno.test("UT-LOG-02 a log line is JSON with the request id, the function and the event", () => {
  const lines: Record<string, string[]> = { info: [], warn: [], error: [] };
  const log = logger("verification", "req-1", () => NOW, {
    info: (line) => lines.info.push(line),
    warn: (line) => lines.warn.push(line),
    error: (line) => lines.error.push(line),
  });
  log.info("session_created", { session: "vs_1", outcome: "applied" });
  log.warn("session_busy");
  // A field can't replace the line's own.
  log.error("failed", {
    request_id: "forged",
    event: "forged",
    postgres_code: "23505",
  });

  assert.deepEqual(JSON.parse(lines.info[0]), {
    session: "vs_1",
    outcome: "applied",
    level: "info",
    time: "2027-01-10T12:00:00.000Z",
    function: "verification",
    request_id: "req-1",
    event: "session_created",
  });
  assert.equal(JSON.parse(lines.warn[0]).event, "session_busy");
  assert.deepEqual(JSON.parse(lines.error[0]), {
    postgres_code: "23505",
    level: "error",
    time: "2027-01-10T12:00:00.000Z",
    function: "verification",
    request_id: "req-1",
    event: "failed",
  });
});
