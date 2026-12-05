import assert from "node:assert/strict";
import { verificationProvider } from "./index.ts";
import { SimulatedVerificationProvider } from "./simulated.ts";
import { sign, StripeIdentityProvider } from "./stripe.ts";

const now = () => new Date("2027-01-10T12:00:00Z");

// The local stack's settings; each case changes one of them.
const settings = (changes: Record<string, string | undefined>) =>
  new Map(
    Object.entries({
      VERIFICATION_PROVIDER: "simulated",
      STRIPE_IDENTITY_KEY: "rk_test_local",
      STRIPE_WEBHOOK_SECRET: "whsec_local",
      SUPABASE_URL: "http://kong:8000",
      ...changes,
    }),
  );

const HOSTED = "https://abcdefghijklmnopqrst.supabase.co";

Deno.test("UT-SIM-02 switching VERIFICATION_PROVIDER between simulated and stripe", () => {
  assert.ok(
    verificationProvider(settings({}), now) instanceof
      SimulatedVerificationProvider,
  );
  assert.ok(
    verificationProvider(
      settings({ VERIFICATION_PROVIDER: "stripe" }),
      now,
    ) instanceof
      StripeIdentityProvider,
  );

  // Anything else fails closed.
  for (const value of [undefined, "", "Stripe", "live"]) {
    assert.throws(
      () =>
        verificationProvider(settings({ VERIFICATION_PROVIDER: value }), now),
      `${value} is refused`,
    );
  }

  // Only a sandbox restricted key: not a missing one, a secret key or a live one.
  for (const key of [undefined, "", "sk_test_x", "rk_live_x", "sk_live_x"]) {
    assert.throws(
      () =>
        verificationProvider(
          settings({
            VERIFICATION_PROVIDER: "stripe",
            STRIPE_IDENTITY_KEY: key,
          }),
          now,
        ),
      `${key} is refused`,
    );
  }
});

Deno.test("UT-SIM-02 the simulated provider runs only on the local stack", () => {
  for (const url of ["http://localhost:54321", "http://127.0.0.1:54321"]) {
    assert.ok(
      verificationProvider(settings({ SUPABASE_URL: url }), now) instanceof
        SimulatedVerificationProvider,
    );
  }
  for (
    const url of [HOSTED, "http://kong.example.com", "not a url", undefined]
  ) {
    assert.throws(
      () => verificationProvider(settings({ SUPABASE_URL: url }), now),
      `${url} is refused`,
    );
  }
  // Stripe runs anywhere.
  assert.ok(
    verificationProvider(
      settings({ VERIFICATION_PROVIDER: "stripe", SUPABASE_URL: HOSTED }),
      now,
    ) instanceof StripeIdentityProvider,
  );
});

Deno.test("UT-SIM-02 the webhook secret is needed only to read events", async () => {
  const body = JSON.stringify({ id: "evt_1", type: "test" });
  const t = now().getTime() / 1000;
  const header = `t=${t},v1=${await sign(body, "whsec_local", t)}`;
  for (const name of ["simulated", "stripe"]) {
    const set = settings({ VERIFICATION_PROVIDER: name });
    assert.equal(
      (await verificationProvider(set, now).parseEvent(body, header)).id,
      "evt_1",
    );
    set.delete("STRIPE_WEBHOOK_SECRET");
    await assert.rejects(
      verificationProvider(set, now).parseEvent(body, header),
    );
  }
});

Deno.test("UT-SIM-02 a provider never shows its key or secret", () => {
  for (const name of ["simulated", "stripe"]) {
    const provider = verificationProvider(
      settings({ VERIFICATION_PROVIDER: name }),
      now,
    );
    for (const shown of [Deno.inspect(provider), JSON.stringify(provider)]) {
      assert.ok(!shown.includes("rk_test_local"), name);
      assert.ok(!shown.includes("whsec_local"), name);
    }
  }
});
