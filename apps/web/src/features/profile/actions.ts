"use server";

// The profile's actions (T18; S07, S08 and S32). Each makes one call, and the database checks
// everything again.
import {
  checkBio,
  checkCountry,
  checkDisplayName,
  checkLanguages,
  checkPhoto,
  isPhotoPath,
  nextPhotoPath,
  TERMS_VERSION,
  type FieldRule,
  type PhotoType,
} from "@curio/contracts";
import { redirect } from "next/navigation";
import { action, fieldsOf, type InputParser } from "@/server/action";
import { safeNextPath } from "@/shared/navigation";

const photoUpload: InputParser<{
  photo: Blob;
  type: PhotoType;
  current: string | null;
}> = async (raw) => {
  if (!(raw instanceof FormData)) return { fields: { photo: "required" } };
  const photo = raw.get("photo");
  if (!(photo instanceof Blob)) return { fields: { photo: "required" } };
  const verdict = await checkPhoto(photo);
  if (!("type" in verdict)) return { fields: { photo: "invalid" } };
  const current = raw.get("current");
  return {
    value: {
      photo,
      type: verdict.type,
      current: typeof current === "string" ? current : null,
    },
  };
};

/**
 * S07 and S32: stores the photo the browser has re-encoded under whichever of the person's two
 * names isn't their current photo, as the form names it, and gives its path for saveProfile, which
 * makes it current. Judged again here by its size and contents (UT-VAL-17). A form that names the
 * wrong current photo can only replace its own person's live one.
 */
export const uploadPhoto = action({
  input: photoUpload,
  run: ({ user, input, backend }) =>
    backend.uploadPhoto(
      nextPhotoPath(user.id, input.current),
      input.photo,
      input.type,
    ),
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
  const photoIsWrong = avatarPath !== null && !isPhotoPath(avatarPath);
  if (photoIsWrong) problems.avatar_path = "invalid";
  if (
    "rule" in displayName ||
    "rule" in bio ||
    "rule" in homeCountry ||
    "rule" in languages ||
    photoIsWrong
  )
    return { fields: problems };
  return {
    value: {
      displayName: displayName.value,
      bio: bio.value,
      homeCountry: homeCountry.value,
      languages: languages.value,
      avatarPath,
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
  next: string | null;
}> = (raw) => {
  const fields = fieldsOf(raw);
  const displayName = checkDisplayName(fields.displayName);
  const problems: Record<string, FieldRule> = {};
  if ("rule" in displayName) problems.display_name = displayName.rule;
  // A page left open since before the terms changed showed the older ones.
  if (fields.termsVersion !== TERMS_VERSION) problems.terms_version = "invalid";
  if (fields.over18 !== true) problems.over_18 = "required";
  if (fields.acceptsTerms !== true) problems.accepts_terms = "required";
  if ("rule" in displayName || Object.keys(problems).length)
    return { fields: problems };
  return {
    value: {
      displayName: displayName.value,
      next: safeNextPath(fields.next),
    },
  };
};

/**
 * S08: both declarations, with the terms version the page showed, accepted only while it's current
 * (FR-ACC-05). Onboarded, the person goes on to `next`, or Discover.
 */
export const completeOnboarding = action({
  input: declarations,
  run: async ({ input, backend }) => {
    await backend.rpc("complete_onboarding", {
      display_name: input.displayName,
      over_18: true,
      accepts_terms: true,
      terms_version: TERMS_VERSION,
    });
    redirect(input.next ?? "/");
  },
});
