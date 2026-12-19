import assert from "node:assert/strict";
import { hasCronKey, UserTokens } from "./auth.ts";
import { encode, keyPair, NOW, signToken } from "./testing.ts";

const USER = "6f1c2a52-6f0b-4d2e-9d76-0a8f1f6b9c11";

const project = await keyPair("project-key");
const other = await keyPair("other-key");
const tokens = new UserTokens(JSON.stringify({ keys: [project.jwk] }));

const claims = {
  sub: USER,
  role: "authenticated",
  aud: "authenticated",
  exp: NOW.getTime() / 1000 + 900,
};

const check = async (authorization: string | null) =>
  await tokens.userId(authorization, NOW);

Deno.test("EF-VER-09 a valid user token gives its user id", async () => {
  assert.equal(
    await check(`Bearer ${await signToken(project, claims)}`),
    USER,
  );
  assert.equal(
    await check(
      `bearer ${await signToken(project, {
        ...claims,
        aud: ["authenticated"],
      })}`,
    ),
    USER,
  );
});

Deno.test("EF-VER-09 no token, or one that isn't a token, is refused", async () => {
  for (
    const header of [
      null,
      "",
      "Bearer",
      "Bearer ",
      "Basic dXNlcjpwYXNz",
      "Bearer a.b",
      "Bearer a.b.c.d",
      "Bearer !!.??.**",
      "Bearer e30.e30.",
      "sb_publishable_abc",
      "Bearer sb_secret_abc",
    ]
  ) {
    assert.equal(await check(header), null, String(header));
  }
});

Deno.test("EF-VER-09 an expired token is refused", async () => {
  const expired = await signToken(project, {
    ...claims,
    exp: NOW.getTime() / 1000,
  });
  assert.equal(await check(`Bearer ${expired}`), null);
  const noExpiry = await signToken(project, { ...claims, exp: undefined });
  assert.equal(await check(`Bearer ${noExpiry}`), null);
});

Deno.test("EF-VER-09 another project's token is refused", async () => {
  // Signed by a key the project doesn't publish, under an unknown id or the project's own.
  assert.equal(
    await check(`Bearer ${await signToken(other, claims)}`),
    null,
  );
  const forged = await signToken({ ...other, kid: project.kid }, claims);
  assert.equal(await check(`Bearer ${forged}`), null);
});

Deno.test("EF-VER-09 a token that was changed, names another algorithm or isn't a user's is refused", async () => {
  const [header, , signature] = (await signToken(project, claims)).split(".");
  const otherSub = encode({ ...claims, sub: crypto.randomUUID() });
  assert.equal(await check(`Bearer ${header}.${otherSub}.${signature}`), null);

  for (const alg of ["HS256", "none", "RS256", "ES384"]) {
    assert.equal(
      await check(`Bearer ${await signToken(project, claims, { alg })}`),
      null,
      alg,
    );
  }
  for (
    const changed of [
      { role: "anon" },
      { role: "service_role" },
      { aud: "other" },
      { sub: "not-a-uuid" },
      { sub: undefined },
    ]
  ) {
    assert.equal(
      await check(
        `Bearer ${await signToken(project, { ...claims, ...changed })}`,
      ),
      null,
      JSON.stringify(changed),
    );
  }
});

Deno.test("EF-VER-09 an unusable key set is the server's fault, not the caller's", async () => {
  for (const jwks of [undefined, "", "not json", '{"keys":[]}']) {
    await assert.rejects(new UserTokens(jwks).userId(null, NOW), String(jwks));
  }
  // Keys of another kind are ignored.
  const rsaOnly = JSON.stringify({ keys: [{ ...project.jwk, kty: "RSA" }] });
  await assert.rejects(new UserTokens(rsaOnly).userId(null, NOW));
});

// A made-up key, long enough to pass the length check.
const KEY = "cron-".repeat(8);

Deno.test("EF-VER-11 only the cron key, as the bearer token, opens /reconcile", async () => {
  assert.ok(await hasCronKey(`Bearer ${KEY}`, KEY));
  for (
    const header of [
      null,
      "",
      `Bearer ${KEY}x`,
      `Bearer ${KEY.slice(0, -1)}`,
      KEY,
      `Bearer ${await signToken(project, claims)}`,
    ]
  ) {
    assert.ok(!await hasCronKey(header, KEY), String(header));
  }
});

Deno.test("EF-VER-11 a missing or short cron key opens nothing", async () => {
  assert.ok(!await hasCronKey("Bearer ", ""));
  assert.ok(!await hasCronKey("Bearer short", "short"));
  assert.ok(!await hasCronKey(null, undefined));
});
