// The two credentials Curio's functions check themselves: a user's JWT, and the cron key that
// scheduled jobs send. Supabase's own JWT check is per function and lets a publishable or secret
// key through in place of a JWT, so neither is trusted to it.
import { UUID } from "./log.ts";

type Jwk = JsonWebKey & { kid?: string; use?: string };

const SEGMENT = /^[A-Za-z0-9_-]+$/;
// A random key of 32 bytes or more; anything shorter is treated as unset.
const MIN_CRON_KEY_LENGTH = 32;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const base64 = text.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(
    atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4)),
    (c) => c.charCodeAt(0),
  );
}

const readJson = (segment: string) =>
  JSON.parse(decoder.decode(fromBase64Url(segment)));

function bearer(authorization: string | null): string | null {
  const match = /^Bearer ([^\s]+)$/i.exec(authorization ?? "");
  return match ? match[1] : null;
}

/**
 * Checks user JWTs against the project's signing keys (SUPABASE_JWKS, which Supabase gives every
 * function). Only ES256, the algorithm Curio's projects sign with, so a token can't choose a
 * weaker one. Throws only when the key set itself is unusable, which is the server's fault.
 */
export class UserTokens {
  #keys: Map<string, Promise<CryptoKey>> | undefined;
  #jwks: string | undefined;

  constructor(jwks: string | undefined) {
    this.#jwks = jwks;
  }

  /** The caller's user id from a valid, unexpired user token, or null. */
  async userId(
    authorization: string | null,
    now: Date,
  ): Promise<string | null> {
    const keys = this.#signingKeys();
    const token = bearer(authorization);
    const parts = token?.split(".") ?? [];
    if (parts.length !== 3 || !parts.every((part) => SEGMENT.test(part))) {
      return null;
    }
    try {
      const header = readJson(parts[0]);
      const key = typeof header?.kid === "string" && header.alg === "ES256"
        ? keys.get(header.kid)
        : undefined;
      if (!key) return null;
      const signature = fromBase64Url(parts[2]);
      const valid = signature.length === 64 &&
        await crypto.subtle.verify(
          { name: "ECDSA", hash: "SHA-256" },
          await key,
          signature,
          encoder.encode(`${parts[0]}.${parts[1]}`),
        );
      if (!valid) return null;
      const claims = readJson(parts[1]);
      const audience = Array.isArray(claims?.aud) ? claims.aud : [claims?.aud];
      if (
        typeof claims.exp !== "number" ||
        !(now.getTime() < claims.exp * 1000) ||
        claims.role !== "authenticated" ||
        !audience.includes("authenticated") ||
        typeof claims.sub !== "string" ||
        !UUID.test(claims.sub)
      ) {
        return null;
      }
      return claims.sub.toLowerCase();
    } catch {
      // Not base64url, not JSON, or a key Web Crypto won't use: not a valid token.
      return null;
    }
  }

  #signingKeys(): Map<string, Promise<CryptoKey>> {
    if (this.#keys) return this.#keys;
    let jwks: { keys?: Jwk[] } | null = null;
    try {
      jwks = JSON.parse(this.#jwks ?? "null");
    } catch {
      // Reported below.
    }
    const keys = new Map<string, Promise<CryptoKey>>();
    for (const jwk of jwks?.keys ?? []) {
      if (
        typeof jwk.kid === "string" && jwk.kty === "EC" &&
        jwk.crv === "P-256" && (jwk.alg ?? "ES256") === "ES256" &&
        (jwk.use ?? "sig") === "sig"
      ) {
        const { kty, crv, x, y } = jwk;
        keys.set(
          jwk.kid,
          crypto.subtle.importKey(
            "jwk",
            { kty, crv, x, y },
            { name: "ECDSA", namedCurve: "P-256" },
            false,
            ["verify"],
          ),
        );
      }
    }
    if (keys.size === 0) throw new Error("SUPABASE_JWKS holds no ES256 key");
    this.#keys = keys;
    return keys;
  }
}

/**
 * Whether the request carries the cron key as its bearer token. Both sides are hashed first, so
 * the comparison takes the same time wherever they differ. A missing or short key matches nothing.
 */
export async function hasCronKey(
  authorization: string | null,
  key: string | undefined,
): Promise<boolean> {
  if (!key || key.length < MIN_CRON_KEY_LENGTH) return false;
  const [given, expected] = await Promise.all(
    [bearer(authorization) ?? "", key].map(async (text) =>
      new Uint8Array(
        await crypto.subtle.digest("SHA-256", encoder.encode(text)),
      )
    ),
  );
  let difference = 0;
  for (let i = 0; i < expected.length; i++) {
    difference |= given[i] ^ expected[i];
  }
  return difference === 0;
}
