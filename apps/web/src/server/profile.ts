import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { onboardingPath } from "@/shared/navigation";
import { oneCallBackend } from "./backend";
import { cameWithSession, currentUser, sendToSignIn } from "./session";
import { createSupabase } from "./supabase";

/** The signed-in person's own profile, as their own pages show it (S07, S08, S30, S32). */
export type MyProfile = {
  id: string;
  displayName: string | null;
  bio: string | null;
  /** Where their current photo is, which only update_profile checks. */
  avatarPath: string | null;
  homeCountry: string | null;
  languages: string[];
  verified: boolean;
  /** Refused for good, under 18 or having declined consent: no new check is offered. */
  refused: boolean;
  suspended: boolean;
  ageBand: string | null;
  /** Both declarations made (S08), so others can see the profile. */
  onboarded: boolean;
};

/**
 * The caller's own profile, through my_profile(), which alone returns their verification, role and
 * onboarding columns. Null when nobody is signed in. Asked once per request: the shell and the page
 * share the answer.
 */
export const myProfile = cache(async (): Promise<MyProfile | null> => {
  if (!(await currentUser())) return null;
  const row = await oneCallBackend(await createSupabase()).rpc(
    "my_profile",
    {},
  );
  return {
    id: row.id,
    displayName: row.display_name,
    bio: row.bio,
    avatarPath: row.avatar_path,
    homeCountry: row.home_country,
    languages: row.languages,
    verified: row.verification_status === "verified",
    refused: row.verification_status === "refused",
    suspended: row.account_status === "suspended",
    ageBand: row.age_band,
    onboarded: row.terms_accepted_at !== null,
  };
});

/** The caller's own profile, for a page only they may see; anyone else goes to sign in. */
export async function requireMyProfile(path: string): Promise<MyProfile> {
  const profile = await myProfile();
  return profile ?? sendToSignIn(path, await cameWithSession());
}

/** The same, for a page that comes after onboarding: anyone who hasn't finished does that first. */
export async function requireOnboarded(path: string): Promise<MyProfile> {
  const profile = await requireMyProfile(path);
  if (!profile.onboarded) redirect(onboardingPath(path));
  return profile;
}

/**
 * A profile photo, by its path, or null when there's none the caller may see: Storage shows
 * someone else's only while it's the current photo of a profile they can see.
 * /avatars/<id>/<name> serves it.
 */
export async function photoOf(path: string): Promise<Blob | null> {
  if (!(await currentUser())) return null;
  return oneCallBackend(await createSupabase()).readPhoto(path);
}
