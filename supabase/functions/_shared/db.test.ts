import assert from "node:assert/strict";
import { connectionOptions } from "./db.ts";

const settings = (url: string) => new Map([["SUPABASE_URL", url]]);

Deno.test("UT-CONN-01 the database connection needs TLS everywhere but the local stack", () => {
  for (
    const url of [
      "http://kong:8000",
      "http://127.0.0.1:54321",
      "http://localhost:54321",
    ]
  ) {
    assert.equal(
      connectionOptions(settings(url), "verification").ssl,
      false,
      url,
    );
  }
  for (
    const url of [
      "https://abcdefghijklmnopqrst.supabase.co",
      "https://kong.example.com",
      "",
    ]
  ) {
    assert.equal(
      connectionOptions(settings(url), "verification").ssl,
      "require",
      url,
    );
  }
  assert.equal(connectionOptions(new Map(), "verification").ssl, "require");
});

Deno.test("UT-CONN-01 the database connection keeps no prepared statements, for the transaction pooler", () => {
  const options = connectionOptions(
    settings("http://kong:8000"),
    "verification",
  );
  assert.equal(options.prepare, false);
  assert.deepEqual(options.connection, { application_name: "verification" });
});
