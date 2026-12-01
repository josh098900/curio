"use client";

import {
  checkBio,
  checkCountry,
  checkDisplayName,
  checkLanguages,
  ERROR_MESSAGES,
  FIELD_RULE_MESSAGES,
  MAX_LANGUAGES,
  PROFILE_MESSAGES,
  type FieldRule,
} from "@curio/contracts";
import { IconX } from "@tabler/icons-react";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import type { ActionFailure } from "@/server/action";
import type { MyProfile } from "@/server/profile";
import { Banner } from "@/shared/ui/Banner";
import { Button } from "@/shared/ui/Button";
import {
  Optional,
  Select,
  TextArea,
  TextField,
  useDescribed,
} from "@/shared/ui/fields";
import { saveProfile, uploadPhoto } from "./actions";
import { AvatarUpload, type PhotoChoice } from "./AvatarUpload";
import type { Named } from "./names";
import styles from "./ProfileForm.module.css";

/**
 * What a person writes about themselves (FR-ACC-03): S07's fields, and S32's with the bio. A new
 * photo is uploaded first, then saveProfile stores its path with the rest, one call each.
 */
export function ProfileForm({
  profile,
  countries,
  languages,
  withBio = false,
  submitLabel,
  next,
}: {
  profile: MyProfile;
  countries: Named[];
  languages: Named[];
  withBio?: boolean;
  submitLabel: string;
  /** Where to go once saved. */
  next: string;
}) {
  const router = useRouter();
  const [displayName, setDisplayName] = useState(profile.displayName ?? "");
  const [bio, setBio] = useState(profile.bio ?? "");
  const [homeCountry, setHomeCountry] = useState(profile.homeCountry ?? "");
  const [chosen, setChosen] = useState(profile.languages);
  const [photo, setPhoto] = useState<PhotoChoice>({ kind: "keep" });
  const [failure, setFailure] = useState<ActionFailure | null>(null);
  const [pending, startTransition] = useTransition();
  const nameOf = (code: string) =>
    languages.find((language) => language.code === code)?.name ?? code;
  const languagesField = useDescribed({
    hint: `Up to ${MAX_LANGUAGES}.`,
    error: failure?.fields.languages,
  });

  function save(event: FormEvent) {
    event.preventDefault();
    // Checked here first, with the rules the action and the database check again, so a refusal
    // never comes after a new photo has already replaced the one others see.
    const problems = refusedFields({
      display_name: checkDisplayName(displayName),
      bio: checkBio(withBio ? bio : profile.bio),
      home_country: checkCountry(homeCountry),
      languages: checkLanguages(chosen),
    });
    if (problems)
      return setFailure({
        ok: false,
        code: "INVALID_INPUT",
        message: ERROR_MESSAGES.INVALID_INPUT,
        fields: problems,
      });
    startTransition(async () => {
      let avatarPath = photo.kind === "keep" ? profile.avatarPath : null;
      if (photo.kind === "new") {
        const form = new FormData();
        form.set("photo", photo.photo, "avatar.jpg");
        const uploaded = await uploadPhoto(form);
        if (!uploaded.ok) return setFailure(uploaded);
        avatarPath = uploaded.data.path;
      }
      const saved = await saveProfile({
        displayName,
        bio: withBio ? bio : profile.bio,
        homeCountry,
        languages: chosen,
        avatarPath,
      });
      if (!saved.ok) return setFailure(saved);
      router.push(next);
    });
  }

  return (
    <form onSubmit={save} noValidate className={styles.form}>
      {failure && <Banner tone="error">{failure.message}</Banner>}
      <AvatarUpload
        userId={profile.id}
        name={displayName}
        hasPhoto={profile.avatarPath !== null}
        choice={photo}
        onChoose={setPhoto}
        error={failure?.fields.photo ?? failure?.fields.avatar_path}
      />
      <TextField
        label="Display name"
        hint="1–40 characters. A first name is enough."
        autoComplete="nickname"
        value={displayName}
        onChange={(event) => setDisplayName(event.target.value)}
        error={nameMessage(failure?.fields.display_name)}
      />
      {withBio && (
        <TextArea
          label={
            <>
              Bio
              <Optional />
            </>
          }
          hint="Up to 300 characters."
          value={bio}
          onChange={(event) => setBio(event.target.value)}
          error={failure?.fields.bio}
        />
      )}
      <Select
        label={
          <>
            Home country
            <Optional />
          </>
        }
        value={homeCountry}
        onChange={(event) => setHomeCountry(event.target.value)}
        error={failure?.fields.home_country}
      >
        <option value="">Not given</option>
        {countries.map(({ code, name }) => (
          <option key={code} value={code}>
            {name}
          </option>
        ))}
      </Select>
      <div className={styles.field}>
        <label htmlFor={languagesField.id} className={styles.label}>
          Languages you speak
        </label>
        {chosen.length > 0 && (
          <ul className={styles.chosen}>
            {chosen.map((code) => (
              <li key={code}>
                <button
                  type="button"
                  aria-label={`Remove ${nameOf(code)}`}
                  className={styles.chip}
                  onClick={() => setChosen(chosen.filter((c) => c !== code))}
                >
                  {nameOf(code)}
                  <IconX aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <select
          {...languagesField.control}
          value=""
          disabled={chosen.length >= MAX_LANGUAGES}
          onChange={(event) =>
            event.target.value && setChosen([...chosen, event.target.value])
          }
          className={styles.add}
        >
          <option value="">+ Add language</option>
          {languages
            .filter(({ code }) => !chosen.includes(code))
            .map(({ code, name }) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
        </select>
        {languagesField.messages}
      </div>
      <div className={styles.actions}>
        <Button type="submit" wide disabled={pending}>
          {pending ? "Saving…" : submitLabel}
        </Button>
      </div>
    </form>
  );
}

/** Each refused field's message, or null when every field passes. */
function refusedFields(
  verdicts: Record<string, { rule: FieldRule } | { value: unknown }>,
): Record<string, string> | null {
  const fields: Record<string, string> = {};
  for (const [field, verdict] of Object.entries(verdicts))
    if ("rule" in verdict) fields[field] = FIELD_RULE_MESSAGES[verdict.rule];
  return Object.keys(fields).length ? fields : null;
}

/** S07's own words for a refused name, except for hidden characters, which keep the rule's. */
function nameMessage(message: string | undefined): string | undefined {
  return message && message !== FIELD_RULE_MESSAGES.hidden_characters
    ? PROFILE_MESSAGES.display_name
    : message;
}
