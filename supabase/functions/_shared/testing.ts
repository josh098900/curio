// Helpers for the functions' tests only; no function imports this.
import assert from "node:assert/strict";

/** The seed's time, which the unit tests pin. */
export const NOW = new Date("2027-01-10T12:00:00Z");

type TestKey = {
  kid: string;
  privateKey: CryptoKey;
  jwk: JsonWebKey & { kid: string };
};

/** An ES256 signing key, as Supabase Auth's, published under `kid`. */
export async function keyPair(kid: string): Promise<TestKey> {
  const pair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"],
  );
  const { kty, crv, x, y } = await crypto.subtle.exportKey(
    "jwk",
    pair.publicKey,
  );
  return {
    kid,
    privateKey: pair.privateKey,
    jwk: { kty, crv, x, y, kid, alg: "ES256", use: "sig" },
  };
}

const base64Url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/=+$/, "").replace(/\+/g, "-")
    .replace(/\//g, "_");

/** A value as JSON in base64url, as a JWT's header and claims are. */
export const encode = (value: unknown) =>
  base64Url(new TextEncoder().encode(JSON.stringify(value)));

/** A JWT signed with `key`; `header` may name another algorithm to see it refused. */
export async function signToken(
  key: Pick<TestKey, "kid" | "privateKey">,
  claims: Record<string, unknown>,
  header: Record<string, unknown> = {},
): Promise<string> {
  const signed = `${
    encode({ alg: "ES256", typ: "JWT", kid: key.kid, ...header })
  }.${encode(claims)}`;
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    key.privateKey,
    new TextEncoder().encode(signed),
  );
  return `${signed}.${base64Url(new Uint8Array(signature))}`;
}

export type FetchCall = { url: string; init: RequestInit };

/** Replaces fetch for one test: no network, and each request is recorded and answered. */
export async function withStripe(
  answer: (call: FetchCall) => Response | Promise<Response>,
  run: (calls: FetchCall[]) => Promise<void>,
) {
  const calls: FetchCall[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const call = { url: String(url), init: init ?? {} };
    calls.push(call);
    return await answer(call);
  };
  try {
    await run(calls);
  } finally {
    globalThis.fetch = real;
  }
}

/** A Curio error as the database and the functions send it. */
export async function assertError(
  response: Response,
  status: number,
  code: string,
) {
  assert.equal(response.status, status, code);
  assert.deepEqual(await response.json(), {
    code: `PT${status}`,
    message: code,
    details: null,
    hint: null,
  });
}

// UUIDs, simulated ids and the fractions of a second, whose digits can spell a year by chance.
const RANDOM =
  /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|\b(?:evt|vs)_sim\w+|(?<=T\d\d:\d\d:\d\d)\.\d+/gi;

/** Whether a text holds a year of birth in any form, once its random parts are taken out. */
export const mentionsYear = (text: string, year: number): boolean =>
  text.replace(RANDOM, "").includes(String(year));
