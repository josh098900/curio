import assert from "node:assert/strict";
import { withFetch } from "../testing.ts";
import { emailProvider } from "./index.ts";

Deno.test("UT-MAIL-02 redirect mode sends to the developer, with the intended recipient in the subject", async () => {
  const provider = emailProvider(
    new Map([
      ["EMAIL_MODE", "redirect"],
      ["RESEND_API_KEY", "re_test"],
      ["EMAIL_FROM", "Curio <hello@example.com>"],
      ["EMAIL_REDIRECT_TO", "developer@example.com"],
    ]),
  );
  await withFetch(() => Response.json({ id: "email-1" }), async (calls) => {
    await provider.send({
      to: "vic@example.com",
      subject: "You're going to Quiz night",
      html: "<p>Quiz night</p>",
      text: "Quiz night",
    }, "4021");

    assert.equal(calls.length, 1);
    const [{ url, init }] = calls;
    assert.equal(url, "https://api.resend.com/emails");
    assert.equal(new Headers(init.headers).get("Idempotency-Key"), "4021");
    assert.deepEqual(JSON.parse(String(init.body)), {
      from: "Curio <hello@example.com>",
      to: ["developer@example.com"],
      subject: "[To vic@example.com] You're going to Quiz night",
      html: "<p>Quiz night</p>",
      text: "Quiz night",
    });
  });
});
