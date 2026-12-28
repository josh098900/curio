import assert from "node:assert/strict";
import { withFetch } from "../testing.ts";
import { LocalInboxEmailProvider } from "./local-inbox.ts";

const provider = new LocalInboxEmailProvider();

const message = {
  to: "vic@example.com",
  subject: "You're going to Quiz night",
  html: "<p>Quiz night</p>",
  text: "Quiz night",
};

Deno.test("UT-MAIL-04 log mode writes to the local inbox and calls no outside service", async () => {
  await withFetch(() => Response.json({ ID: "inbox-1" }), async (calls) => {
    await provider.send(message);

    assert.equal(calls.length, 1);
    const [{ url, init }] = calls;
    assert.equal(url, "http://supabase_inbucket_curio:8025/api/v1/send");
    assert.equal(init.method, "POST");
    assert.deepEqual(JSON.parse(String(init.body)), {
      From: { Name: "Curio", Email: "curio@example.com" },
      To: [{ Email: "vic@example.com" }],
      Subject: "You're going to Quiz night",
      HTML: "<p>Quiz night</p>",
      Text: "Quiz night",
    });
  });
});
