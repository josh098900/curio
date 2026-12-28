import { ProviderError } from "../verification/provider.ts";

const TIMEOUT_MS = 10_000;

/** Posts an email to a service. A refusal gives only its status: the answer can repeat an address. */
export async function postEmail(
  url: string,
  body: Record<string, unknown>,
  headers: Record<string, string> = {},
): Promise<void> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
    redirect: "error",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  await response.body?.cancel();
  if (!response.ok) throw new ProviderError(response.status);
}
