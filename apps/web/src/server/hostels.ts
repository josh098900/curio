import "server-only";
import type { HostelApplication } from "@curio/contracts";
import { oneCallBackend } from "./backend";
import { requireUser } from "./session";
import { createSupabase } from "./supabase";

/**
 * The caller's newest application to register a hostel, or null if they've never applied (S40,
 * S41). Anyone signed out goes to sign in, and comes back to `path`.
 */
export async function latestHostelApplication(
  path: string,
): Promise<HostelApplication | null> {
  await requireUser(path);
  const applications = await oneCallBackend(await createSupabase()).rpc(
    "my_hostel_applications",
    {},
  );
  // The generated type has every column as never null, and the point as any JSON.
  return (applications as unknown as HostelApplication[]).at(0) ?? null;
}
