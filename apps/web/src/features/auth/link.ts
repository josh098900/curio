/**
 * Whether a value could be a sign-in link's token, as Auth makes one: a hex hash, prefixed
 * "pkce_" for the web's sign-in emails. S04 offers its Sign in button only for one of these.
 */
export function isLinkToken(value: unknown): value is string {
  return typeof value === "string" && /^(pkce_)?[0-9a-f]{40,128}$/.test(value);
}
