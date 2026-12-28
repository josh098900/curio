import assert from "node:assert/strict";
import { withFetch } from "../testing.ts";
import { ProviderError } from "../verification/provider.ts";
import { ResendEmailProvider } from "./resend.ts";

const provider = new ResendEmailProvider({
  apiKey: "re_test",
  from: "Curio <hello@example.com>",
});

const message = {
  to: "vic@example.com",
  subject: "You're going to Quiz night",
  html: "<p>Quiz night</p>",
  text: "Quiz night",
};

Deno.test("UT-MAIL-01 live mode sends through Resend with the caller's idempotency key", async () => {
  await withFetch(() => Response.json({ id: "email-1" }), async (calls) => {
    await provider.send(message, "4021");

    assert.equal(calls.length, 1);
    const [{ url, init }] = calls;
    assert.equal(url, "https://api.resend.com/emails");
    assert.equal(init.method, "POST");
    assert.equal(init.redirect, "error");
    assert.ok(init.signal, "the call has a timeout");

    const headers = new Headers(init.headers);
    assert.equal(headers.get("Idempotency-Key"), "4021");
    assert.equal(headers.get("Authorization"), "Bearer re_test");
    assert.equal(headers.get("Content-Type"), "application/json");
    assert.ok(headers.get("User-Agent"), "Resend refuses a call without one");

    assert.deepEqual(JSON.parse(String(init.body)), {
      from: "Curio <hello@example.com>",
      to: ["vic@example.com"],
      subject: "You're going to Quiz night",
      html: "<p>Quiz night</p>",
      text: "Quiz night",
    });
  });
});

Deno.test("UT-MAIL-01 Resend's refusal is reported by its status alone", async () => {
  for (const status of [403, 422, 429, 500]) {
    const refusal = () =>
      Response.json({ message: "vic@example.com is invalid" }, { status });
    await withFetch(refusal, async () => {
      await assert.rejects(provider.send(message, "4021"), (error) => {
        assert.ok(error instanceof ProviderError);
        assert.equal(error.status, status);
        assert.ok(!Deno.inspect(error).includes("vic@example.com"));
        return true;
      });
    });
  }
});
