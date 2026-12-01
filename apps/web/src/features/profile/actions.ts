"use server";

// The profile's actions (T18; S07, S08 and S32). Each makes one call, and the database checks
// everything again (spec §11).
import {
  checkBio,
  checkCountry,
  checkDisplayName,
  checkLanguages,
  checkPhoto,
  type FieldRule,
  type PhotoType,
} from "@curio/contracts";
import { redirect } from "next/navigation";
import { action, fieldsOf, type InputParser } from "@/server/action";
import { safeNextPath } from "@/shared/navigation";

const photoUpload: InputParser<{ photo: Blob; type: PhotoType }> = async (
  raw,
) => {
  const photo = raw instanceof FormData ? raw.get("photo") : null;
  if (!(photo instanceof Blob)) return { fields: { photo: "required" } };
  const head = new Uint8Array(await photo.slice(0, 12).arrayBuffer());
  const verdict = checkPhoto(photo.size, head);
  return "type" in verdict
    ? { value: { photo, type: verdict.type } }
    : { fields: { photo: "invalid" } };
};

/**
 * S07 and S32: stores the photo the browser has re-encoded, replacing the last one, and gives its
 * path for saveProfile. Judged again here by its size and contents (UT-VAL-17).
 */
export const uploadPhoto = action({
  input: photoUpload,
  run: ({ user, input, backend }) =>
    backend.uploadPhoto(user.id, input.photo, input.type),
});

type ProfileFields = {
  displayName: string;
  bio: string | null;
  homeCountry: string | null;
  languages: string[];
  avatarPath: string | null;
};

/** The fields, named as update_profile's errors name them, so each message finds its field. */
const profileFields: InputParser<ProfileFields> = (raw) => {
  const fields = fieldsOf(raw);
  const displayName = checkDisplayName(fields.displayName);
  const bio = checkBio(fields.bio);
  const homeCountry = checkCountry(fields.homeCountry);
  const languages = checkLanguages(fields.languages);
  const avatarPath = fields.avatarPath ?? null;
  const problems: Record<string, FieldRule> = {};
  if ("rule" in displayName) problems.display_name = displayName.rule;
  if ("rule" in bio) problems.bio = bio.rule;
  if ("rule" in homeCountry) problems.home_country = homeCountry.rule;
  if ("rule" in languages) problems.languages = languages.rule;
  if (avatarPath !== null && typeof avatarPath !== "string")
    problems.avatar_path = "invalid";
  if (
    "rule" in displayName ||
    "rule" in bio ||
    "rule" in homeCountry ||
    "rule" in languages ||
    problems.avatar_path
  )
    return { fields: problems };
  return {
    value: {
      displayName: displayName.value,
      bio: bio.value,
      homeCountry: homeCountry.value,
      languages: languages.value,
      avatarPath: avatarPath as string | null,
    },
  };
};

/** S07 and S32: saves what a person writes about themselves (FR-ACC-03). */
export const saveProfile = action({
  input: profileFields,
  run: async ({ input, backend }) => {
    await backend.rpc("update_profile", {
      display_name: input.displayName,
      bio: input.bio,
      home_country: input.homeCountry,
      languages: input.languages,
      avatar_path: input.avatarPath,
    });
  },
});

const declarations: InputParser<{
  displayName: string;
  termsVersion: string;
  next: string | null;
}> = (raw) => {
  const fields = fieldsOf(raw);
  const displayName = checkDisplayName(fields.displayName);
  const problems: Record<string, FieldRule> = {};
  if ("rule" in displayName) problems.display_name = displayName.rule;
  if (typeof fields.termsVersion !== "string" || !fields.termsVersion)
    problems.terms_version = "invalid";
  if (fields.over18 !== true) problems.over_18 = "required";
  if (fields.acceptsTerms !== true) problems.accepts_terms = "required";
  if ("rule" in displayName || Object.keys(problems).length)
    return { fields: problems };
  return {
    value: {
      displayName: displayName.value,
      termsVersion: fields.termsVersion as string,
      next: safeNextPath(fields.next),
    },
  };
};

/**
 * S08: both declarations, with the terms version the page showed, which the database accepts only
 * while it's current (FR-ACC-05). Onboarded, the person goes on to `next`, or Discover.
 */
export const completeOnboarding = action({
  input: declarations,
  run: async ({ input, backend }) => {
    await backend.rpc("complete_onboarding", {
      display_name: input.displayName,
      over_18: true,
      accepts_terms: true,
      terms_version: input.termsVersion,
    });
    redirect(input.next ?? "/");
  },
});
